import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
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

const QUICK_COUNTER_PROMPTS = [
  { label: 'Pharmacy Stock', command: 'What medicine available in pharmacy?' },
  { label: 'Low Stock', command: 'Check all low stock items' },
  { label: 'Kirana Stock', command: 'Check all Kirana grocery items in stock' },
] as const;

function renderInlineBold(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#0B1F3A]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function FormattedTranscriptText({ text, isUser }: { text: string; isUser: boolean }) {
  if (isUser) {
    return <span>{text}</span>;
  }

  const lines = text.split('\n');
  return (
    <div className="space-y-1">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;
        const isBullet = /^[-•*]\s+/.test(line);
        const content = isBullet ? line.replace(/^[-•*]\s+/, '') : line;
        if (isBullet) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className="text-[#1A73E8] font-bold leading-5" aria-hidden="true">
                •
              </span>
              <span className="flex-1 leading-relaxed">{renderInlineBold(content)}</span>
            </div>
          );
        }
        return (
          <p key={idx} className="leading-relaxed">
            {renderInlineBold(content)}
          </p>
        );
      })}
    </div>
  );
}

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
  const [showDemoTray, setShowDemoTray] = useState(true);
  const [demoLangFilter, setDemoLangFilter] = useState<'All' | 'Hindi/EN' | 'Telugu/EN'>('All');
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const toggleSound = () => {
    const next = !soundMuted;
    setSoundMuted(next);
    setNotificationSoundMuted(next);
  };

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcripts]);

  const filteredDemos = useMemo(() => {
    if (demoLangFilter === 'Hindi/EN') {
      return QUICK_DEMO_COMMANDS.filter((c) => c.lang !== 'Telugu/English');
    }
    if (demoLangFilter === 'Telugu/EN') {
      return QUICK_DEMO_COMMANDS.filter((c) => c.lang === 'Telugu/English');
    }
    return QUICK_DEMO_COMMANDS;
  }, [demoLangFilter]);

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
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-[#F8FAFC]">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-[#0B1F3A] font-[var(--font-display)] truncate">
              Voice Command Console
            </h2>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide border whitespace-nowrap ${
                isLiveConnected
                  ? 'bg-[#0F9D58]/10 text-[#0F9D58] border-[#0F9D58]/30'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {isLiveConnected ? 'Live' : 'Counter POS'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5 truncate">
            Telugu, Hindi &amp; English · Real-time billing &amp; stock
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={toggleSound}
            title={soundMuted ? 'Unmute soft notification chimes' : 'Mute soft notification chimes'}
            aria-label={soundMuted ? 'Unmute notification chimes' : 'Mute notification chimes'}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-[#0B1F3A] hover:border-slate-300 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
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
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-[#0B1F3A] hover:border-slate-300 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>
        </div>
      </div>

      {/* Live Voice Studio Controls */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 space-y-2.5 bg-white">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <button
            type="button"
            onClick={isLiveConnected ? onStopLive : onStartLive}
            disabled={isLiveConnecting}
            className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap ${
              isLiveConnected
                ? 'bg-[#DB4437] text-white hover:bg-[#c5392d]'
                : 'bg-[#0B1F3A] text-white hover:bg-[#143056]'
            } disabled:opacity-60`}
          >
            {isLiveConnecting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Connecting Voice...</span>
              </>
            ) : isLiveConnected ? (
              <>
                <MicOff className="w-4 h-4" />
                <span>Stop Live Voice</span>
              </>
            ) : (
              <>
                <Mic className="w-4 h-4 text-[#34A853]" />
                <span>Start Live Voice Session</span>
              </>
            )}
          </button>

          <div className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-600 shrink-0 whitespace-nowrap">
            <Volume2 className={`w-3.5 h-3.5 ${isLiveConnected ? 'text-[#0F9D58]' : 'text-slate-400'}`} />
            <span>Interrupt Ready</span>
          </div>
        </div>

        <WaveformVisualizer
          levels={audioLevels}
          isActive={isLiveConnected}
          isModelSpeaking={isModelSpeaking}
        />

        {micError && (
          <div className="flex items-start justify-between gap-2 p-2.5 rounded-lg border border-[#DB4437]/40 bg-[#DB4437]/5 text-xs text-[#991B1B]">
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
          className="mx-4 sm:mx-5 mt-3 p-3.5 rounded-xl border border-[#DB4437] bg-[#DB4437]/5 space-y-2.5"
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

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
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
      <div className="flex-1 min-h-[250px] max-h-[380px] overflow-y-auto px-4 sm:px-5 py-4 space-y-3 bg-[#F8FAFC]">
        {transcripts.map((entry) => {
          if (entry.role === 'system') {
            return (
              <div
                key={entry.id}
                className="text-[11px] text-slate-500 text-center py-1 px-2 rounded-md bg-slate-100/80 mx-auto max-w-[95%]"
              >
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
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mb-1 px-0.5">
                <span className="font-semibold text-[#0B1F3A]">
                  {isUser ? 'Shopkeeper' : 'VaniOps Agent'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{entry.timestamp}</span>
              </div>
              <div
                className={`max-w-[92%] px-3.5 py-2.5 rounded-xl text-sm ${
                  isUser
                    ? 'bg-[#0B1F3A] text-white'
                    : entry.guardrailAlert
                    ? 'bg-[#DB4437]/10 border border-[#DB4437]/40 text-[#991B1B]'
                    : 'bg-white border border-slate-200 text-[#0B1F3A]'
                }`}
              >
                <FormattedTranscriptText text={entry.text} isUser={isUser} />
              </div>
            </div>
          );
        })}
        {isProcessingText && (
          <div className="flex items-center gap-2 text-xs text-slate-600 py-1.5 px-3 rounded-lg bg-white border border-slate-200 w-fit">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1A73E8]" />
            <span>Checking live stock &amp; Khata guardrails...</span>
          </div>
        )}
        <div ref={transcriptEndRef} />
      </div>

      {/* Quick One-Tap Stock & Command Bar + Input */}
      <div className="border-t border-slate-200 bg-white px-4 sm:px-5 pt-2.5 pb-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-slate-400 mr-0.5">Quick ask:</span>
          {QUICK_COUNTER_PROMPTS.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={isProcessingText}
              onClick={() => onSendCommand(item.command)}
              className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-medium text-[#0B1F3A] hover:border-[#1A73E8] hover:text-[#1A73E8] hover:bg-[#1A73E8]/[0.04] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {item.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <button
            type="button"
            onClick={isLiveConnected ? onStopLive : onStartLive}
            disabled={isLiveConnecting}
            title={isLiveConnected ? 'Stop Live Voice' : 'Start Live Voice'}
            aria-label={isLiveConnected ? 'Stop Live Voice' : 'Start Live Voice'}
            className={`p-2.5 rounded-lg border transition-colors shrink-0 cursor-pointer ${
              isLiveConnected
                ? 'border-[#DB4437]/40 bg-[#DB4437]/10 text-[#DB4437] hover:bg-[#DB4437]/15'
                : 'border-slate-200 bg-slate-50 text-[#0B1F3A] hover:border-[#1A73E8] hover:text-[#1A73E8]'
            }`}
          >
            {isLiveConnected ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Ask stock, bill, or speak (HI / TE / EN)..."
            className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1A73E8]/30 focus:border-[#1A73E8]"
          />

          <button
            type="submit"
            disabled={!inputText.trim() || isProcessingText}
            className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg bg-[#1A73E8] text-white text-sm font-semibold hover:bg-[#155ec2] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send</span>
          </button>
        </form>
      </div>

      {/* Collapsible & Filterable Top 10 Quick Demo Commands */}
      <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-[#F8FAFC] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowDemoTray((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B1F3A] hover:text-[#1A73E8] transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#1A73E8]" />
            <span>Top 10 Demo Voice Commands</span>
            {showDemoTray ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>

          {showDemoTray && (
            <div
              className="flex items-center gap-1 p-0.5 rounded-md bg-slate-200/70"
              role="group"
              aria-label="Filter demo commands by language"
            >
              {(['All', 'Hindi/EN', 'Telugu/EN'] as const).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setDemoLangFilter(filter)}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    demoLangFilter === filter
                      ? 'bg-white text-[#0B1F3A]'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  {filter}
                </button>
              ))}
            </div>
          )}
        </div>

        {showDemoTray && (
          <div className="max-h-[240px] overflow-y-auto pr-1 space-y-1.5">
            {filteredDemos.map((cmd, idx) => (
              <button
                key={cmd.id}
                type="button"
                disabled={isProcessingText}
                onClick={() => onSendCommand(cmd.text)}
                className="w-full text-left px-3 py-2 rounded-lg border border-slate-200 bg-white hover:border-[#1A73E8] hover:bg-[#1A73E8]/[0.03] transition-colors disabled:opacity-50 cursor-pointer group"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 mb-0.5">
                  <span className="font-semibold text-[#1A73E8] truncate">
                    {String(idx + 1).padStart(2, '0')}. {cmd.label}
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    <span className="text-slate-400">{cmd.lang}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-500 group-hover:text-[#1A73E8] transition-colors font-medium">
                      Run
                    </span>
                  </span>
                </div>
                <div className="text-xs text-[#0B1F3A] leading-snug">
                  &ldquo;{cmd.text}&rdquo;
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
