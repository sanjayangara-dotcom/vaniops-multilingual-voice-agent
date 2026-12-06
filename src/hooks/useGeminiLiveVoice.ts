import { useCallback, useEffect, useRef, useState } from 'react';
import type { TranscriptMessage, VaniOpsState } from '../types/vaniops';
import { playLiveStartChime, warmUpNotificationAudio } from '../utils/notificationSound';

function floatTo16BitPcmBase64(floatSamples: Float32Array, sourceRate: number, targetRate = 16000): string {
  let samples = floatSamples;
  if (sourceRate !== targetRate && sourceRate > targetRate) {
    const ratio = sourceRate / targetRate;
    const newLength = Math.floor(floatSamples.length / ratio);
    const downsampled = new Float32Array(newLength);
    for (let i = 0; i < newLength; i++) {
      const idx = Math.floor(i * ratio);
      downsampled[i] = floatSamples[idx];
    }
    samples = downsampled;
  }

  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToFloat32Pcm(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const floats = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    floats[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return floats;
}

function makeTime(): string {
  return new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

export interface UseGeminiLiveVoiceOptions {
  onStateUpdate: (state: VaniOpsState) => void;
  onLatencyUpdate: (latencyMs: number) => void;
  onTranscriptMessage: (msg: TranscriptMessage) => void;
  onUpdateLastTranscript: (role: 'user' | 'assistant', chunk: string) => void;
  onFinalizeTranscripts: () => void;
}

export function useGeminiLiveVoice({
  onStateUpdate,
  onLatencyUpdate,
  onTranscriptMessage,
  onUpdateLastTranscript,
  onFinalizeTranscripts,
}: UseGeminiLiveVoiceOptions) {
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isModelSpeaking, setIsModelSpeaking] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [audioLevels, setAudioLevels] = useState<number[]>(() => new Array(28).fill(0.08));

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const isConnectedRef = useRef<boolean>(false);

  const callbacksRef = useRef({
    onStateUpdate,
    onLatencyUpdate,
    onTranscriptMessage,
    onUpdateLastTranscript,
    onFinalizeTranscripts,
  });
  callbacksRef.current = {
    onStateUpdate,
    onLatencyUpdate,
    onTranscriptMessage,
    onUpdateLastTranscript,
    onFinalizeTranscripts,
  };

  const stopPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current = [];
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    setIsModelSpeaking(false);
  }, []);

  const stopSession = useCallback(() => {
    isConnectedRef.current = false;
    setIsConnected(false);
    setIsConnecting(false);
    stopPlayback();

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    setAudioLevels(new Array(28).fill(0.08));
  }, [stopPlayback]);

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, [stopSession]);

  const scheduleAudioChunk = useCallback((base64Pcm: string) => {
    const outCtx = outputCtxRef.current;
    if (!outCtx) return;

    if (outCtx.state === 'suspended') {
      outCtx.resume().catch(() => {});
    }

    const floats = base64ToFloat32Pcm(base64Pcm);
    if (floats.length === 0) return;

    const buffer = outCtx.createBuffer(1, floats.length, 24000);
    buffer.copyToChannel(new Float32Array(floats), 0);

    const source = outCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(outCtx.destination);

    const now = outCtx.currentTime;
    if (nextStartTimeRef.current < now) {
      nextStartTimeRef.current = now + 0.02;
    }

    source.start(nextStartTimeRef.current);
    nextStartTimeRef.current += buffer.duration;
    activeSourcesRef.current.push(source);
    setIsModelSpeaking(true);

    // Drive waveform from output energy while model speaks
    let peak = 0;
    for (let i = 0; i < floats.length; i += 16) {
      const a = Math.abs(floats[i]);
      if (a > peak) peak = a;
    }
    const level = Math.min(1, peak * 2.2);
    setAudioLevels((prev) => [...prev.slice(1), Math.max(0.14, level)]);

    source.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
      if (activeSourcesRef.current.length === 0) {
        setIsModelSpeaking(false);
      }
    };
  }, []);

  const startSession = useCallback(async () => {
    if (isConnectedRef.current || isConnecting) return;
    warmUpNotificationAudio();
    setMicError(null);
    setIsConnecting(true);

    try {
      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;
      inputCtx.resume().catch(() => {});
      outputCtx.resume().catch(() => {});

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/live-ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (e) => {
          if (!isConnectedRef.current || ws.readyState !== WebSocket.OPEN) return;
          const channelData = e.inputBuffer.getChannelData(0);

          // Compute RMS for live waveform visualizer
          let sumSq = 0;
          for (let i = 0; i < channelData.length; i += 8) {
            sumSq += channelData[i] * channelData[i];
          }
          const rms = Math.sqrt(sumSq / (channelData.length / 8));
          const normalized = Math.min(1, rms * 6.5);
          if (activeSourcesRef.current.length === 0) {
            setAudioLevels((prev) => [...prev.slice(1), Math.max(0.08, normalized)]);
          }

          const base64Audio = floatTo16BitPcmBase64(channelData, inputCtx.sampleRate, 16000);
          ws.send(JSON.stringify({ type: 'audio', audio: base64Audio }));
        };

        source.connect(processor);
        processor.connect(inputCtx.destination);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type: string;
            data?: string;
            text?: string;
            state?: VaniOpsState;
            latencyMs?: number;
            message?: string;
          };

          if (msg.type === 'ready') {
            isConnectedRef.current = true;
            setIsConnected(true);
            setIsConnecting(false);
            playLiveStartChime();
            if (msg.state) callbacksRef.current.onStateUpdate(msg.state);
            callbacksRef.current.onTranscriptMessage({
              id: `sys-${Date.now()}`,
              role: 'system',
              text: 'Gemini Live audio stream active · Speak naturally in Telugu, Hindi, or English (interrupt anytime).',
              timestamp: makeTime(),
            });
          } else if (msg.type === 'audio' && msg.data) {
            scheduleAudioChunk(msg.data);
          } else if (msg.type === 'inputTranscript' && msg.text) {
            callbacksRef.current.onUpdateLastTranscript('user', msg.text);
          } else if (msg.type === 'outputTranscript' && msg.text) {
            callbacksRef.current.onUpdateLastTranscript('assistant', msg.text);
          } else if (msg.type === 'interrupted') {
            stopPlayback();
            callbacksRef.current.onFinalizeTranscripts();
            callbacksRef.current.onTranscriptMessage({
              id: `int-${Date.now()}`,
              role: 'system',
              text: 'Barge-in detected — VaniOps stopped playback to listen.',
              timestamp: makeTime(),
            });
          } else if (msg.type === 'latency' && typeof msg.latencyMs === 'number') {
            callbacksRef.current.onLatencyUpdate(msg.latencyMs);
          } else if (msg.type === 'state' && msg.state) {
            callbacksRef.current.onStateUpdate(msg.state);
          } else if (msg.type === 'turnComplete' && msg.state) {
            callbacksRef.current.onFinalizeTranscripts();
            callbacksRef.current.onStateUpdate(msg.state);
          } else if (msg.type === 'error') {
            setMicError(msg.message || 'Live voice session error.');
            stopSession();
          } else if (msg.type === 'closed') {
            stopSession();
          }
        } catch {
          // ignore parse error
        }
      };

      ws.onerror = () => {
        setMicError('Could not establish Gemini Live WebSocket connection.');
        stopSession();
      };

      ws.onclose = () => {
        if (isConnectedRef.current) {
          stopSession();
        }
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Microphone access failed.';
      setMicError(
        msg.includes('Permission') || msg.includes('NotAllowed')
          ? 'Microphone permission denied. Use Quick Demo buttons or allow mic access in browser settings.'
          : msg
      );
      stopSession();
    }
  }, [isConnecting, scheduleAudioChunk, stopPlayback, stopSession]);

  const sendLiveText = useCallback((text: string): boolean => {
    if (!isConnectedRef.current || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      return false;
    }
    stopPlayback();
    wsRef.current.send(JSON.stringify({ type: 'text', text }));
    return true;
  }, [stopPlayback]);

  return {
    isConnected,
    isConnecting,
    isModelSpeaking,
    micError,
    audioLevels,
    startSession,
    stopSession,
    sendLiveText,
    clearMicError: () => setMicError(null),
  };
}
