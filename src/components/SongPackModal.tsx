import React, { useState } from 'react';
import {
  Download,
  FileAudio,
  FileJson,
  FileMusic,
  FileText,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatFileSize, midiToNoteName } from '../audio/musicTheory';
import { triggerJsonDownload } from '../parsers/jsonSongSchema';
import type {
  AudioTrackRole,
  MidiTrackSummary,
  SongData,
  StoredSongPack,
} from '../types/singcoach';

interface SongPackModalProps {
  open: boolean;
  onClose: () => void;
  sourceMode: 'demo' | 'custom';
  onSwitchSourceMode: (mode: 'demo' | 'custom') => void;
  activeSong: SongData;
  storedPack: StoredSongPack | null;
  midiTracks: MidiTrackSummary[];
  onUploadAudio: (role: AudioTrackRole, file: File) => Promise<void>;
  onDeleteAudio: (role: AudioTrackRole) => Promise<void>;
  onUpdateAudioOffset: (role: AudioTrackRole, offsetMs: number) => void;
  onUploadMidi: (file: File) => Promise<void>;
  onDeleteMidi: () => Promise<void>;
  onSelectMidiTrack: (trackIndex: number) => void;
  onUpdateMidiOffset: (offsetMs: number) => void;
  onImportJsonText: (rawText: string) => Promise<void>;
  onDeleteJsonSong: () => Promise<void>;
  onUploadLrc: (file: File) => Promise<void>;
  onDeleteLrc: () => Promise<void>;
  onUpdateLrcOffset: (offsetMs: number) => void;
  onClearAllFiles: () => Promise<void>;
}

const AUDIO_SLOTS: Array<{
  role: AudioTrackRole;
  title: string;
  subtitle: string;
  optional: boolean;
}> = [
  {
    role: 'instrumental',
    title: 'Instrumentale track / backing track',
    subtitle: 'MP3, WAV of M4A — wordt standaard afgespeeld tijdens het oefenen',
    optional: false,
  },
  {
    role: 'original',
    title: 'Originele track mét zang',
    subtitle: 'Schakel direct tussen Origineel ↔ Instrumentaal om timing & uitspraak af te luisteren',
    optional: true,
  },
  {
    role: 'vocal',
    title: 'Los zangspoor (isolated vocal)',
    subtitle: 'Met aparte volume-slider als subtiele houvast tijdens het inoefenen',
    optional: true,
  },
];

export const SongPackModal: React.FC<SongPackModalProps> = ({
  open,
  onClose,
  sourceMode,
  onSwitchSourceMode,
  activeSong,
  storedPack,
  midiTracks,
  onUploadAudio,
  onDeleteAudio,
  onUpdateAudioOffset,
  onUploadMidi,
  onDeleteMidi,
  onSelectMidiTrack,
  onUpdateMidiOffset,
  onImportJsonText,
  onDeleteJsonSong,
  onUploadLrc,
  onDeleteLrc,
  onUpdateLrcOffset,
  onClearAllFiles,
}) => {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [jsonDrawerOpen, setJsonDrawerOpen] = useState(false);
  const [jsonPasteValue, setJsonPasteValue] = useState('');

  if (!open) return null;

  const runAction = async (fn: () => Promise<void>, successText: string) => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await fn();
      setStatusMessage(successText);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Er ging iets mis bij het verwerken van dit bestand.',
      );
    }
  };

  const hasAnyCustomFile = Boolean(
    storedPack?.instrumental ||
      storedPack?.original ||
      storedPack?.vocal ||
      storedPack?.midiFile ||
      storedPack?.jsonSong ||
      storedPack?.lrcFile,
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="songpack-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#2a3140] bg-[#151820] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#232938] px-5 py-4">
          <div>
            <h2 id="songpack-modal-title" className="text-base font-bold text-[#f4f2ed]">
              Demo-modus & Eigen nummerpakket
            </h2>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#8d96a8]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#34d399]" />
              Alle bestanden blijven 100% privé en lokaal opgeslagen in je browser (IndexedDB).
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
          {/* Source Mode Switcher */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              id="switch-demo-mode-btn"
              type="button"
              onClick={() => onSwitchSourceMode('demo')}
              className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition cursor-pointer ${
                sourceMode === 'demo'
                  ? 'border-[#e6b86a] bg-[#e6b86a]/12'
                  : 'border-[#252c3b] bg-[#101319] hover:border-[#3c465c]'
              }`}
            >
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#e6b86a]" />
              <div>
                <div className="text-xs font-bold text-[#f4f2ed]">
                  Demo-oefennummer
                </div>
                <p className="mt-0.5 text-[11px] text-[#8d96a8]">
                  Avondlicht — rechtenvrije ballad met gidspiano, akkoorden en tekst.
                </p>
              </div>
            </button>

            <button
              id="switch-custom-mode-btn"
              type="button"
              onClick={() => onSwitchSourceMode('custom')}
              className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition cursor-pointer ${
                sourceMode === 'custom'
                  ? 'border-[#34d399] bg-[#34d399]/12'
                  : 'border-[#252c3b] bg-[#101319] hover:border-[#3c465c]'
              }`}
            >
              <FileMusic className="mt-0.5 h-4 w-4 shrink-0 text-[#34d399]" />
              <div>
                <div className="text-xs font-bold text-[#f4f2ed]">
                  Eigen nummerpakket
                </div>
                <p className="mt-0.5 text-[11px] text-[#8d96a8]">
                  Laad je eigen MP3/WAV, MIDI (.mid), JSON-noten en .lrc-songtekst.
                </p>
              </div>
            </button>
          </div>

          {statusMessage && (
            <div className="rounded-xl border border-[#34d399]/40 bg-[#34d399]/12 px-3.5 py-2 text-xs font-medium text-[#a7f3d0]">
              {statusMessage}
            </div>
          )}

          {errorMessage && (
            <div className="rounded-xl border border-[#f43f5e]/40 bg-[#f43f5e]/12 px-3.5 py-2 text-xs font-medium text-[#fda4af]">
              {errorMessage}
            </div>
          )}

          {/* Section 1: Target Melody (MIDI or JSON) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#cfd5e0]">
                1. Zangmelodie / Doelnoten (MIDI of JSON)
              </h3>
              <button
                type="button"
                onClick={() => triggerJsonDownload(activeSong)}
                className="flex items-center gap-1.5 rounded-lg border border-[#2a3140] bg-[#1b202c] px-2.5 py-1 text-[11px] font-semibold text-[#e6b86a] transition hover:border-[#e6b86a]/60 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Exporteer huidige melodie als JSON
              </button>
            </div>

            {/* MIDI Upload Card */}
            <div className="rounded-xl border border-[#242b3a] bg-[#101319] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileMusic className="h-4 w-4 text-[#e6b86a] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#f4f2ed]">
                      MIDI-bestand (.mid)
                    </div>
                    <div className="truncate text-[11px] text-[#848d9f]">
                      {storedPack?.midiFile
                        ? `${storedPack.midiFile.fileName} (${formatFileSize(storedPack.midiFile.size)})`
                        : 'Nog geen MIDI geladen — kies een .mid met het zangspoor'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 rounded-lg border border-[#e6b86a]/45 bg-[#e6b86a]/15 px-3 py-1.5 text-xs font-semibold text-[#f4f2ed] hover:bg-[#e6b86a]/25 cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{storedPack?.midiFile ? 'Vervangen' : 'MIDI laden'}</span>
                    <input
                      type="file"
                      accept=".mid,.midi,audio/midi,audio/x-midi"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) {
                          runAction(
                            () => onUploadMidi(file),
                            `MIDI "${file.name}" ingeladen en opgeslagen in IndexedDB.`,
                          );
                        }
                      }}
                    />
                  </label>
                  {storedPack?.midiFile && (
                    <button
                      type="button"
                      onClick={() => runAction(onDeleteMidi, 'MIDI-bestand verwijderd.')}
                      title="MIDI verwijderen"
                      className="rounded-lg border border-[#2c3345] p-1.5 text-[#8d96a8] hover:border-[#f43f5e]/50 hover:text-[#f43f5e] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* MIDI Track Selector & Offset */}
              {storedPack?.midiFile && midiTracks.length > 0 && (
                <div className="grid gap-3 border-t border-[#1e2431] pt-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="midi-track-select"
                      className="block text-[11px] font-semibold text-[#9aa3b2] mb-1"
                    >
                      Kies zangspoor uit MIDI ({midiTracks.length} sporen)
                    </label>
                    <select
                      id="midi-track-select"
                      value={storedPack.midiFile.selectedTrackIndex}
                      onChange={(e) => onSelectMidiTrack(Number(e.target.value))}
                      className="w-full rounded-lg border border-[#2a3140] bg-[#181d27] px-2.5 py-1.5 text-xs text-[#f4f2ed]"
                    >
                      {midiTracks.map((t) => (
                        <option key={t.index} value={t.index}>
                          #{t.index + 1} {t.name} — {t.noteCount} noten ({midiToNoteName(t.minMidi)}–
                          {midiToNoteName(t.maxMidi)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="font-semibold text-[#9aa3b2]">MIDI sync-offset</span>
                      <span className="font-mono font-bold text-[#e6b86a]">
                        {storedPack.midiFile.offsetMs > 0 ? '+' : ''}
                        {storedPack.midiFile.offsetMs} ms
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-5000}
                      max={5000}
                      step={10}
                      value={storedPack.midiFile.offsetMs}
                      onChange={(e) => onUpdateMidiOffset(Number(e.target.value))}
                      className="studio-slider w-full"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* JSON Import Fallback Card */}
            <div className="rounded-xl border border-[#242b3a] bg-[#101319] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileJson className="h-4 w-4 text-[#94a3b8] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#f4f2ed]">
                      JSON-melodie importeren (alternatief voor MIDI)
                    </div>
                    <div className="truncate text-[11px] text-[#848d9f]">
                      {storedPack?.jsonSong
                        ? `Geladen: "${storedPack.jsonSong.title}" (${storedPack.jsonSong.notes.length} noten)`
                        : 'Schema: { title, bpm, offsetMs, sections, notes }'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 rounded-lg border border-[#2d3547] bg-[#191e2a] px-2.5 py-1.5 text-xs font-semibold text-[#d5dae3] hover:border-[#4b5670] cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    <span>JSON bestand</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) {
                          runAction(async () => {
                            const text = await file.text();
                            await onImportJsonText(text);
                          }, `JSON "${file.name}" geïmporteerd.`);
                        }
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setJsonDrawerOpen((v) => !v)}
                    className="rounded-lg border border-[#2d3547] bg-[#191e2a] px-2.5 py-1.5 text-xs font-semibold text-[#d5dae3] hover:border-[#4b5670] cursor-pointer"
                  >
                    {jsonDrawerOpen ? 'Verberg plakveld' : 'Plak JSON'}
                  </button>
                  {storedPack?.jsonSong && (
                    <button
                      type="button"
                      onClick={() =>
                        runAction(onDeleteJsonSong, 'Geïmporteerde JSON-melodie verwijderd.')
                      }
                      title="JSON verwijderen"
                      className="rounded-lg border border-[#2c3345] p-1.5 text-[#8d96a8] hover:border-[#f43f5e]/50 hover:text-[#f43f5e] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {jsonDrawerOpen && (
                <div className="space-y-2 border-t border-[#1e2431] pt-2.5">
                  <textarea
                    rows={4}
                    value={jsonPasteValue}
                    onChange={(e) => setJsonPasteValue(e.target.value)}
                    placeholder='{"title":"Mijn Ballad","bpm":76,"offsetMs":0,"sections":[{"name":"Couplet 1","start":0}],"notes":[{"start":1.0,"duration":1.2,"midi":60,"lyric":"Hallo"}]}'
                    className="w-full rounded-lg border border-[#2a3140] bg-[#151923] p-2.5 font-mono text-[11px] text-[#e2e5ec] focus:border-[#e6b86a] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      runAction(async () => {
                        await onImportJsonText(jsonPasteValue);
                        setJsonDrawerOpen(false);
                        setJsonPasteValue('');
                      }, 'JSON-melodie geïmporteerd en opgeslagen.')
                    }
                    className="rounded-lg bg-[#e6b86a] px-3 py-1.5 text-xs font-bold text-[#0e1014] hover:bg-[#f0c77e] cursor-pointer"
                  >
                    JSON importeren
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Section 2: Audio Tracks + Per-Track Sync Offsets */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#cfd5e0]">
              2. Audiotracks & Sync-offset (optioneel — zonder MP3 speelt de gidspiano zelfstandig)
            </h3>

            {AUDIO_SLOTS.map((slot) => {
              const stored = storedPack?.[slot.role];
              return (
                <div
                  key={slot.role}
                  className="rounded-xl border border-[#242b3a] bg-[#101319] p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileAudio
                        className={`h-4 w-4 shrink-0 ${
                          stored ? 'text-[#34d399]' : 'text-[#6e778a]'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-[#f4f2ed]">{slot.title}</span>
                          {slot.optional && (
                            <span className="rounded bg-[#1e2431] px-1.5 py-0.5 text-[10px] text-[#8d96a8]">
                              Optioneel
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[11px] text-[#848d9f]">
                          {stored
                            ? `${stored.fileName} (${formatFileSize(stored.size)})`
                            : slot.subtitle}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1.5 rounded-lg border border-[#2d3547] bg-[#191e2a] px-3 py-1.5 text-xs font-semibold text-[#f4f2ed] hover:border-[#e6b86a]/60 cursor-pointer">
                        <Upload className="h-3.5 w-3.5" />
                        <span>{stored ? 'Vervangen' : 'Kies audio'}</span>
                        <input
                          type="file"
                          accept=".mp3,.wav,.m4a,audio/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (file) {
                              runAction(
                                () => onUploadAudio(slot.role, file),
                                `"${file.name}" opgeslagen als ${slot.title.toLowerCase()}.`,
                              );
                            }
                          }}
                        />
                      </label>

                      {stored && (
                        <button
                          type="button"
                          onClick={() =>
                            runAction(
                              () => onDeleteAudio(slot.role),
                              `${slot.title} verwijderd.`,
                            )
                          }
                          title="Bestand verwijderen"
                          className="rounded-lg border border-[#2c3345] p-1.5 text-[#8d96a8] hover:border-[#f43f5e]/50 hover:text-[#f43f5e] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Per-track audio/MIDI sync offset slider (-5000ms to +5000ms) */}
                  {stored && (
                    <div className="border-t border-[#1e2431] pt-2.5">
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="text-[#9aa3b2]">
                          Audio/MIDI sync-offset (verschuif bij afwijkende beginstilte)
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateAudioOffset(
                                slot.role,
                                Math.max(-5000, stored.offsetMs - 25),
                              )
                            }
                            className="rounded border border-[#2b3242] bg-[#181d27] px-1.5 py-0.5 font-mono text-[10px] text-[#cfd5e0] cursor-pointer"
                          >
                            -25
                          </button>
                          <span className="min-w-[66px] text-center font-mono font-bold text-[#e6b86a]">
                            {stored.offsetMs > 0 ? '+' : ''}
                            {stored.offsetMs} ms
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateAudioOffset(
                                slot.role,
                                Math.min(5000, stored.offsetMs + 25),
                              )
                            }
                            className="rounded border border-[#2b3242] bg-[#181d27] px-1.5 py-0.5 font-mono text-[10px] text-[#cfd5e0] cursor-pointer"
                          >
                            +25
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={-5000}
                        max={5000}
                        step={10}
                        value={stored.offsetMs}
                        onChange={(e) =>
                          onUpdateAudioOffset(slot.role, Number(e.target.value))
                        }
                        className="studio-slider w-full"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Section 3: LRC Lyrics */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#cfd5e0]">
              3. Gesynchroniseerde songtekst (.lrc — optioneel)
            </h3>
            <div className="rounded-xl border border-[#242b3a] bg-[#101319] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText
                    className={`h-4 w-4 shrink-0 ${
                      storedPack?.lrcFile ? 'text-[#34d399]' : 'text-[#6e778a]'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#f4f2ed]">
                      LRC-songtekstbestand
                    </div>
                    <div className="truncate text-[11px] text-[#848d9f]">
                      {storedPack?.lrcFile
                        ? `${storedPack.lrcFile.fileName}`
                        : 'Tijdstempels zoals [00:18.50] worden automatisch onder de pitch lane getoond'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 rounded-lg border border-[#2d3547] bg-[#191e2a] px-3 py-1.5 text-xs font-semibold text-[#f4f2ed] hover:border-[#e6b86a]/60 cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{storedPack?.lrcFile ? 'Vervangen' : '.lrc laden'}</span>
                    <input
                      type="file"
                      accept=".lrc,.txt,text/plain"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) {
                          runAction(
                            () => onUploadLrc(file),
                            `Songtekst "${file.name}" gekoppeld.`,
                          );
                        }
                      }}
                    />
                  </label>
                  {storedPack?.lrcFile && (
                    <button
                      type="button"
                      onClick={() => runAction(onDeleteLrc, 'LRC-bestand verwijderd.')}
                      title="LRC verwijderen"
                      className="rounded-lg border border-[#2c3345] p-1.5 text-[#8d96a8] hover:border-[#f43f5e]/50 hover:text-[#f43f5e] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {storedPack?.lrcFile && (
                <div className="border-t border-[#1e2431] pt-2.5">
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-[#9aa3b2]">LRC timing-offset</span>
                    <span className="font-mono font-bold text-[#e6b86a]">
                      {storedPack.lrcFile.offsetMs > 0 ? '+' : ''}
                      {storedPack.lrcFile.offsetMs} ms
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-5000}
                    max={5000}
                    step={50}
                    value={storedPack.lrcFile.offsetMs}
                    onChange={(e) => onUpdateLrcOffset(Number(e.target.value))}
                    className="studio-slider w-full"
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#232938] bg-[#12151d] px-5 py-3">
          {hasAnyCustomFile ? (
            <button
              type="button"
              onClick={() =>
                runAction(
                  onClearAllFiles,
                  'Alle lokaal opgeslagen bestanden zijn gewist uit IndexedDB.',
                )
              }
              className="flex items-center gap-1.5 rounded-lg border border-[#f43f5e]/35 bg-[#f43f5e]/10 px-3 py-1.5 text-xs font-semibold text-[#fda4af] hover:bg-[#f43f5e]/20 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Alle opgeslagen bestanden wissen
            </button>
          ) : (
            <span className="text-[11px] text-[#737c8f]">
              Tip: zet je eigen MP3/MIDI in je lokale map (nooit in Git) en laad ze hier in.
            </span>
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#e6b86a] px-4 py-1.5 text-xs font-bold text-[#0e1014] hover:bg-[#f0c77e] cursor-pointer"
          >
            Klaar
          </button>
        </div>
      </div>
    </div>
  );
};
