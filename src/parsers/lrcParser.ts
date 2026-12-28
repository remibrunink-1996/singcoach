import type { LyricLine, SongNote } from '../types/singcoach';

const TIME_TAG_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const OFFSET_TAG_REGEX = /^\[offset:\s*([+-]?\d+)\s*\]$/i;

/**
 * Parses standard .lrc synchronized lyric files.
 * Supports multiple timestamps per line and [offset:ms] metadata tags.
 */
export function parseLrc(content: string, extraOffsetMs = 0): LyricLine[] {
  const lines = content.split(/\r?\n/);
  let embeddedOffsetMs = 0;
  const parsed: LyricLine[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const offsetMatch = trimmed.match(OFFSET_TAG_REGEX);
    if (offsetMatch) {
      embeddedOffsetMs = Number.parseInt(offsetMatch[1], 10) || 0;
      continue;
    }

    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    TIME_TAG_REGEX.lastIndex = 0;

    while ((match = TIME_TAG_REGEX.exec(trimmed)) !== null) {
      const minutes = Number.parseInt(match[1], 10);
      const seconds = Number.parseInt(match[2], 10);
      const fractionRaw = match[3] ?? '0';
      const fraction =
        fractionRaw.length === 3
          ? Number.parseInt(fractionRaw, 10) / 1000
          : fractionRaw.length === 2
            ? Number.parseInt(fractionRaw, 10) / 100
            : Number.parseInt(fractionRaw, 10) / 10;

      timestamps.push(minutes * 60 + seconds + fraction);
    }

    if (timestamps.length === 0) continue;

    const text = trimmed.replace(TIME_TAG_REGEX, '').trim();
    if (!text) continue;

    for (const ts of timestamps) {
      parsed.push({
        time: Math.max(0, ts + (embeddedOffsetMs + extraOffsetMs) / 1000),
        text,
      });
    }
  }

  return parsed.sort((a, b) => a.time - b.time);
}

/**
 * Fallback lyric line generator when notes carry inline syllable/word lyrics
 * (e.g. from JSON import) and no separate .lrc file is loaded.
 */
export function buildLyricLinesFromNotes(notes: SongNote[]): LyricLine[] {
  const notesWithLyrics = notes.filter((n) => n.lyric && n.lyric.trim().length > 0);
  if (notesWithLyrics.length === 0) return [];

  const lines: LyricLine[] = [];
  let currentLineStart = notesWithLyrics[0].start;
  let words: string[] = [];
  let lastEnd = notesWithLyrics[0].start;

  const flush = () => {
    if (words.length === 0) return;
    const joined = words
      .join(' ')
      .replace(/-\s+/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (joined) {
      lines.push({ time: currentLineStart, text: joined });
    }
    words = [];
  };

  for (const n of notesWithLyrics) {
    const gap = n.start - lastEnd;
    if (words.length > 0 && (gap > 1.35 || words.length >= 9)) {
      flush();
      currentLineStart = n.start;
    }
    words.push(n.lyric!.trim());
    lastEnd = n.start + n.duration;
  }
  flush();

  return lines;
}

/**
 * Returns the active lyric line index and the upcoming next line index.
 */
export function getActiveLyricIndices(
  lines: LyricLine[],
  songTime: number,
): { currentIndex: number; nextIndex: number } {
  if (lines.length === 0) {
    return { currentIndex: -1, nextIndex: -1 };
  }

  let currentIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].time <= songTime + 0.12) {
      currentIndex = i;
    } else {
      break;
    }
  }

  const nextIndex = currentIndex + 1 < lines.length ? currentIndex + 1 : -1;
  return { currentIndex, nextIndex };
}
