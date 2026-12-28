import type { SongNote, SongSection } from '../types/singcoach';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const BLACK_KEY_CLASSES = new Set([1, 3, 6, 8, 10]);

export function freqToMidi(freq: number): number {
  return 69 + 12 * Math.log2(freq / 440);
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToNoteName(midi: number): string {
  const rounded = Math.round(midi);
  const pitchClass = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  return `${NOTE_NAMES[pitchClass]}${octave}`;
}

export function isBlackKey(midi: number): boolean {
  const pitchClass = ((Math.round(midi) % 12) + 12) % 12;
  return BLACK_KEY_CLASSES.has(pitchClass);
}

/**
 * Computes cent deviation from sung pitch to target MIDI note.
 * When octaveTolerance is true, folds deviation into [-600, +600] cents
 * and also returns the octave-aligned display MIDI value and octave shift.
 */
export function computeTargetDeviation(
  sungMidiFloat: number,
  targetMidi: number,
  octaveTolerance: boolean,
): {
  cents: number;
  displayMidiFloat: number;
  octaveShift: number;
} {
  const rawCents = (sungMidiFloat - targetMidi) * 100;
  if (!octaveTolerance) {
    return {
      cents: rawCents,
      displayMidiFloat: sungMidiFloat,
      octaveShift: 0,
    };
  }

  // Fold into [-600, +600] cents
  let wrapped = ((rawCents % 1200) + 1800) % 1200 - 600;
  // Handle boundary -600/+600 smoothly
  if (wrapped < -600) wrapped += 1200;
  const octaveShift = Math.round((rawCents - wrapped) / 1200);
  const displayMidiFloat = targetMidi + wrapped / 100;

  return {
    cents: wrapped,
    displayMidiFloat,
    octaveShift,
  };
}

/**
 * Finds the active note at a given timeline position (in seconds).
 */
export function findActiveNote(notes: SongNote[], songTime: number): SongNote | null {
  // Binary search or fast linear scan (notes are sorted by start)
  let low = 0;
  let high = notes.length - 1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    const note = notes[mid];
    if (songTime < note.start) {
      high = mid - 1;
    } else if (songTime > note.start + note.duration) {
      low = mid + 1;
    } else {
      return note;
    }
  }
  return null;
}

/**
 * Finds the active section at a given timeline position.
 */
export function findActiveSection(sections: SongSection[], songTime: number): SongSection | null {
  if (sections.length === 0) return null;
  let active = sections[0];
  for (let i = 0; i < sections.length; i++) {
    if (sections[i].start <= songTime + 0.05) {
      active = sections[i];
    } else {
      break;
    }
  }
  return active;
}

/**
 * Computes comfortable MIDI vertical bounds for the pitch lane canvas.
 */
export function getSongMidiBounds(notes: SongNote[]): { minMidi: number; maxMidi: number } {
  if (notes.length === 0) {
    return { minMidi: 52, maxMidi: 72 };
  }
  let min = Infinity;
  let max = -Infinity;
  for (const n of notes) {
    if (n.midi < min) min = n.midi;
    if (n.midi > max) max = n.midi;
  }
  // Ensure at least a 14-semitone span with comfortable padding above & below
  let minMidi = min - 3;
  let maxMidi = max + 3;
  if (maxMidi - minMidi < 14) {
    const extra = Math.ceil((14 - (maxMidi - minMidi)) / 2);
    minMidi -= extra;
    maxMidi += extra;
  }
  return { minMidi, maxMidi };
}

export function formatTime(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
