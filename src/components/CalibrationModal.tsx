import React, { useState } from 'react';
import { Activity, Check, Mic, MicOff, Radio, RotateCcw, X } from 'lucide-react';
import type { ClickTestResult, MicEngineMode } from '../audio/microphoneEngine';
import {
  TOLERANCE_LABELS,
  type CalibrationSettings,
  type LivePitchFrame,
  type TolerancePreset,
} from '../types/singcoach';

interface CalibrationModalProps {
  open: boolean;
  onClose: () => void;
  calibration: CalibrationSettings;
  onUpdateCalibration: (patch: Partial<CalibrationSettings>) => void;
  micActive: boolean;
  micMode: MicEngineMode;
  micError: string | null;
  micDevices: MediaDeviceInfo[];
  livePitch: LivePitchFrame | null;
  onToggleMic: () => void;
  onSelectMicDevice: (deviceId: string) => void;
  onRunClickTest: (onBeat: (beat: number, total: number) => void) => Promise<ClickTestResult>;
}

export const CalibrationModal: React.FC<CalibrationModalProps> = ({
  open,
  onClose,
  calibration,
  onUpdateCalibration,
  micActive,
  micMode,
  micError,
  micDevices,
  livePitch,
  onToggleMic,
  onSelectMicDevice,
  onRunClickTest,
}) => {
  const [clickTestRunning, setClickTestRunning] = useState(false);
  const [activeBeat, setActiveBeat] = useState(0);
  const [clickResult, setClickResult] = useState<ClickTestResult | null>(null);

  if (!open) return null;

  const rmsPct = Math.min(100, Math.round((livePitch?.rms ?? 0) * 800));
  const gatePct = Math.min(100, Math.round(calibration.rmsThreshold * 800));

  const handleStartClickTest = async () => {
    setClickTestRunning(true);
    setActiveBeat(0);
    setClickResult(null);
    try {
      const result = await onRunClickTest((beat) => setActiveBeat(beat));
      setClickResult(result);
    } finally {
      setClickTestRunning(false);
      setActiveBeat(0);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="calibration-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#2a3140] bg-[#151820] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#232938] px-5 py-4">
          <div>
            <h2
              id="calibration-modal-title"
              className="text-base font-bold text-[#f4f2ed]"
            >
              Microfoon, Pitch Detection & Kalibratie
            </h2>
            <p className="mt-0.5 text-xs text-[#8d96a8]">
              Lokale Web Audio YIN-analyse zonder spraakfilters (echoCancellation, noiseSuppression en autoGainControl uit).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Sluiten"
            className="rounded-lg p-1.5 text-[#8d96a8] transition hover:bg-[#232938] hover:text-[#f4f2ed] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Mic status & live diagnostics */}
          <div className="rounded-xl border border-[#242b3a] bg-[#101319] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onToggleMic}
                  className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
                    micActive
                      ? 'bg-[#34d399] text-[#0e1014] hover:bg-[#4ade80]'
                      : 'bg-[#e6b86a] text-[#0e1014] hover:bg-[#f0c77e]'
                  }`}
                >
                  {micActive ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                  {micActive ? 'Microfoon actief' : 'Microfoon starten'}
                </button>

                <span className="rounded-md border border-[#262d3d] bg-[#171b24] px-2 py-1 font-mono text-[11px] text-[#9aa3b2]">
                  Engine:{' '}
                  {micMode === 'worklet'
                    ? 'AudioWorklet (YIN)'
                    : micMode === 'analyser-fallback'
                      ? 'AnalyserNode (YIN fallback)'
                      : 'Inactief'}
                </span>
              </div>

              {micDevices.length > 1 && (
                <select
                  value={calibration.selectedMicDeviceId}
                  onChange={(e) => onSelectMicDevice(e.target.value)}
                  aria-label="Kies microfoon"
                  className="rounded-lg border border-[#2a3140] bg-[#181d27] px-2.5 py-1.5 text-xs text-[#f4f2ed]"
                >
                  <option value="">Standaard microfoon</option>
                  {micDevices.map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Microfoon ${i + 1}`}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {micError && (
              <p className="mt-3 rounded-lg border border-[#f43f5e]/40 bg-[#f43f5e]/10 px-3 py-2 text-xs text-[#fda4af]">
                {micError}
              </p>
            )}

            {/* Live readout strip */}
            <div className="mt-4 grid grid-cols-3 gap-2.5">
              <div className="rounded-lg border border-[#202633] bg-[#151923] px-3 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#7e8799]">
                  Frequentie
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#f4f2ed]">
                  {livePitch?.frequency ? `${livePitch.frequency.toFixed(1)} Hz` : '—'}
                </div>
              </div>
              <div className="rounded-lg border border-[#202633] bg-[#151923] px-3 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#7e8799]">
                  Noot
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-[#e6b86a]">
                  {livePitch?.noteName ?? '—'}
                </div>
              </div>
              <div className="rounded-lg border border-[#202633] bg-[#151923] px-3 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#7e8799]">
                  Helderheid (YIN)
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#34d399]">
                  {livePitch && livePitch.clarity > 0
                    ? `${Math.round(livePitch.clarity * 100)}%`
                    : '—'}
                </div>
              </div>
            </div>
          </div>

          {/* Volume Gate (RMS Threshold) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="rms-threshold-slider"
                className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#cfd5e0]"
              >
                <Activity className="h-3.5 w-3.5 text-[#e6b86a]" />
                Volume-gate (RMS-drempel)
              </label>
              <span className="font-mono text-xs tabular-nums text-[#e6b86a]">
                {calibration.rmsThreshold.toFixed(3)}
              </span>
            </div>

            {/* Live RMS Meter with Threshold marker */}
            <div className="relative h-4 w-full overflow-hidden rounded-full border border-[#262d3d] bg-[#0d1015]">
              <div
                className="h-full transition-all duration-75"
                style={{
                  width: `${rmsPct}%`,
                  backgroundColor: rmsPct >= gatePct ? '#34d399' : '#64748b',
                }}
              />
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-[#e6b86a]"
                style={{ left: `${gatePct}%` }}
                title="Ingestelde gate-drempel"
              />
            </div>

            <input
              id="rms-threshold-slider"
              type="range"
              min={0.002}
              max={0.08}
              step={0.001}
              value={calibration.rmsThreshold}
              onChange={(e) =>
                onUpdateCalibration({ rmsThreshold: Number(e.target.value) })
              }
              className="studio-slider w-full"
            />
            <p className="text-[11px] text-[#7e8799]">
              Zet de gele lijn net boven je stille kamergeluid zodat alleen je stem wordt gemeten.
            </p>
          </div>

          {/* Tolerance & Smoothing & Octave Tolerance */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-[#cfd5e0]">
                Zuiverheidstolerantie
              </div>
              <div className="space-y-1.5">
                {(['beginner', 'normal', 'strict'] as TolerancePreset[]).map((preset) => {
                  const info = TOLERANCE_LABELS[preset];
                  const selected = calibration.tolerancePreset === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onUpdateCalibration({ tolerancePreset: preset })}
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                        selected
                          ? 'border-[#34d399]/50 bg-[#34d399]/12'
                          : 'border-[#242b3a] bg-[#101319] hover:border-[#394357]'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold text-[#f4f2ed]">
                          {info.label}{' '}
                          <span className="font-mono font-semibold text-[#34d399]">
                            ({info.short})
                          </span>
                        </div>
                        <div className="text-[11px] text-[#848d9f]">{info.description}</div>
                      </div>
                      {selected && <Check className="h-4 w-4 text-[#34d399] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              {/* Octave tolerance */}
              <div className="rounded-xl border border-[#242b3a] bg-[#101319] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-[#f4f2ed]">Octaaftolerantie</div>
                    <p className="mt-0.5 text-[11px] text-[#848d9f]">
                      Een octaaf lager of hoger zingen scoort ook zuiver en blijft in beeld.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={calibration.octaveTolerance}
                    onClick={() =>
                      onUpdateCalibration({
                        octaveTolerance: !calibration.octaveTolerance,
                      })
                    }
                    className={`relative h-6 w-11 shrink-0 rounded-full transition cursor-pointer ${
                      calibration.octaveTolerance ? 'bg-[#34d399]' : 'bg-[#2c3345]'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                        calibration.octaveTolerance ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Median filter smoothing */}
              <div className="rounded-xl border border-[#242b3a] bg-[#101319] p-3.5">
                <div className="text-xs font-bold text-[#f4f2ed]">
                  Pitch smoothing (mediaanfilter)
                </div>
                <p className="mt-0.5 text-[11px] text-[#848d9f]">
                  Dempt octaafsprongen en micro-jitter in je live stemlijn.
                </p>
                <div className="mt-2.5 flex gap-2">
                  {([3, 5] as const).map((frames) => (
                    <button
                      key={frames}
                      type="button"
                      onClick={() => onUpdateCalibration({ smoothingFrames: frames })}
                      className={`flex-1 rounded-lg border py-1.5 text-xs font-semibold transition cursor-pointer ${
                        calibration.smoothingFrames === frames
                          ? 'border-[#e6b86a]/60 bg-[#e6b86a]/15 text-[#e6b86a]'
                          : 'border-[#252c3b] bg-[#171b24] text-[#8d96a8] hover:text-[#f4f2ed]'
                      }`}
                    >
                      {frames} frames {frames === 3 ? '(vlot)' : '(extra stabiel)'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Latency Calibration Slider + Click Test */}
          <div className="rounded-xl border border-[#242b3a] bg-[#101319] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-[#e6b86a]" />
                <span className="text-xs font-bold uppercase tracking-wider text-[#cfd5e0]">
                  Latency-kalibratie (koptelefoon / microfoon)
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCalibration({
                      latencyMs: Math.max(-300, calibration.latencyMs - 5),
                    })
                  }
                  className="rounded-md border border-[#2b3242] bg-[#1a1f2b] px-2 py-0.5 font-mono text-xs text-[#cfd5e0] hover:bg-[#242b3b] cursor-pointer"
                >
                  -5
                </button>
                <span className="min-w-[66px] text-center font-mono text-xs font-bold tabular-nums text-[#e6b86a]">
                  {calibration.latencyMs > 0 ? `+${calibration.latencyMs}` : calibration.latencyMs} ms
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCalibration({
                      latencyMs: Math.min(300, calibration.latencyMs + 5),
                    })
                  }
                  className="rounded-md border border-[#2b3242] bg-[#1a1f2b] px-2 py-0.5 font-mono text-xs text-[#cfd5e0] hover:bg-[#242b3b] cursor-pointer"
                >
                  +5
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateCalibration({ latencyMs: 0 })}
                  title="Reset naar 0 ms"
                  className="ml-1 rounded-md p-1 text-[#7e8799] hover:text-[#f4f2ed] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <input
              id="latency-slider"
              type="range"
              min={-300}
              max={300}
              step={5}
              value={calibration.latencyMs}
              onChange={(e) =>
                onUpdateCalibration({ latencyMs: Number(e.target.value) })
              }
              className="studio-slider w-full"
            />
            <div className="flex justify-between font-mono text-[10px] text-[#6d7688]">
              <span>-300 ms</span>
              <span>0 ms</span>
              <span>+300 ms</span>
            </div>

            {/* Interactive Click Test */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1f2533] pt-3">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[#f4f2ed]">
                  Korte klik-test (4 tikken)
                </div>
                <p className="text-[11px] text-[#848d9f]">
                  Klap of tik strak mee met de 4 tikken (of houd je koptelefoon dicht bij de microfoon).
                </p>
              </div>

              <div className="flex items-center gap-3">
                {/* 4 visual beat dots */}
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4].map((beat) => (
                    <span
                      key={beat}
                      className={`h-2.5 w-2.5 rounded-full transition-all ${
                        clickTestRunning && activeBeat === beat
                          ? 'scale-125 bg-[#e6b86a]'
                          : clickTestRunning && activeBeat > beat
                            ? 'bg-[#34d399]'
                            : 'bg-[#2a3140]'
                      }`}
                    />
                  ))}
                </div>

                <button
                  id="run-click-test-btn"
                  type="button"
                  disabled={clickTestRunning || !micActive}
                  onClick={handleStartClickTest}
                  className="rounded-xl border border-[#e6b86a]/50 bg-[#e6b86a]/15 px-3 py-1.5 text-xs font-semibold text-[#f4f2ed] transition hover:bg-[#e6b86a]/25 disabled:opacity-40 cursor-pointer"
                >
                  {clickTestRunning ? 'Luisteren…' : 'Start klik-test'}
                </button>
              </div>
            </div>

            {clickResult && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#273042] bg-[#161b26] px-3 py-2 text-xs">
                <span className="text-[#cfd5e0]">{clickResult.message}</span>
                {clickResult.measuredMs !== null && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCalibration({ latencyMs: clickResult.measuredMs! })
                    }
                    className="rounded-lg bg-[#34d399] px-2.5 py-1 text-xs font-bold text-[#0e1014] hover:bg-[#4ade80] cursor-pointer"
                  >
                    Toepassen ({clickResult.measuredMs > 0 ? '+' : ''}
                    {clickResult.measuredMs} ms)
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
