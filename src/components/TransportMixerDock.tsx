import React from 'react';
import {
  AudioLines,
  Music2,
  Pause,
  Piano,
  Play,
  Repeat,
  RotateCcw,
  SkipBack,
  Volume2,
} from 'lucide-react';
import { formatTime } from '../audio/musicTheory';
import {
  TOLERANCE_LABELS,
  type CalibrationSettings,
  type LoopRange,
  type MixerSettings,
  type SongSection,
  type TolerancePreset,
} from '../types/singcoach';

interface TransportMixerDockProps {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  sections: SongSection[];
  loop: LoopRange;
  mixer: MixerSettings;
  calibration: CalibrationSettings;
  hasInstrumental: boolean;
  hasOriginal: boolean;
  hasVocal: boolean;
  hasChords: boolean;
  isCustomMode: boolean;
  onTogglePlay: () => void;
  onRestart: () => void;
  onStepBack: () => void;
  onSeek: (timeSec: number) => void;
  onJumpToSection: (section: SongSection, nextSectionStart?: number) => void;
  onToggleSectionLoop: (section: SongSection, nextSectionStart: number) => void;
  onQuickMarkSection: () => void;
  onClearLoop: () => void;
  onUpdateMixer: (patch: Partial<MixerSettings>) => void;
  onUpdateCalibration: (patch: Partial<CalibrationSettings>) => void;
}

export const TransportMixerDock: React.FC<TransportMixerDockProps> = ({
  isPlaying,
  currentTime,
  duration,
  sections,
  loop,
  mixer,
  calibration,
  hasInstrumental,
  hasOriginal,
  hasVocal,
  hasChords,
  isCustomMode,
  onTogglePlay,
  onRestart,
  onStepBack,
  onSeek,
  onJumpToSection,
  onToggleSectionLoop,
  onQuickMarkSection,
  onClearLoop,
  onUpdateMixer,
  onUpdateCalibration,
}) => {
  const hasAnyAudio = hasInstrumental || hasOriginal;
  const canSwitchOriginalInstrumental = hasInstrumental && hasOriginal;

  return (
    <section
      aria-label="Afspeel- en mixerbediening"
      className="flex flex-col gap-3 rounded-2xl border border-[#242a38] bg-[#151820] p-3.5 sm:p-4"
    >
      {/* Row 1: Transport + Timeline Scrubber */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-4">
        <div className="flex items-center gap-2 shrink-0">
          <button
            id="play-pause-btn"
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pauzeren' : 'Afspelen'}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#e6b86a] text-[#0e1014] shadow-sm transition hover:bg-[#f0c77e] active:scale-95 cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="h-5 w-5 fill-current" />
            ) : (
              <Play className="h-5 w-5 fill-current ml-0.5" />
            )}
          </button>

          <button
            id="step-back-btn"
            type="button"
            onClick={onStepBack}
            title="5 seconden terug"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#2a3140] bg-[#1b202c] text-[#d5dae3] transition hover:border-[#424d63] hover:bg-[#232938] cursor-pointer"
          >
            <SkipBack className="h-4 w-4" />
          </button>

          <button
            id="restart-btn"
            type="button"
            onClick={onRestart}
            title="Opnieuw beginnen"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#2a3140] bg-[#1b202c] text-[#d5dae3] transition hover:border-[#424d63] hover:bg-[#232938] cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>

        {/* Scrubber with loop indicator */}
        <div className="flex flex-1 items-center gap-3 min-w-0">
          <span className="font-mono text-xs font-semibold tabular-nums text-[#cfd5e0] w-10 text-right shrink-0">
            {formatTime(currentTime)}
          </span>
          <div className="relative flex flex-1 items-center">
            {loop.enabled && duration > 0 && (
              <div
                className="pointer-events-none absolute h-2 rounded-full bg-[#e6b86a]/30"
                style={{
                  left: `${(loop.start / duration) * 100}%`,
                  width: `${Math.max(1, ((loop.end - loop.start) / duration) * 100)}%`,
                }}
              />
            )}
            <input
              id="timeline-scrubber"
              type="range"
              min={0}
              max={Math.max(1, duration)}
              step={0.05}
              value={Math.min(currentTime, duration)}
              onChange={(e) => onSeek(Number(e.target.value))}
              aria-label="Tijdlijn van het nummer"
              className="studio-slider relative z-10 w-full"
            />
          </div>
          <span className="font-mono text-xs tabular-nums text-[#7e8799] w-10 shrink-0">
            {formatTime(duration)}
          </span>
        </div>

        {/* Playback Speed */}
        <div className="flex items-center gap-1 rounded-xl border border-[#242b3a] bg-[#101319] p-1 shrink-0 self-start sm:self-auto">
          {([0.75, 0.85, 1] as const).map((rate) => (
            <button
              key={rate}
              type="button"
              onClick={() => onUpdateMixer({ playbackRate: rate })}
              className={`rounded-lg px-2 py-1 font-mono text-[11px] font-semibold transition cursor-pointer ${
                mixer.playbackRate === rate
                  ? 'bg-[#262d3d] text-[#e6b86a]'
                  : 'text-[#848d9f] hover:text-[#f4f2ed]'
              }`}
              title={`Afspeelsnelheid ${rate}x (toonhoogte blijft behouden)`}
            >
              {rate === 1 ? '1.0×' : `${rate}×`}
            </button>
          ))}
        </div>
      </div>

      {/* Row 2: Section Jump & Loop Chips */}
      {sections.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#202633] pt-2.5">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-[#737c8f]">
            Secties:
          </span>
          {sections.map((sec, idx) => {
            const nextStart = sections[idx + 1]?.start ?? duration;
            const isCurrent =
              currentTime >= sec.start - 0.05 && currentTime < nextStart - 0.05;
            const isLooped =
              loop.enabled &&
              Math.abs(loop.start - sec.start) < 0.2 &&
              Math.abs(loop.end - nextStart) < 0.2;

            return (
              <div key={`${sec.name}-${sec.start}`} className="inline-flex items-center rounded-lg border border-[#252c3b] bg-[#11151d] overflow-hidden">
                <button
                  type="button"
                  onClick={() => onJumpToSection(sec, nextStart)}
                  className={`px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                    isCurrent
                      ? 'bg-[#e6b86a]/18 text-[#e6b86a] font-semibold'
                      : 'text-[#b7bfd0] hover:bg-[#1c2230] hover:text-[#f4f2ed]'
                  }`}
                >
                  {sec.name}
                </button>
                <button
                  type="button"
                  onClick={() => onToggleSectionLoop(sec, nextStart)}
                  title={isLooped ? `Stop loop op ${sec.name}` : `Herhaal ${sec.name} in loop`}
                  className={`border-l border-[#252c3b] px-1.5 py-1 transition cursor-pointer ${
                    isLooped
                      ? 'bg-[#e6b86a] text-[#0e1014]'
                      : 'text-[#6e778a] hover:bg-[#1c2230] hover:text-[#e6b86a]'
                  }`}
                >
                  <Repeat className="h-3 w-3" />
                </button>
              </div>
            );
          })}

          {isCustomMode && (
            <button
              id="quick-mark-section-btn"
              type="button"
              onClick={onQuickMarkSection}
              title="Voeg een nieuwe oefensectie toe op de huidige afspeeltijd"
              className="rounded-lg border border-dashed border-[#384359] bg-[#121722] px-2 py-1 text-[11px] font-semibold text-[#9aa4b8] hover:border-[#e6b86a]/60 hover:text-[#e6b86a] cursor-pointer"
            >
              + Sectie ({formatTime(currentTime)})
            </button>
          )}

          {loop.enabled && (
            <button
              type="button"
              onClick={onClearLoop}
              className="ml-auto rounded-lg border border-[#e6b86a]/40 bg-[#e6b86a]/12 px-2.5 py-1 text-[11px] font-semibold text-[#e6b86a] hover:bg-[#e6b86a]/20 cursor-pointer"
            >
              Loop actief ({formatTime(loop.start)}–{formatTime(loop.end)}) ×
            </button>
          )}
        </div>
      )}

      {/* Row 3: Audio Mixer & Coaching Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#202633] pt-2.5">
        {/* Left: Audio Track Switches & Volumes */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Origineel <-> Instrumentaal switch */}
          {canSwitchOriginalInstrumental && (
            <div
              className="flex items-center rounded-xl border border-[#262d3d] bg-[#101319] p-0.5"
              role="group"
              aria-label="Kies audiotrack"
            >
              <button
                id="mode-instrumental-btn"
                type="button"
                onClick={() => onUpdateMixer({ primaryMode: 'instrumental' })}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                  mixer.primaryMode === 'instrumental'
                    ? 'bg-[#e6b86a] text-[#0e1014]'
                    : 'text-[#929aa8] hover:text-[#f4f2ed]'
                }`}
              >
                Instrumentaal
              </button>
              <button
                id="mode-original-btn"
                type="button"
                onClick={() => onUpdateMixer({ primaryMode: 'original' })}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                  mixer.primaryMode === 'original'
                    ? 'bg-[#e6b86a] text-[#0e1014]'
                    : 'text-[#929aa8] hover:text-[#f4f2ed]'
                }`}
              >
                Origineel
              </button>
            </div>
          )}

          {/* Backing / Original Volume */}
          {hasAnyAudio && (
            <label className="flex items-center gap-2 text-xs text-[#a5adbd]">
              <Volume2 className="h-3.5 w-3.5 text-[#7e8799]" />
              <span className="hidden sm:inline">
                {mixer.primaryMode === 'original' && hasOriginal ? 'Origineel' : 'Backing'}
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={mixer.backingVolume}
                onChange={(e) => onUpdateMixer({ backingVolume: Number(e.target.value) })}
                className="studio-slider w-20"
              />
            </label>
          )}

          {/* Isolated Vocal Volume */}
          {hasVocal && (
            <label
              className={`flex items-center gap-2 text-xs ${
                mixer.primaryMode === 'original' && hasOriginal
                  ? 'opacity-45'
                  : 'text-[#a5adbd]'
              }`}
              title={
                mixer.primaryMode === 'original' && hasOriginal
                  ? 'Los zangspoor is gedempt terwijl Origineel speelt'
                  : 'Volume van het losse zangspoor als subtiele houvast'
              }
            >
              <AudioLines className="h-3.5 w-3.5 text-[#34d399]" />
              <span>Zangspoor</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={mixer.vocalVolume}
                onChange={(e) => onUpdateMixer({ vocalVolume: Number(e.target.value) })}
                className="studio-slider w-20"
              />
            </label>
          )}

          {/* Guide Melody Synth Piano toggle + volume */}
          <div className="flex items-center gap-2">
            <button
              id="toggle-guide-piano-btn"
              type="button"
              onClick={() =>
                onUpdateMixer({ guideMelodyEnabled: !mixer.guideMelodyEnabled })
              }
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                mixer.guideMelodyEnabled
                  ? 'border-[#e6b86a]/45 bg-[#e6b86a]/15 text-[#e6b86a]'
                  : 'border-[#272e3e] bg-[#101319] text-[#7e8799] hover:text-[#f4f2ed]'
              }`}
            >
              <Piano className="h-3.5 w-3.5" />
              <span>Gidspiano</span>
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={mixer.guideMelodyVolume}
              disabled={!mixer.guideMelodyEnabled}
              onChange={(e) => onUpdateMixer({ guideMelodyVolume: Number(e.target.value) })}
              aria-label="Volume gidsmelodie piano"
              className="studio-slider w-18 disabled:opacity-40"
            />
          </div>

          {/* Demo / MIDI-only Chords & Metronome */}
          {!hasAnyAudio && hasChords && (
            <button
              type="button"
              onClick={() => onUpdateMixer({ chordsEnabled: !mixer.chordsEnabled })}
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                mixer.chordsEnabled
                  ? 'border-[#34d399]/40 bg-[#34d399]/12 text-[#34d399]'
                  : 'border-[#272e3e] bg-[#101319] text-[#7e8799] hover:text-[#f4f2ed]'
              }`}
            >
              <Music2 className="h-3.5 w-3.5" />
              <span>Akkoorden</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onUpdateMixer({ metronomeEnabled: !mixer.metronomeEnabled })}
            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
              mixer.metronomeEnabled
                ? 'border-[#e6b86a]/45 bg-[#e6b86a]/15 text-[#e6b86a]'
                : 'border-[#272e3e] bg-[#101319] text-[#7e8799] hover:text-[#f4f2ed]'
            }`}
          >
            Klik
          </button>
        </div>

        {/* Right: Quick Tolerance & Octave Tolerance */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-[#242b3a] bg-[#101319] p-0.5">
            {(['beginner', 'normal', 'strict'] as TolerancePreset[]).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onUpdateCalibration({ tolerancePreset: preset })}
                title={`${TOLERANCE_LABELS[preset].label} (${TOLERANCE_LABELS[preset].short})`}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  calibration.tolerancePreset === preset
                    ? 'bg-[#262d3d] text-[#34d399]'
                    : 'text-[#848d9f] hover:text-[#f4f2ed]'
                }`}
              >
                {TOLERANCE_LABELS[preset].label}
              </button>
            ))}
          </div>

          <button
            id="quick-octave-toggle-btn"
            type="button"
            onClick={() =>
              onUpdateCalibration({ octaveTolerance: !calibration.octaveTolerance })
            }
            title="Sta een octaaf hoger of lager zingen toe als zuiver"
            className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
              calibration.octaveTolerance
                ? 'border-[#34d399]/40 bg-[#34d399]/12 text-[#34d399]'
                : 'border-[#272e3e] bg-[#101319] text-[#848d9f] hover:text-[#f4f2ed]'
            }`}
          >
            Octaaf ± {calibration.octaveTolerance ? 'aan' : 'uit'}
          </button>
        </div>
      </div>
    </section>
  );
};
