import type { AccompanimentChord, LyricLine, SongData, SongNote, SongSection } from '../types/singcoach';

const BPM = 76;
const BEAT = 60 / BPM; // ~0.7895s per quarter note

function b(beats: number): number {
  return Number((beats * BEAT).toFixed(3));
}

/**
 * Royalty-free original demo ballad ("Avondlicht") built directly into SingCoach
 * so the pitch lane, guide piano, soft chords, lyrics, and scoring work immediately.
 * Vocal range: G3 (55) to G4 (67) — comfortable across most voice types.
 */
const DEMO_SECTIONS: SongSection[] = [
  { name: 'Intro', start: 0 },
  { name: 'Couplet 1', start: b(4) },
  { name: 'Pre-refrein', start: b(20) },
  { name: 'Refrein', start: b(36) },
  { name: 'Slot', start: b(52) },
];

const DEMO_NOTES: SongNote[] = [
  // Couplet 1 (beats 4..20) — C major -> G/B -> Am -> F
  { start: b(4), duration: b(1.5), midi: 60, lyric: 'Lang-' },
  { start: b(5.5), duration: b(0.5), midi: 62, lyric: 'zaam' },
  { start: b(6), duration: b(1.8), midi: 64, lyric: 'valt' },
  { start: b(8), duration: b(1), midi: 62, lyric: 'het' },
  { start: b(9), duration: b(1), midi: 60, lyric: 'a-' },
  { start: b(10), duration: b(1.8), midi: 59, lyric: 'vond-' },
  { start: b(12), duration: b(1.5), midi: 60, lyric: 'licht,' },
  { start: b(13.5), duration: b(0.5), midi: 57, lyric: 'op' },
  { start: b(14), duration: b(1.8), midi: 60, lyric: 'stil-' },
  { start: b(16), duration: b(1), midi: 62, lyric: 'le' },
  { start: b(17), duration: b(2.4), midi: 60, lyric: 'stra-ten.' },

  // Pre-refrein (beats 20..36) — Dm -> Am -> F -> G
  { start: b(20), duration: b(1), midi: 62, lyric: 'Adem' },
  { start: b(21), duration: b(1), midi: 64, lyric: 'rustig' },
  { start: b(22), duration: b(1.8), midi: 65, lyric: 'in' },
  { start: b(24), duration: b(1.2), midi: 64, lyric: 'en' },
  { start: b(25.25), duration: b(0.75), midi: 62, lyric: 'houd' },
  { start: b(26), duration: b(1.8), midi: 60, lyric: 'de' },
  { start: b(28), duration: b(1.5), midi: 62, lyric: 'toon' },
  { start: b(29.5), duration: b(0.5), midi: 64, lyric: 'heel' },
  { start: b(30), duration: b(1.8), midi: 65, lyric: 'warm' },
  { start: b(32), duration: b(3.2), midi: 62, lyric: 'en zacht.' },

  // Refrein (beats 36..52) — C -> G -> Am -> F (soaring held ballad notes)
  { start: b(36), duration: b(1.5), midi: 64, lyric: 'Zing' },
  { start: b(37.5), duration: b(0.5), midi: 65, lyric: 'maar' },
  { start: b(38), duration: b(2.0), midi: 67, lyric: 'vrij,' },
  { start: b(40), duration: b(1), midi: 65, lyric: 'el-' },
  { start: b(41), duration: b(1), midi: 64, lyric: 'ke' },
  { start: b(42), duration: b(1.8), midi: 62, lyric: 'noot' },
  { start: b(44), duration: b(1.5), midi: 64, lyric: 'op' },
  { start: b(45.5), duration: b(0.5), midi: 62, lyric: 'jouw' },
  { start: b(46), duration: b(1.8), midi: 60, lyric: 'ei-' },
  { start: b(48), duration: b(1.2), midi: 57, lyric: 'gen' },
  { start: b(49.25), duration: b(2.4), midi: 60, lyric: 'tijd.' },

  // Slot (beats 52..62) — F -> G -> C
  { start: b(52), duration: b(1.5), midi: 62, lyric: 'Zui-' },
  { start: b(53.5), duration: b(0.5), midi: 64, lyric: 'ver' },
  { start: b(54), duration: b(1.8), midi: 62, lyric: 'door' },
  { start: b(56), duration: b(1.2), midi: 59, lyric: 'de' },
  { start: b(57.25), duration: b(3.5), midi: 60, lyric: 'nacht.' },
];

const DEMO_CHORDS: AccompanimentChord[] = [
  // Intro
  { start: b(0), duration: b(4), midiNotes: [48, 52, 55] }, // C
  // Couplet 1
  { start: b(4), duration: b(4), midiNotes: [48, 52, 55] }, // C
  { start: b(8), duration: b(4), midiNotes: [47, 50, 55] }, // G/B
  { start: b(12), duration: b(4), midiNotes: [45, 48, 52] }, // Am
  { start: b(16), duration: b(4), midiNotes: [41, 45, 48] }, // F
  // Pre-refrein
  { start: b(20), duration: b(4), midiNotes: [50, 53, 57] }, // Dm
  { start: b(24), duration: b(4), midiNotes: [45, 48, 52] }, // Am
  { start: b(28), duration: b(4), midiNotes: [41, 45, 48] }, // F
  { start: b(32), duration: b(4), midiNotes: [43, 47, 50] }, // G
  // Refrein
  { start: b(36), duration: b(4), midiNotes: [48, 52, 55] }, // C
  { start: b(40), duration: b(4), midiNotes: [43, 47, 50] }, // G
  { start: b(44), duration: b(4), midiNotes: [45, 48, 52] }, // Am
  { start: b(48), duration: b(4), midiNotes: [41, 45, 48] }, // F
  // Slot
  { start: b(52), duration: b(4), midiNotes: [41, 45, 48] }, // F
  { start: b(56), duration: b(2), midiNotes: [43, 47, 50] }, // G
  { start: b(58), duration: b(4), midiNotes: [48, 52, 55] }, // C
];

export const DEMO_SONG: SongData = {
  title: 'Avondlicht (Demo Ballad)',
  bpm: BPM,
  offsetMs: 0,
  sections: DEMO_SECTIONS,
  notes: DEMO_NOTES,
  chords: DEMO_CHORDS,
  isDemo: true,
};

export const DEMO_LYRICS: LyricLine[] = [
  { time: 0, text: '♪ Intro — luister naar de piano en adem rustig in ♪' },
  { time: b(4), text: 'Langzaam valt het avondlicht,' },
  { time: b(12), text: 'op stille straten om ons heen.' },
  { time: b(20), text: 'Adem rustig in en houd de toon,' },
  { time: b(28), text: 'heel warm en zacht.' },
  { time: b(36), text: 'Zing maar vrij, elke noot,' },
  { time: b(44), text: 'op jouw eigen tijd.' },
  { time: b(52), text: 'Zuiver door de nacht.' },
];
