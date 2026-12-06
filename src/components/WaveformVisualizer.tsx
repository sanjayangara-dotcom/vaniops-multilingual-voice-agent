interface WaveformVisualizerProps {
  levels: number[];
  isActive: boolean;
  isModelSpeaking: boolean;
}

export function WaveformVisualizer({ levels, isActive, isModelSpeaking }: WaveformVisualizerProps) {
  return (
    <div
      className="flex items-center justify-center gap-1 h-12 px-3 rounded-lg bg-[#0B1F3A]/5 border border-slate-200"
      aria-label="Audio waveform activity"
    >
      {levels.map((level, idx) => {
        const clamped = isActive ? Math.max(0.12, Math.min(1, level)) : 0.1;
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
              height: '36px',
              transform: `scaleY(${heightPct / 100})`,
              transformOrigin: 'center',
            }}
          />
        );
      })}
    </div>
  );
}
