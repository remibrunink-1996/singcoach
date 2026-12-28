import { Midi } from '@tonejs/midi';
import type { MidiTrackSummary, SongData, SongNote, SongSection } from '../types/singcoach';

export interface ParsedMidiFile {
  title: string;
  bpm: number;
  tracks: MidiTrackSummary[];
  defaultTrackIndex: number;
  midi: Midi;
}

/**
 * Parses a standard MIDI (.mid) ArrayBuffer using @tonejs/midi and inspects all tracks
 * so the user can pick the vocal melody track from multi-track MIDI files.
 */
export function parseMidiBuffer(buffer: ArrayBuffer, fileName: string): ParsedMidiFile {
  const midi = new Midi(buffer);
  const bpm = Math.round(midi.header.tempos[0]?.bpm ?? 100);
  const title = midi.header.name?.trim() || fileName.replace(/\.(mid|midi)$/i, '');

  const tracks: MidiTrackSummary[] = [];

  midi.tracks.forEach((track, index) => {
    if (track.notes.length === 0) return;
    // Skip percussion channel 10 (0-indexed channel 9)
    if (track.channel === 9) return;

    let minMidi = 127;
    let maxMidi = 0;
    for (const n of track.notes) {
      if (n.midi < minMidi) minMidi = n.midi;
      if (n.midi > maxMidi) maxMidi = n.midi;
    }

    tracks.push({
      index,
      name: track.name?.trim() || `Spoor ${index + 1}`,
      instrument: track.instrument?.name || 'Onbekend instrument',
      noteCount: track.notes.length,
      minMidi,
      maxMidi,
    });
  });

  // Fallback if all non-empty tracks were on channel 9
  if (tracks.length === 0) {
    midi.tracks.forEach((track, index) => {
      if (track.notes.length === 0) return;
      let minMidi = 127;
      let maxMidi = 0;
      for (const n of track.notes) {
        if (n.midi < minMidi) minMidi = n.midi;
        if (n.midi > maxMidi) maxMidi = n.midi;
      }
      tracks.push({
        index,
        name: track.name?.trim() || `Spoor ${index + 1}`,
        instrument: track.instrument?.name || 'Onbekend instrument',
        noteCount: track.notes.length,
        minMidi,
        maxMidi,
      });
    });
  }

  const defaultTrackIndex = pickLikelyVocalTrack(tracks, midi);

  return {
    title,
    bpm,
    tracks,
    defaultTrackIndex,
    midi,
  };
}

function pickLikelyVocalTrack(tracks: MidiTrackSummary[], midi: Midi): number {
  if (tracks.length === 0) return 0;

  const vocalNameRegex = /(vocal|voice|melod|lead|sing|zang|vox|lyric|choir|solo)/i;
  const namedMatch = tracks.find(
    (t) => vocalNameRegex.test(t.name) || vocalNameRegex.test(t.instrument),
  );
  if (namedMatch) return namedMatch.index;

  // Otherwise prefer a monophonic track in typical vocal range (MIDI 48..84)
  let bestIdx = tracks[0].index;
  let bestScore = -Infinity;

  for (const t of tracks) {
    const rawNotes = midi.tracks[t.index]?.notes ?? [];
    if (rawNotes.length === 0) continue;

    // Estimate overlap ratio (chords have high overlap; vocal melody is mostly monophonic)
    let overlaps = 0;
    for (let i = 1; i < rawNotes.length; i++) {
      if (rawNotes[i].time < rawNotes[i - 1].time + rawNotes[i - 1].duration - 0.05) {
        overlaps++;
      }
    }
    const monoRatio = 1 - overlaps / rawNotes.length;
    const avgMidi = (t.minMidi + t.maxMidi) / 2;
    const vocalRangeBonus = avgMidi >= 52 && avgMidi <= 76 ? 30 : 0;
    const score = monoRatio * 60 + vocalRangeBonus + Math.min(20, rawNotes.length / 10);

    if (score > bestScore) {
      bestScore = score;
      bestIdx = t.index;
    }
  }

  return bestIdx;
}

/**
 * Converts a chosen MIDI track into SingCoach's SongData format.
 */
export function buildSongDataFromMidi(
  parsed: ParsedMidiFile,
  trackIndex: number,
  offsetMs = 0,
): SongData {
  const track = parsed.midi.tracks[trackIndex] ?? parsed.midi.tracks[parsed.defaultTrackIndex];
  const offsetSec = offsetMs / 1000;

  const rawNotes: SongNote[] = (track?.notes ?? [])
    .map((n) => ({
      start: Math.max(0, Number((n.time + offsetSec).toFixed(3))),
      duration: Math.max(0.06, Number(n.duration.toFixed(3))),
      midi: n.midi,
    }))
    .sort((a, b) => a.start - b.start);

  // Deduplicate simultaneous chord notes if a polyphonic track was selected:
  // keep the highest note at the same onset as the lead vocal melody.
  const notes: SongNote[] = [];
  for (const note of rawNotes) {
    const prev = notes[notes.length - 1];
    if (prev && Math.abs(note.start - prev.start) < 0.03) {
      if (note.midi > prev.midi) {
        notes[notes.length - 1] = note;
      }
    } else {
      notes.push(note);
    }
  }

  // Build sections either from MIDI meta markers or evenly spaced phrase markers
  const sections = buildAutoSections(notes);

  return {
    title: parsed.title,
    bpm: parsed.bpm,
    offsetMs,
    sections,
    notes,
    isDemo: false,
  };
}

function buildAutoSections(notes: SongNote[]): SongSection[] {
  if (notes.length === 0) {
    return [{ name: 'Start', start: 0 }];
  }

  const sections: SongSection[] = [{ name: 'Deel 1', start: 0 }];
  let partNum = 2;

  // Detect natural pauses > 4.5s as section boundaries
  for (let i = 1; i < notes.length; i++) {
    const prevEnd = notes[i - 1].start + notes[i - 1].duration;
    const gap = notes[i].start - prevEnd;
    const lastSectionStart = sections[sections.length - 1].start;
    if (gap >= 4.5 && notes[i].start - lastSectionStart >= 14 && partNum <= 8) {
      sections.push({
        name: `Deel ${partNum}`,
        start: Math.max(0, Number((notes[i].start - 0.5).toFixed(2))),
      });
      partNum++;
    }
  }

  return sections;
}
