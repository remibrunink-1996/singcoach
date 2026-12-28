import React, { useState } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  Download,
  FileAudio,
  FileJson,
  FileMusic,
  FileText,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { formatFileSize, formatTime, midiToNoteName } from '../audio/musicTheory';
import type { ExtractionProgress } from '../audio/vocalToNotes';
import {
  buildShesTheOneLrcFromPlainLyrics,
  SHES_THE_ONE_SECTIONS,
  SHES_THE_ONE_TEMPLATE_GROUPS,
  SHES_THE_ONE_TIMESTAMPS,
  triggerLrcDownload,
} from '../data/shesTheOneTemplate';
import { triggerJsonDownload } from '../parsers/jsonSongSchema';
import type {
  AudioTrackRole,
  MidiTrackSummary,
  SongData,
  SongSection,
  StoredSongPack,
} from '../types/singcoach';

interface SongPackModalProps {
  open: boolean;
  onClose: () => void;
  sourceMode: 'demo' | 'custom';
  onSwitchSourceMode: (mode: 'demo' | 'custom') => void;
  activeSong: SongData;
  currentTime: number;
  storedPack: StoredSongPack | null;
  midiTracks: MidiTrackSummary[];
  onUploadAudio: (role: AudioTrackRole, file: File) => Promise<void>;
  onDeleteAudio: (role: AudioTrackRole) => Promise<void>;
  onUpdateAudioOffset: (role: AudioTrackRole, offsetMs: number) => void;
  onExtractMelodyFromAudio: (
    role: AudioTrackRole,
    onProgress: (p: ExtractionProgress) => void,
  ) => Promise<number>;
  onUploadMidi: (file: File) => Promise<void>;
  onDeleteMidi: () => Promise<void>;
  onSelectMidiTrack: (trackIndex: number) => void;
  onUpdateMidiOffset: (offsetMs: number) => void;
  onImportJsonText: (rawText: string) => Promise<void>;
  onDeleteJsonSong: () => Promise<void>;
  onUploadLrc: (file: File) => Promise<void>;
  onPasteLrcText: (content: string) => Promise<void>;
  onDeleteLrc: () => Promise<void>;
  onUpdateLrcOffset: (offsetMs: number) => void;
  onUpdateCustomMetadata: (patch: {
    title?: string;
    customBpm?: number;
    customSections?: SongSection[];
  }) => void;
  onAddCustomSection: (name: string, startSec: number) => void;
  onDeleteCustomSection: (index: number) => void;
  onResetCustomSections: () => void;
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
    subtitle: 'Zacht bijmixen als houvast én direct doelnoten uit extraheren (geen MIDI nodig!)',
    optional: true,
  },
];

const QUICK_SECTION_NAMES = [
  'Intro',
  'Couplet 1',
  'Pre-refrein',
  'Refrein',
  'Couplet 2',
  'Brug',
  'Slot',
];

export const SongPackModal: React.FC<SongPackModalProps> = ({
  open,
  onClose,
  sourceMode,
  onSwitchSourceMode,
  activeSong,
  currentTime,
  storedPack,
  midiTracks,
  onUploadAudio,
  onDeleteAudio,
  onUpdateAudioOffset,
  onExtractMelodyFromAudio,
  onUploadMidi,
  onDeleteMidi,
  onSelectMidiTrack,
  onUpdateMidiOffset,
  onImportJsonText,
  onDeleteJsonSong,
  onUploadLrc,
  onPasteLrcText,
  onDeleteLrc,
  onUpdateLrcOffset,
  onUpdateCustomMetadata,
  onAddCustomSection,
  onDeleteCustomSection,
  onResetCustomSections,
  onClearAllFiles,
}) => {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [jsonDrawerOpen, setJsonDrawerOpen] = useState(false);
  const [jsonPasteValue, setJsonPasteValue] = useState('');
  const [lrcPasteOpen, setLrcPasteOpen] = useState(false);
  const [lrcPasteValue, setLrcPasteValue] = useState('');
  const [plainLyricsOpen, setPlainLyricsOpen] = useState(false);
  const [plainLyricsValue, setPlainLyricsValue] = useState('');
  const [newSectionName, setNewSectionName] = useState('');
  const [extracting, setExtracting] = useState<ExtractionProgress | null>(null);

  if (!open) return null;

  const plainLineCount = plainLyricsValue
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0).length;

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

  const handleRunExtraction = async (role: AudioTrackRole) => {
    setErrorMessage(null);
    setStatusMessage(null);
    setExtracting({ percent: 2, stage: 'Analyse starten…' });
    try {
      const noteCount = await onExtractMelodyFromAudio(role, (p) => setExtracting(p));
      setStatusMessage(
        `Klaar! ${noteCount} zangnoten automatisch gegenereerd uit je eigen audio en opgeslagen in IndexedDB.`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Kon geen zangmelodie uit deze audio halen.',
      );
    } finally {
      setExtracting(null);
    }
  };

  const handleInitBalladTemplate = () => {
    onSwitchSourceMode('custom');
    onUpdateCustomMetadata({
      title: "She's the One — Robbie Williams",
      customBpm: 69,
      customSections: SHES_THE_ONE_SECTIONS,
    });
    if (!storedPack?.lrcFile) {
      setPlainLyricsOpen(true);
      setLrcPasteOpen(false);
    }
    setStatusMessage(
      'Sjabloon klaargezet (69 BPM + alle 8 secties van Intro t/m Outro). Laad je eigen audio en koppel onderaan je losse songtekst (44 regels) aan de tijdstempels.',
    );
  };

  const hasAnyCustomFile = Boolean(
    storedPack?.instrumental ||
      storedPack?.original ||
      storedPack?.vocal ||
      storedPack?.midiFile ||
      storedPack?.jsonSong ||
      storedPack?.lrcFile ||
      storedPack?.title ||
      storedPack?.customSections,
  );

  const hasAudio = Boolean(storedPack?.instrumental || storedPack?.original || storedPack?.vocal);
  const hasNotes = Boolean(storedPack?.midiFile || storedPack?.jsonSong);
  const hasLyrics = Boolean(storedPack?.lrcFile);
  const extractableRole: AudioTrackRole | null = storedPack?.vocal
    ? 'vocal'
    : storedPack?.original
      ? 'original'
      : null;

  const displayedSections: SongSection[] =
    sourceMode === 'custom' ? activeSong.sections : storedPack?.customSections ?? [];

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
                <div className="text-xs font-bold text-[#f4f2ed]">Demo-oefennummer</div>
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
                <div className="text-xs font-bold text-[#f4f2ed]">Eigen nummerpakket</div>
                <p className="mt-0.5 text-[11px] text-[#8d96a8]">
                  Laad je eigen MP3/WAV, extraheer doelnoten direct uit zang of upload MIDI/LRC.
                </p>
              </div>
            </button>
          </div>

          {/* Quick setup card for custom ballad (e.g. She's the One) */}
          <div className="rounded-xl border border-[#283144] bg-[#11151e] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-[#f4f2ed]">
                  Eigen nummer instellen (bijv. She’s the One)
                </div>
                <p className="text-[11px] text-[#848d9f]">
                  Zet titel & BPM klaar en vul aan met je eigen lokale audio. Zonder MIDI haalt SingCoach zelf de zangnoten uit je losse zangspoor.
                </p>
              </div>
              <button
                id="setup-shes-the-one-btn"
                type="button"
                onClick={handleInitBalladTemplate}
                className="rounded-lg border border-[#e6b86a]/45 bg-[#e6b86a]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#e6b86a] hover:bg-[#e6b86a]/25 cursor-pointer"
              >
                Sjabloon: She’s the One (69 BPM)
              </button>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="custom-song-title-input"
                  className="block text-[10px] font-semibold uppercase tracking-wider text-[#7e8799] mb-1"
                >
                  Nummertitel
                </label>
                <input
                  id="custom-song-title-input"
                  type="text"
                  value={storedPack?.title ?? ''}
                  placeholder="bijv. She's the One — Robbie Williams"
                  onChange={(e) => onUpdateCustomMetadata({ title: e.target.value })}
                  className="w-full rounded-lg border border-[#283040] bg-[#161b26] px-2.5 py-1.5 text-xs text-[#f4f2ed] placeholder:text-[#5d6577] focus:border-[#e6b86a] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="custom-song-bpm-input"
                  className="block text-[10px] font-semibold uppercase tracking-wider text-[#7e8799] mb-1"
                >
                  Tempo (BPM)
                </label>
                <input
                  id="custom-song-bpm-input"
                  type="number"
                  min={40}
                  max={220}
                  value={storedPack?.customBpm ?? ''}
                  placeholder="bijv. 69"
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    onUpdateCustomMetadata({
                      customBpm: Number.isFinite(val) && val >= 40 && val <= 220 ? val : undefined,
                    });
                  }}
                  className="w-full rounded-lg border border-[#283040] bg-[#161b26] px-2.5 py-1.5 font-mono text-xs text-[#f4f2ed] placeholder:text-[#5d6577] focus:border-[#e6b86a] focus:outline-none"
                />
              </div>
            </div>

            {/* Progress checklist pills */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                  hasAudio ? 'bg-[#34d399]/15 text-[#34d399]' : 'bg-[#1b202c] text-[#7e8799]'
                }`}
              >
                <CheckCircle2 className="h-3 w-3" />
                1. Audio {hasAudio ? 'geladen' : 'nog laden'}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                  hasNotes ? 'bg-[#34d399]/15 text-[#34d399]' : 'bg-[#1b202c] text-[#7e8799]'
                }`}
              >
                <CheckCircle2 className="h-3 w-3" />
                2. Doelnoten {hasNotes ? 'klaar' : '(MIDI of uit zangspoor)'}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                  hasLyrics ? 'bg-[#34d399]/15 text-[#34d399]' : 'bg-[#1b202c] text-[#7e8799]'
                }`}
              >
                <CheckCircle2 className="h-3 w-3" />
                3. Songtekst {hasLyrics ? 'gekoppeld' : '(optioneel)'}
              </span>
            </div>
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

          {/* Section 1: Audio Tracks + Per-Track Sync Offsets */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#cfd5e0]">
              1. Audiotracks & Sync-offset (zonder MP3 speelt de gidspiano zelfstandig)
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

          {/* Section 2: Target Melody (Auto-Extract from Vocal, MIDI, or JSON) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#cfd5e0]">
                2. Zangmelodie / Doelnoten (Audio-extractie, MIDI of JSON)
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

            {/* Client-side Vocal-to-Notes Extraction Card */}
            <div className="rounded-xl border border-[#34d399]/30 bg-[#101817] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Wand2 className="mt-0.5 h-4 w-4 text-[#34d399] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#f4f2ed]">
                      Geen MIDI? Extraheer doelnoten direct uit je eigen zangspoor
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#98a8a3]">
                      SingCoach analyseert je geladen{' '}
                      <strong className="text-[#d1fae5]">losse zangspoor</strong> (of originele track) 100% lokaal met YIN en maakt automatisch alle doelnoten aan.
                    </p>
                  </div>
                </div>

                <button
                  id="extract-melody-btn"
                  type="button"
                  disabled={!extractableRole || Boolean(extracting)}
                  onClick={() => extractableRole && handleRunExtraction(extractableRole)}
                  className="flex items-center gap-1.5 rounded-xl bg-[#34d399] px-3.5 py-2 text-xs font-bold text-[#0e1014] transition hover:bg-[#4ade80] disabled:opacity-40 cursor-pointer shrink-0"
                >
                  {extracting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {extracting
                      ? `${extracting.percent}%`
                      : storedPack?.vocal
                        ? 'Extraheer uit zangspoor'
                        : storedPack?.original
                          ? 'Extraheer uit origineel'
                          : 'Laad eerst zangspoor'}
                  </span>
                </button>
              </div>

              {extracting && (
                <div className="space-y-1">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1a2623]">
                    <div
                      className="h-full bg-[#34d399] transition-all duration-150"
                      style={{ width: `${extracting.percent}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-[#a7f3d0]">{extracting.stage}</div>
                </div>
              )}
            </div>

            {/* MIDI Upload Card */}
            <div className="rounded-xl border border-[#242b3a] bg-[#101319] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileMusic className="h-4 w-4 text-[#e6b86a] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#f4f2ed]">MIDI-bestand (.mid)</div>
                    <div className="truncate text-[11px] text-[#848d9f]">
                      {storedPack?.midiFile
                        ? `${storedPack.midiFile.fileName} (${formatFileSize(storedPack.midiFile.size)})`
                        : 'Optioneel: upload een .mid-bestand met een los zangspoor'}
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
                      JSON-melodie / geëxtraheerde noten
                    </div>
                    <div className="truncate text-[11px] text-[#848d9f]">
                      {storedPack?.jsonSong
                        ? `${storedPack.melodySourceLabel || 'Geladen'}: "${storedPack.jsonSong.title}" (${storedPack.jsonSong.notes.length} noten)`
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
                        runAction(onDeleteJsonSong, 'Opgeslagen JSON/geëxtraheerde melodie verwijderd.')
                      }
                      title="Melodie verwijderen"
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
                    placeholder='{"title":"Mijn Ballad","bpm":69,"offsetMs":0,"sections":[{"name":"Couplet 1","start":0}],"notes":[{"start":1.0,"duration":1.2,"midi":60,"lyric":"Hallo"}]}'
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

          {/* Section 3: Custom Sections Editor (for targeted loops!) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#cfd5e0]">
                3. Oefensecties markeren (voor gerichte loops per couplet / refrein)
              </h3>
              {storedPack?.customSections && (
                <button
                  type="button"
                  onClick={onResetCustomSections}
                  className="text-[11px] text-[#8d96a8] underline underline-offset-2 hover:text-[#f4f2ed] cursor-pointer"
                >
                  Reset naar automatisch
                </button>
              )}
            </div>

            <div className="rounded-xl border border-[#242b3a] bg-[#101319] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[#8d96a8] mr-1">
                  Markeer op huidige tijd ({formatTime(currentTime)}):
                </span>
                {QUICK_SECTION_NAMES.map((label) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      onAddCustomSection(label, Number(currentTime.toFixed(2)));
                      setStatusMessage(`Sectie "${label}" toegevoegd op ${formatTime(currentTime)}.`);
                    }}
                    className="rounded-md border border-[#2a3140] bg-[#181d27] px-2 py-1 text-[11px] font-medium text-[#cfd5e0] hover:border-[#e6b86a]/60 hover:text-[#e6b86a] cursor-pointer"
                  >
                    + {label}
                  </button>
                ))}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newSectionName}
                  onChange={(e) => setNewSectionName(e.target.value)}
                  placeholder="Of eigen sectienaam (bijv. Hoge uithaal)…"
                  className="flex-1 rounded-lg border border-[#283040] bg-[#161b26] px-2.5 py-1.5 text-xs text-[#f4f2ed] placeholder:text-[#5d6577] focus:border-[#e6b86a] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!newSectionName.trim()}
                  onClick={() => {
                    const name = newSectionName.trim();
                    if (!name) return;
                    onAddCustomSection(name, Number(currentTime.toFixed(2)));
                    setNewSectionName('');
                    setStatusMessage(`Sectie "${name}" toegevoegd op ${formatTime(currentTime)}.`);
                  }}
                  className="flex items-center gap-1.5 rounded-lg border border-[#e6b86a]/45 bg-[#e6b86a]/15 px-3 py-1.5 text-xs font-semibold text-[#f4f2ed] hover:bg-[#e6b86a]/25 disabled:opacity-40 cursor-pointer"
                >
                  <BookmarkPlus className="h-3.5 w-3.5 text-[#e6b86a]" />
                  Toevoegen
                </button>
              </div>

              {displayedSections.length > 0 && (
                <div className="flex flex-wrap gap-1.5 border-t border-[#1e2431] pt-2.5">
                  {displayedSections.map((sec, idx) => (
                    <span
                      key={`${sec.name}-${sec.start}-${idx}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#262d3d] bg-[#171c26] px-2.5 py-1 text-xs text-[#e2e5ec]"
                    >
                      <span className="font-semibold">{sec.name}</span>
                      <span className="font-mono text-[10px] text-[#e6b86a]">
                        {formatTime(sec.start)}
                      </span>
                      {sourceMode === 'custom' && (
                        <button
                          type="button"
                          onClick={() => onDeleteCustomSection(idx)}
                          title="Sectie verwijderen"
                          className="text-[#7e8799] hover:text-[#f43f5e] cursor-pointer"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Section 4: LRC Lyrics */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#cfd5e0]">
              4. Gesynchroniseerde songtekst (.lrc — upload of plak)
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
                    <div className="text-xs font-bold text-[#f4f2ed]">LRC-songtekst</div>
                    <div className="truncate text-[11px] text-[#848d9f]">
                      {storedPack?.lrcFile
                        ? `${storedPack.lrcFile.fileName}`
                        : 'Tijdstempels zoals [00:18.50] worden automatisch onder de pitch lane getoond'}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    id="open-plain-lyrics-pairing-btn"
                    type="button"
                    onClick={() => {
                      setPlainLyricsOpen((v) => !v);
                      setLrcPasteOpen(false);
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      plainLyricsOpen
                        ? 'border-[#34d399] bg-[#34d399]/18 text-[#34d399]'
                        : 'border-[#34d399]/45 bg-[#34d399]/12 text-[#a7f3d0] hover:bg-[#34d399]/20'
                    }`}
                  >
                    Koppel tekst ({SHES_THE_ONE_TIMESTAMPS.length} tijdstempels)
                  </button>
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
                  <button
                    type="button"
                    onClick={() => {
                      setLrcPasteOpen((v) => !v);
                      setPlainLyricsOpen(false);
                    }}
                    className="rounded-lg border border-[#2d3547] bg-[#191e2a] px-2.5 py-1.5 text-xs font-semibold text-[#d5dae3] hover:border-[#4b5670] cursor-pointer"
                  >
                    {lrcPasteOpen ? 'Verberg' : 'Plak LRC'}
                  </button>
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

              {plainLyricsOpen && (
                <div className="space-y-2.5 border-t border-[#1e2431] pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-[#f4f2ed]">
                        She’s the One — Automatisch koppelen aan {SHES_THE_ONE_TIMESTAMPS.length}{' '}
                        tijdstempels
                      </div>
                      <p className="text-[11px] text-[#848d9f]">
                        Plak je eigen losse songtekst (1 regel per regel, lege regels worden overgeslagen) of laad jouw <code className="text-[#cfd5e0]">lyrics.txt</code>.
                      </p>
                    </div>
                    <label className="flex items-center gap-1.5 rounded-lg border border-[#2d3547] bg-[#191e2a] px-2.5 py-1.5 text-[11px] font-semibold text-[#f4f2ed] hover:border-[#34d399]/60 cursor-pointer">
                      <Upload className="h-3 w-3 text-[#34d399]" />
                      <span>Laad lyrics.txt</span>
                      <input
                        type="file"
                        accept=".txt,text/plain"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) {
                            const text = await file.text();
                            setPlainLyricsValue(text);
                          }
                        }}
                      />
                    </label>
                  </div>

                  {/* Section structure reference chips */}
                  <div className="flex flex-wrap gap-1 text-[10px] text-[#9aa3b2]">
                    {SHES_THE_ONE_TEMPLATE_GROUPS.map((g) => (
                      <span
                        key={g.sectionName}
                        className="rounded border border-[#232a38] bg-[#141923] px-1.5 py-0.5"
                      >
                        {g.sectionName}:{' '}
                        <strong className="text-[#e6b86a]">{g.timestamps.length}</strong>
                      </span>
                    ))}
                  </div>

                  <textarea
                    id="plain-lyrics-textarea"
                    rows={6}
                    value={plainLyricsValue}
                    onChange={(e) => setPlainLyricsValue(e.target.value)}
                    placeholder={`Plak hier de ${SHES_THE_ONE_TIMESTAMPS.length} losse regels van jouw songtekst (zonder tijdstempels)…\nRegel 1 wordt gekoppeld aan [00:21.00]\nRegel 2 wordt gekoppeld aan [00:26.00]`}
                    className="w-full rounded-lg border border-[#2a3140] bg-[#151923] p-2.5 font-sans text-xs text-[#e2e5ec] placeholder:text-[#5d6577] focus:border-[#34d399] focus:outline-none"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`font-mono text-xs font-semibold ${
                        plainLineCount === SHES_THE_ONE_TIMESTAMPS.length
                          ? 'text-[#34d399]'
                          : plainLineCount > 0
                            ? 'text-[#f59e0b]'
                            : 'text-[#7e8799]'
                      }`}
                    >
                      {plainLineCount} / {SHES_THE_ONE_TIMESTAMPS.length} tekstregels
                      {plainLineCount > 0 && plainLineCount !== SHES_THE_ONE_TIMESTAMPS.length
                        ? ' (aantal wijkt af, koppelt het minimum)'
                        : plainLineCount === SHES_THE_ONE_TIMESTAMPS.length
                          ? ' — exacte match!'
                          : ''}
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={plainLineCount === 0}
                        onClick={() => {
                          setErrorMessage(null);
                          try {
                            const res = buildShesTheOneLrcFromPlainLyrics(plainLyricsValue);
                            triggerLrcDownload(res.lrcContent, 'shes-the-one.lrc');
                            setStatusMessage(
                              res.mismatchWarning ??
                                `shes-the-one.lrc gedownload (${res.pairedCount} regels).`,
                            );
                          } catch (err) {
                            setErrorMessage(
                              err instanceof Error ? err.message : 'Kon LRC niet aanmaken.',
                            );
                          }
                        }}
                        className="flex items-center gap-1.5 rounded-lg border border-[#2d3547] bg-[#191e2a] px-3 py-1.5 text-xs font-semibold text-[#d5dae3] hover:border-[#e6b86a]/60 disabled:opacity-40 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5 text-[#e6b86a]" />
                        Download .lrc
                      </button>

                      <button
                        id="apply-plain-lyrics-btn"
                        type="button"
                        disabled={plainLineCount === 0}
                        onClick={() =>
                          runAction(async () => {
                            const res = buildShesTheOneLrcFromPlainLyrics(plainLyricsValue);
                            await onPasteLrcText(res.lrcContent);
                            onUpdateCustomMetadata({
                              title: storedPack?.title?.trim() || "She's the One — Robbie Williams",
                              customBpm: storedPack?.customBpm ?? 69,
                              customSections: SHES_THE_ONE_SECTIONS,
                            });
                            setPlainLyricsOpen(false);
                            if (res.mismatchWarning) {
                              setStatusMessage(
                                `${res.mismatchWarning} Opgeslagen in SingCoach (lokaal in IndexedDB).`,
                              );
                            }
                          }, `Klaar! ${Math.min(plainLineCount, SHES_THE_ONE_TIMESTAMPS.length)} regels gekoppeld aan de tijdstempels en opgeslagen in SingCoach.`)
                        }
                        className="rounded-lg bg-[#34d399] px-3.5 py-1.5 text-xs font-bold text-[#0e1014] hover:bg-[#4ade80] disabled:opacity-40 cursor-pointer"
                      >
                        Koppel & sla op in SingCoach
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {lrcPasteOpen && (
                <div className="space-y-2 border-t border-[#1e2431] pt-2.5">
                  <textarea
                    rows={4}
                    value={lrcPasteValue}
                    onChange={(e) => setLrcPasteValue(e.target.value)}
                    placeholder={`[00:12.40] Eerste regel van jouw songtekst\n[00:18.90] Tweede regel van jouw songtekst`}
                    className="w-full rounded-lg border border-[#2a3140] bg-[#151923] p-2.5 font-mono text-[11px] text-[#e2e5ec] focus:border-[#e6b86a] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      runAction(async () => {
                        await onPasteLrcText(lrcPasteValue);
                        setLrcPasteOpen(false);
                        setLrcPasteValue('');
                      }, 'Geplakte LRC-songtekst gekoppeld en opgeslagen.')
                    }
                    className="rounded-lg bg-[#e6b86a] px-3 py-1.5 text-xs font-bold text-[#0e1014] hover:bg-[#f0c77e] cursor-pointer"
                  >
                    LRC opslaan
                  </button>
                </div>
              )}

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
