interface WaveformVisualizerProps {
  levels: number[];
  isActive: boolean;
  isModelSpeaking: boolean;
}

export function WaveformVisualizer({ levels, isActive, isModelSpeaking }: WaveformVisualizerProps) {
  return (
    <div
      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border transition-colors ${
        isActive
          ? isModelSpeaking
            ? 'bg-[#0F9D58]/[0.07] border-[#0F9D58]/30'
            : 'bg-[#1A73E8]/[0.06] border-[#1A73E8]/30'
          : 'bg-slate-50 border-slate-200'
      }`}
      aria-label="Audio waveform activity"
    >
      <div className="flex items-center gap-2 shrink-0">
        <span
          className={`text-[11px] font-semibold tracking-tight ${
            !isActive
              ? 'text-slate-500'
              : isModelSpeaking
              ? 'text-[#0F9D58]'
              : 'text-[#1A73E8]'
          }`}
        >
          {!isActive ? 'Mic Standby' : isModelSpeaking ? 'Agent Speaking' : 'Listening Live'}
        </span>
      </div>

      <div className="flex items-center justify-center gap-1 h-8 flex-1 overflow-hidden">
        {levels.map((level, idx) => {
          const clamped = isActive ? Math.max(0.14, Math.min(1, level)) : 0.12;
          const heightPct = Math.round(clamped * 100);
          const barColor = !isActive
            ? 'bg-slate-300'
            : isModelSpeaking
            ? 'bg-[#0F9D58]'
            : 'bg-[#1A73E8]';

          return (
            <div
              key={idx}
              className={`w-1 rounded-full transition-transform duration-75 ${barColor}`}
              style={{
                height: '28px',
                transform: `scaleY(${heightPct / 100})`,
                transformOrigin: 'center',
              }}
            />
          );
        })}
      </div>

      <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0 hidden sm:inline">
        {isActive ? '16kHz' : 'Ready'}
      </span>
    </div>
  );
}
