import React from 'react';
import { FolderOpen, Mic, MicOff, SlidersHorizontal, Trophy } from 'lucide-react';
import { midiToNoteName } from '../audio/musicTheory';
import type { LivePitchFrame, SessionScore, SongSection } from '../types/singcoach';

interface TopStatusBarProps {
  songTitle: string;
  isDemo: boolean;
  activeSection: SongSection | null;
  activeTargetMidi: number | null;
  livePitch: LivePitchFrame | null;
  score: SessionScore;
  micActive: boolean;
  micError: string | null;
  onToggleMic: () => void;
  onOpenSongPack: () => void;
  onOpenCalibration: () => void;
  onOpenSummary: () => void;
}

export const TopStatusBar: React.FC<TopStatusBarProps> = ({
  songTitle,
  isDemo,
  activeSection,
  activeTargetMidi,
  livePitch,
  score,
  micActive,
  micError,
  onToggleMic,
  onOpenSongPack,
  onOpenCalibration,
  onOpenSummary,
}) => {
  const sungNote = livePitch?.noteName ?? '—';
  const resolvedTargetMidi = livePitch?.targetMidi ?? activeTargetMidi;
  const targetNote =
    resolvedTargetMidi !== null && resolvedTargetMidi !== undefined
      ? midiToNoteName(resolvedTargetMidi)
      : '—';

  const cents = livePitch?.centsFromTarget;
  const centsText =
    cents !== null && cents !== undefined
      ? `${cents > 0 ? '+' : ''}${Math.round(cents)}c`
      : '—';

  const pitchColorClass =
    livePitch?.judgement === 'in-tune'
      ? 'text-[#34d399]'
      : livePitch?.judgement === 'close'
        ? 'text-[#f59e0b]'
        : livePitch?.judgement === 'off'
          ? 'text-[#f43f5e]'
          : 'text-[#f4f2ed]';

  return (
    <header className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#242a38] bg-[#151820] px-3.5 py-2.5 sm:px-4">
      {/* Brand + Song Title */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#2f3647] bg-[#1c212d]">
            <span className="h-2.5 w-2.5 rounded-full bg-[#e6b86a]" />
          </div>
          <h1 className="text-base font-extrabold tracking-[-0.02em] text-[#f4f2ed]">
            SingCoach
          </h1>
        </div>

        <div className="hidden h-5 w-px bg-[#262c3a] sm:block" />

        <div className="flex items-center gap-2 min-w-0">
          <span
            title={songTitle}
            className="truncate text-sm font-semibold text-[#e2e5ec] max-w-[145px] sm:max-w-[170px] xl:max-w-[225px]"
          >
            {songTitle}
          </span>
          <span
            className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
              isDemo
                ? 'bg-[#e6b86a]/15 text-[#e6b86a]'
                : 'bg-[#34d399]/15 text-[#34d399]'
            }`}
          >
            {isDemo ? 'Demo' : 'Eigen pakket'}
          </span>
        </div>
      </div>

      {/* Center Live Telemetry Strip */}
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        {/* Active Section */}
        <div className="flex items-center gap-1.5 rounded-lg border border-[#242b3a] bg-[#101319] px-2.5 py-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#7e8799]">
            Sectie
          </span>
          <span className="text-xs font-bold text-[#e6b86a]">
            {activeSection?.name ?? '—'}
          </span>
        </div>

        {/* Live Note vs Target Note */}
        <div className="flex items-center gap-2 rounded-lg border border-[#242b3a] bg-[#101319] px-2.5 py-1.5 font-mono text-xs tabular-nums">
          <div className="flex items-center gap-1">
            <span className="font-sans text-[10px] font-semibold uppercase tracking-wider text-[#7e8799]">
              Jij
            </span>
            <span className={`font-bold min-w-[30px] text-center ${pitchColorClass}`}>
              {sungNote}
            </span>
          </div>
          <span className="text-[#4a5366]">/</span>
          <div className="flex items-center gap-1">
            <span className="font-sans text-[10px] font-semibold uppercase tracking-wider text-[#7e8799]">
              Doel
            </span>
            <span className="font-bold text-[#e6b86a] min-w-[30px] text-center">
              {targetNote}
            </span>
          </div>
          <span className={`hidden sm:inline-block min-w-[44px] text-right font-semibold ${pitchColorClass}`}>
            {centsText}
          </span>
        </div>

        {/* Live Accuracy % */}
        <button
          id="open-summary-btn"
          type="button"
          onClick={onOpenSummary}
          title="Bekijk sessie-overzicht per sectie"
          className="flex items-center gap-1.5 rounded-lg border border-[#242b3a] bg-[#101319] px-2.5 py-1.5 text-xs font-semibold transition hover:border-[#3b455b] hover:bg-[#191e29] cursor-pointer"
        >
          <Trophy className="h-3.5 w-3.5 text-[#e6b86a]" />
          <span className="font-mono font-bold tabular-nums text-[#f4f2ed]">
            {score.totalScoredFrames > 0 ? `${score.accuracyPct}%` : '—'}
          </span>
          <span className="hidden md:inline text-[11px] text-[#7e8799]">zuiver</span>
        </button>
      </div>

      {/* Right Action Buttons */}
      <div className="flex items-center gap-2">
        <button
          id="header-mic-toggle-btn"
          type="button"
          onClick={onToggleMic}
          title={micError || (micActive ? 'Microfoon uitschakelen' : 'Microfoon inschakelen')}
          className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
            micActive
              ? 'border-[#34d399]/50 bg-[#34d399]/15 text-[#34d399] hover:bg-[#34d399]/25'
              : 'border-[#2f3647] bg-[#1e2330] text-[#f4f2ed] hover:border-[#e6b86a]/60'
          }`}
        >
          {micActive ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
          <span className="hidden sm:inline">{micActive ? 'Mic aan' : 'Mic uit'}</span>
        </button>

        <button
          id="open-calibration-btn"
          type="button"
          onClick={onOpenCalibration}
          className="flex items-center gap-1.5 rounded-xl border border-[#2a3140] bg-[#1a1f2a] px-3 py-1.5 text-xs font-semibold text-[#e2e5ec] transition hover:border-[#424d63] hover:bg-[#222837] cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#e6b86a]" />
          <span className="hidden md:inline">Kalibratie</span>
        </button>

        <button
          id="open-songpack-btn"
          type="button"
          onClick={onOpenSongPack}
          className="flex items-center gap-1.5 rounded-xl border border-[#e6b86a]/40 bg-[#e6b86a]/12 px-3 py-1.5 text-xs font-semibold text-[#f4f2ed] transition hover:border-[#e6b86a] hover:bg-[#e6b86a]/20 cursor-pointer"
        >
          <FolderOpen className="h-3.5 w-3.5 text-[#e6b86a]" />
          <span>Bestanden</span>
        </button>
      </div>
    </header>
  );
};
