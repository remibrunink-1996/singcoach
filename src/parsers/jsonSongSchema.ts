import type { SongData, SongNote, SongSection } from '../types/singcoach';

export interface ExportableJsonSong {
  title: string;
  bpm: number;
  offsetMs: number;
  sections: SongSection[];
  notes: SongNote[];
}

/**
 * Validates and normalizes an imported JSON song matching the schema:
 * { title, bpm, offsetMs, sections: [{ name, start }], notes: [{ start, duration, midi, lyric? }] }
 */
export function parseSongJson(rawText: string): SongData {
  let data: unknown;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error('Ongeldige JSON-syntaxis. Controleer of het bestand valide JSON bevat.');
  }

  if (!data || typeof data !== 'object') {
    throw new Error('JSON moet een object zijn met "title", "bpm", "sections" en "notes".');
  }

  const obj = data as Record<string, unknown>;
  const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : 'Geïmporteerd nummer';
  const bpm = typeof obj.bpm === 'number' && Number.isFinite(obj.bpm) && obj.bpm > 20 ? obj.bpm : 100;
  const offsetMs = typeof obj.offsetMs === 'number' && Number.isFinite(obj.offsetMs) ? obj.offsetMs : 0;

  if (!Array.isArray(obj.notes) || obj.notes.length === 0) {
    throw new Error('JSON mist een niet-lege "notes"-array met { start, duration, midi }.');
  }

  const notes: SongNote[] = [];
  for (let i = 0; i < obj.notes.length; i++) {
    const item = obj.notes[i] as Record<string, unknown>;
    if (
      !item ||
      typeof item.start !== 'number' ||
      typeof item.duration !== 'number' ||
      typeof item.midi !== 'number'
    ) {
      throw new Error(`Noot op index ${i} mist geldige numerieke velden "start", "duration" of "midi".`);
    }
    notes.push({
      start: Math.max(0, item.start),
      duration: Math.max(0.05, item.duration),
      midi: Math.round(item.midi),
      ...(typeof item.lyric === 'string' && item.lyric.trim() ? { lyric: item.lyric.trim() } : {}),
    });
  }
  notes.sort((a, b) => a.start - b.start);

  const sections: SongSection[] = [];
  if (Array.isArray(obj.sections)) {
    for (const s of obj.sections) {
      const sec = s as Record<string, unknown>;
      if (sec && typeof sec.name === 'string' && typeof sec.start === 'number') {
        sections.push({ name: sec.name.trim() || 'Sectie', start: Math.max(0, sec.start) });
      }
    }
    sections.sort((a, b) => a.start - b.start);
  }

  if (sections.length === 0) {
    sections.push({ name: 'Start', start: 0 });
  }

  return {
    title,
    bpm,
    offsetMs,
    sections,
    notes,
    isDemo: false,
  };
}

export function serializeSongToJson(song: SongData): string {
  const payload: ExportableJsonSong = {
    title: song.title,
    bpm: song.bpm,
    offsetMs: song.offsetMs ?? 0,
    sections: song.sections.map((s) => ({ name: s.name, start: s.start })),
    notes: song.notes.map((n) => ({
      start: n.start,
      duration: n.duration,
      midi: n.midi,
      ...(n.lyric ? { lyric: n.lyric } : {}),
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function triggerJsonDownload(song: SongData) {
  const json = serializeSongToJson(song);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = song.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'singcoach-song';
  a.href = url;
  a.download = `${safeName}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
