import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldAlert,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type { OperationMode, PendingCreditOverride, TranscriptMessage } from '../types/vaniops';
import {
  isNotificationSoundMuted,
  setNotificationSoundMuted,
} from '../utils/notificationSound';
import { WaveformVisualizer } from './WaveformVisualizer';

export const QUICK_DEMO_COMMANDS = [
  {
    id: 'demo-1',
    lang: 'Hindi/English',
    label: 'Hindi/English Khata + Stock Check',
    text: '2 strip Dolo 650 aur 1 Crocin add karo Sharma ji ke khate mein, aur stock check karo',
  },
  {
    id: 'demo-2',
    lang: 'English',
    label: 'Mid-Session Quantity Correction',
    text: 'Wait, make that 3 strips of Dolo 650 instead of 2',
  },
  {
    id: 'demo-3',
    lang: 'English',
    label: 'Credit Limit Guardrail Trigger',
    text: 'Add 10 bags rice to Lakshmi Medicals khata',
  },
  {
    id: 'demo-4',
    lang: 'Hindi/English',
    label: 'Walk-in Cash Counter Sale',
    text: 'Walk-in customer ko 2 packet Tata Salt aur 1 Aashirvaad Atta 10kg cash mein de do',
  },
  {
    id: 'demo-5',
    lang: 'Hindi/English',
    label: 'Overdue Khata Payment Credit (UPI)',
    text: 'Ganesh Traders ke khate mein 2000 rupees UPI jama karo aur balance batao',
  },
  {
    id: 'demo-6',
    lang: 'Hindi/English',
    label: 'Daily Unit Price Update by Voice',
    text: 'Aaj Sona Masoori rice ka unit price 1400 rupees kar do',
  },
  {
    id: 'demo-7',
    lang: 'Hindi/English',
    label: 'Voice Translate & Add Customer',
    text: 'Naya customer Vikram Kirana add karo, phone 9876543210, limit 6000, baki 350, Hindi',
  },
  {
    id: 'demo-8',
    lang: 'English',
    label: 'Low Stock Audit & UPI Pharmacy Sale',
    text: 'Check all low stock items and add 2 bottles Benadryl to Ananya General Store on UPI',
  },
  {
    id: 'demo-9',
    lang: 'Telugu/English',
    label: 'Telugu/English Cash Credit + Stock Minus',
    text: 'Ramesh account lo 500 cash credit cheyi, Sona Masoori rice 2 bags minus cheyi',
  },
  {
    id: 'demo-10',
    lang: 'Telugu/English',
    label: 'Telugu/English Voice Add Customer',
    text: 'Kotha customer Sanjay add cheyi, phone 9848099112, limit 5000, due 0, Telugu',
  },
];

interface VoiceConsoleProps {
  mode: OperationMode;
  isLiveConnected: boolean;
  isLiveConnecting: boolean;
  isModelSpeaking: boolean;
  isProcessingText: boolean;
  micError: string | null;
  audioLevels: number[];
  transcripts: TranscriptMessage[];
  pendingOverride: PendingCreditOverride | null;
  canUndo: boolean;
  onStartLive: () => void;
  onStopLive: () => void;
  onSendCommand: (text: string) => void;
  onUndoLast: () => void;
  onResolveOverride: (approve: boolean) => void;
  onClearMicError: () => void;
}

export function VoiceConsole({
  mode,
  isLiveConnected,
  isLiveConnecting,
  isModelSpeaking,
  isProcessingText,
  micError,
  audioLevels,
  transcripts,
  pendingOverride,
  canUndo,
  onStartLive,
  onStopLive,
  onSendCommand,
  onUndoLast,
  onResolveOverride,
  onClearMicError,
}: VoiceConsoleProps) {
  const [inputText, setInputText] = useState('');
  const [soundMuted, setSoundMuted] = useState(() => isNotificationSoundMuted());
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const toggleSound = () => {
    const next = !soundMuted;
    setSoundMuted(next);
    setNotificationSoundMuted(next);
  };

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcripts]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || isProcessingText) return;
    setInputText('');
    onSendCommand(trimmed);
  };

  return (
    <section
      aria-label="Live Voice Command Console"
      className="flex flex-col bg-white border border-slate-200 rounded-xl overflow-hidden h-full"
    >
      {/* Console Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70">
        <div>
          <h2 className="text-base font-semibold text-[#0B1F3A] font-[var(--font-display)]">
            Live Voice Command Console
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {mode === 'counter'
              ? 'Counter POS · Telugu, Hindi & English'
              : 'Field Beat Agent · Collections & Dispatch'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleSound}
            title={soundMuted ? 'Unmute soft notification chimes' : 'Mute soft notification chimes'}
            aria-label={soundMuted ? 'Unmute notification chimes' : 'Mute notification chimes'}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white text-[#0B1F3A] hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            {soundMuted ? (
              <VolumeX className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-[#0F9D58]" />
            )}
            <span className="hidden sm:inline">{soundMuted ? 'Muted' : 'Chimes'}</span>
          </button>

          <button
            type="button"
            onClick={onUndoLast}
            disabled={!canUndo || isProcessingText}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Undo Last Action</span>
          </button>
        </div>
      </div>

      {/* Live Mic Trigger + Waveform */}
      <div className="p-5 border-b border-slate-200 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <button
            type="button"
            onClick={isLiveConnected ? onStopLive : onStartLive}
            disabled={isLiveConnecting}
            className={`relative flex-1 inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl font-semibold text-sm transition-all cursor-pointer whitespace-nowrap ${
              isLiveConnected
                ? 'bg-[#DB4437] text-white hover:bg-[#c5392d]'
                : 'bg-[#1A73E8] text-white hover:bg-[#155ec2]'
            } disabled:opacity-60`}
          >
            {isLiveConnecting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Connecting Gemini Live...</span>
              </>
            ) : isLiveConnected ? (
              <>
                <MicOff className="w-4 h-4" />
                <span>Stop Live Voice Session</span>
              </>
            ) : (
              <>
                <Mic className="w-4 h-4" />
                <span>Start Live Voice Session</span>
              </>
            )}
          </button>

          <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-[#0B1F3A] shrink-0">
            {isLiveConnected ? (
              <>
                <span className="w-2 h-2 rounded-full bg-[#0F9D58] animate-pulse" aria-hidden="true" />
                <span>Barge-In / Interrupt Ready</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5 text-slate-500" />
                <span className="text-slate-600">Barge-In / Interrupt Ready</span>
              </>
            )}
          </div>
        </div>

        <WaveformVisualizer
          levels={audioLevels}
          isActive={isLiveConnected}
          isModelSpeaking={isModelSpeaking}
        />

        {micError && (
          <div className="flex items-start justify-between gap-2 p-3 rounded-lg border border-[#DB4437]/40 bg-[#DB4437]/5 text-xs text-[#991B1B]">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-[#DB4437] shrink-0 mt-0.5" />
              <span>{micError}</span>
            </div>
            <button
              type="button"
              onClick={onClearMicError}
              className="text-slate-500 hover:text-slate-800 shrink-0 cursor-pointer"
              aria-label="Dismiss microphone alert"
            >
              <XCircle className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Pending Credit Limit Guardrail Banner */}
      {pendingOverride && (
        <div
          role="alert"
          className="mx-5 mt-4 p-4 rounded-xl border border-[#DB4437] bg-[#DB4437]/5 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-[#DB4437] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="text-sm font-semibold text-[#991B1B]">
                Credit Limit Guardrail Triggered — {pendingOverride.customerName}
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                Order of{' '}
                <span className="font-mono tabular-nums font-semibold">
                  ₹{pendingOverride.orderAmount.toLocaleString('en-IN')}
                </span>{' '}
                pushes pending due from{' '}
                <span className="font-mono tabular-nums">
                  ₹{pendingOverride.currentDue.toLocaleString('en-IN')}
                </span>{' '}
                to{' '}
                <span className="font-mono tabular-nums font-semibold text-[#DB4437]">
                  ₹{pendingOverride.projectedDue.toLocaleString('en-IN')}
                </span>{' '}
                (exceeds{' '}
                <span className="font-mono tabular-nums">
                  ₹{pendingOverride.creditLimit.toLocaleString('en-IN')}
                </span>{' '}
                limit by{' '}
                <span className="font-mono tabular-nums font-semibold">
                  ₹{pendingOverride.excessAmount.toLocaleString('en-IN')}
                </span>
                ).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => onResolveOverride(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#DB4437] text-white text-xs font-semibold hover:bg-[#c5392d] transition-colors cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Owner Override: Approve</span>
            </button>
            <button
              type="button"
              onClick={() => onResolveOverride(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Keep Blocked</span>
            </button>
          </div>
        </div>
      )}

      {/* Real-time Scrolling Live Transcript */}
      <div className="flex-1 min-h-[240px] max-h-[340px] overflow-y-auto px-5 py-4 space-y-3 bg-slate-50/40">
        {transcripts.map((entry) => {
          if (entry.role === 'system') {
            return (
              <div key={entry.id} className="text-xs text-slate-500 text-center py-1">
                <span>{entry.text}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{entry.timestamp}</span>
              </div>
            );
          }

          const isUser = entry.role === 'user';
          return (
            <div
              key={entry.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
            >
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mb-1">
                <span className="font-semibold text-[#0B1F3A]">
                  {isUser ? 'Counter / Field User' : 'VaniOps Agent'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{entry.timestamp}</span>
              </div>
              <div
                className={`max-w-[92%] px-3.5 py-2.5 rounded-xl text-sm leading-relaxed ${
                  isUser
                    ? 'bg-[#0B1F3A] text-white'
                    : entry.guardrailAlert
                    ? 'bg-[#DB4437]/10 border border-[#DB4437]/40 text-[#991B1B]'
                    : 'bg-white border border-slate-200 text-[#0B1F3A]'
                }`}
              >
                {entry.text}
              </div>
            </div>
          );
        })}
        {isProcessingText && (
          <div className="flex items-center gap-2 text-xs text-slate-500 py-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1A73E8]" />
            <span>Grounding SKUs &amp; checking Khata guardrails...</span>
          </div>
        )}
        <div ref={transcriptEndRef} />
      </div>

      {/* Text Fallback Input */}
      <form onSubmit={handleSubmit} className="px-5 py-3 border-t border-slate-200 bg-white flex items-center gap-2">
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Type or speak in Telugu, Hindi, or English..."
          className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1A73E8]/30 focus:border-[#1A73E8]"
        />
        <button
          type="submit"
          disabled={!inputText.trim() || isProcessingText}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1A73E8] text-white text-sm font-medium hover:bg-[#155ec2] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Send</span>
        </button>
      </form>

      {/* Quick Demo Test Buttons */}
      <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/70 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[#0B1F3A]">
            Top 10 Quick Demo Commands
          </h3>
          <span className="text-[11px] text-slate-500">
            {isLiveConnected ? 'Sends to Live Voice' : '8 Hindi/EN · 2 Telugu/EN'}
          </span>
        </div>

        <div className="max-h-[290px] overflow-y-auto pr-1 space-y-2">
          {QUICK_DEMO_COMMANDS.map((cmd, idx) => (
            <button
              key={cmd.id}
              type="button"
              disabled={isProcessingText}
              onClick={() => onSendCommand(cmd.text)}
              className="w-full text-left px-3 py-2.5 rounded-lg border border-slate-200 bg-white hover:border-[#1A73E8] hover:bg-[#1A73E8]/[0.03] transition-colors disabled:opacity-50 cursor-pointer group"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 mb-0.5">
                <span className="font-medium text-[#1A73E8] truncate">
                  {String(idx + 1).padStart(2, '0')}. {cmd.label}
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  <span className="text-slate-400">{cmd.lang}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-400 group-hover:text-[#1A73E8] transition-colors font-medium">
                    Run
                  </span>
                </span>
              </div>
              <div className="text-xs font-medium text-[#0B1F3A] leading-snug">
                &ldquo;{cmd.text}&rdquo;
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
