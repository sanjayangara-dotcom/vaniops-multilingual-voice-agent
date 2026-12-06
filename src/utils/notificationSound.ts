// Gentle Web Audio API notification chimes (no external audio assets required)

let sharedAudioCtx: AudioContext | null = null;
let soundMuted = false;

export function isNotificationSoundMuted(): boolean {
  return soundMuted;
}

export function setNotificationSoundMuted(muted: boolean): void {
  soundMuted = muted;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function warmUpNotificationAudio(): void {
  getAudioContext();
}

function playTone(
  ctx: AudioContext,
  freqHz: number,
  startOffsetSec: number,
  durationSec: number,
  peakGain: number
): void {
  const start = ctx.currentTime + startOffsetSec;
  const end = start + durationSec;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freqHz, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peakGain, start + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(start);
  osc.stop(end + 0.02);
}

/** Soft ascending two-note chime when Gemini Live session starts */
export function playLiveStartChime(): void {
  if (soundMuted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playTone(ctx, 523.25, 0, 0.16, 0.055); // C5
    playTone(ctx, 659.25, 0.09, 0.24, 0.06); // E5
  } catch {
    // ignore audio scheduling failure
  }
}

/** Soft, subtle pop when a counter/chat message is sent */
export function playMessageSendChime(): void {
  if (soundMuted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playTone(ctx, 587.33, 0, 0.11, 0.04); // D5
  } catch {
    // ignore
  }
}

/** Soft warm confirmation chime when a response/message is received */
export function playMessageReceivedChime(): void {
  if (soundMuted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playTone(ctx, 659.25, 0, 0.12, 0.045); // E5
    playTone(ctx, 783.99, 0.08, 0.2, 0.05); // G5
  } catch {
    // ignore
  }
}
