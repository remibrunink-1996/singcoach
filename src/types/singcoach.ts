export type TolerancePreset = 'beginner' | 'normal' | 'strict';

export const TOLERANCE_CENTS: Record<TolerancePreset, number> = {
  beginner: 55,
  normal: 35,
  strict: 20,
};

export const TOLERANCE_LABELS: Record<TolerancePreset, { label: string; short: string; description: string }> = {
  beginner: {
    label: 'Beginner',
    short: '±55 cent',
    description: 'Ruime marge tijdens het eerste inoefenen',
  },
  normal: {
    label: 'Normaal',
    short: '±35 cent',
    description: 'Gebalanceerde nauwkeurigheid voor strak zingen',
  },
  strict: {
    label: 'Strak',
    short: '±20 cent',
    description: 'Studio-precisie voor zuivere intonatie',
  },
};

export interface SongSection {
  name: string;
  /** Start time in seconds */
  start: number;
}

export interface SongNote {
  /** Start time in seconds */
  start: number;
  /** Duration in seconds */
  duration: number;
  /** MIDI note number (0-127, e.g. 60 = C4) */
  midi: number;
  /** Optional syllable or lyric attached to note */
  lyric?: string;
}

export interface AccompanimentChord {
  start: number;
  duration: number;
  midiNotes: number[];
}

export interface SongData {
  title: string;
  bpm: number;
  /** Global melody offset in ms */
  offsetMs: number;
  sections: SongSection[];
  notes: SongNote[];
  /** Optional accompaniment chords (used in demo mode) */
  chords?: AccompanimentChord[];
  /** True when using the built-in royalty-free demo song */
  isDemo?: boolean;
}

export interface LyricLine {
  /** Time in seconds */
  time: number;
  text: string;
}

export interface MidiTrackSummary {
  index: number;
  name: string;
  instrument: string;
  noteCount: number;
  minMidi: number;
  maxMidi: number;
}

export type AudioTrackRole = 'instrumental' | 'original' | 'vocal';

export interface StoredAudioTrack {
  role: AudioTrackRole;
  fileName: string;
  mimeType: string;
  size: number;
  blob: Blob;
  /** Per-track sync offset in milliseconds (-5000 to +5000) */
  offsetMs: number;
}

export interface StoredSongPack {
  id: 'custom-pack';
  updatedAt: number;
  title?: string;
  customBpm?: number;
  customSections?: SongSection[];
  instrumental?: StoredAudioTrack;
  original?: StoredAudioTrack;
  vocal?: StoredAudioTrack;
  midiFile?: {
    fileName: string;
    size: number;
    blob: Blob;
    selectedTrackIndex: number;
    offsetMs: number;
  };
  jsonSong?: SongData;
  melodySourceLabel?: string;
  lrcFile?: {
    fileName: string;
    content: string;
    offsetMs: number;
  };
}

export type PitchJudgement = 'in-tune' | 'close' | 'off' | 'unvoiced';

export interface LivePitchFrame {
  /** Timestamp in ms (performance.now) */
  timestamp: number;
  /** Song timeline time in seconds (compensated for latency) */
  songTime: number;
  /** Detected raw frequency in Hz, or null when gated/unvoiced */
  frequency: number | null;
  /** Smoothed MIDI note float (actual sung pitch), or null */
  midiFloat: number | null;
  /** Display MIDI float (octave-wrapped onto target when octaveTolerance is ON) */
  displayMidiFloat: number | null;
  /** Octave difference if octaveTolerance wrapped the pitch (e.g. -1 or +1) */
  octaveShift: number;
  /** Closest note name, e.g. G#3 */
  noteName: string | null;
  /** Deviation in cents from active target note, or null if no target note */
  centsFromTarget: number | null;
  /** Active target MIDI note at songTime, or null */
  targetMidi: number | null;
  /** Direction hint when close/off: 'up' means sing higher, 'down' means sing lower */
  direction: 'up' | 'down' | null;
  /** Classification against current tolerance */
  judgement: PitchJudgement;
  /** Frame RMS level (0..1) */
  rms: number;
  /** YIN confidence / clarity (0..1) */
  clarity: number;
}

export interface CalibrationSettings {
  rmsThreshold: number;
  smoothingFrames: 3 | 5;
  tolerancePreset: TolerancePreset;
  octaveTolerance: boolean;
  /** Mic/audio latency compensation in ms (-300 to +300) */
  latencyMs: number;
  selectedMicDeviceId: string;
}

export interface MixerSettings {
  /** 'instrumental' or 'original' when both are loaded */
  primaryMode: 'instrumental' | 'original';
  backingVolume: number;
  vocalVolume: number;
  guideMelodyEnabled: boolean;
  guideMelodyVolume: number;
  chordsEnabled: boolean;
  metronomeEnabled: boolean;
  playbackRate: 0.75 | 0.85 | 1;
}

export interface SectionStats {
  name: string;
  start: number;
  inTuneFrames: number;
  closeFrames: number;
  offFrames: number;
  totalScoredFrames: number;
  accuracyPct: number | null;
}

export interface SessionScore {
  inTuneFrames: number;
  closeFrames: number;
  offFrames: number;
  totalScoredFrames: number;
  accuracyPct: number;
  averageCentsBias: number;
  sections: SectionStats[];
}

export interface LoopRange {
  enabled: boolean;
  start: number;
  end: number;
  label?: string;
}
