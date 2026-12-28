import type { SongSection } from '../types/singcoach';

export interface TimestampTemplateGroup {
  sectionName: string;
  startSec: number;
  timestamps: string[];
}

/**
 * Royalty-free timing skeleton (timestamps + structural sections only, zero lyrics)
 * for pairing the user's own plain text lyrics into a synchronized .lrc file locally.
 */
export const SHES_THE_ONE_TEMPLATE_GROUPS: TimestampTemplateGroup[] = [
  {
    sectionName: 'Couplet 1',
    startSec: 21.0,
    timestamps: ['00:21.00', '00:26.00', '00:31.50', '00:37.00', '00:40.50', '00:46.00'],
  },
  {
    sectionName: 'Couplet 2',
    startSec: 52.0,
    timestamps: ['00:52.00', '00:57.00', '01:02.50', '01:08.00'],
  },
  {
    sectionName: 'Refrein 1',
    startSec: 74.0,
    timestamps: [
      '01:14.00',
      '01:18.50',
      '01:23.00',
      '01:27.50',
      '01:32.00',
      '01:37.00',
      '01:41.50',
    ],
  },
  {
    sectionName: 'Brug / Couplet 3',
    startSec: 108.0,
    timestamps: ['01:48.00', '01:55.00', '02:00.50', '02:04.50', '02:10.00'],
  },
  {
    sectionName: 'Refrein 2',
    startSec: 136.0,
    timestamps: [
      '02:16.00',
      '02:20.50',
      '02:25.00',
      '02:29.50',
      '02:34.00',
      '02:39.00',
      '02:43.50',
    ],
  },
  {
    sectionName: 'Rustig couplet',
    startSec: 174.0,
    timestamps: ['02:54.00', '02:59.00', '03:04.50', '03:10.00', '03:13.50', '03:19.00'],
  },
  {
    sectionName: 'Outro',
    startSec: 203.0,
    timestamps: [
      '03:23.00',
      '03:28.50',
      '03:33.50',
      '03:39.00',
      '03:44.00',
      '03:49.50',
      '03:54.50',
      '04:00.00',
      '04:06.00',
    ],
  },
];

export const SHES_THE_ONE_TIMESTAMPS: string[] = SHES_THE_ONE_TEMPLATE_GROUPS.flatMap(
  (g) => g.timestamps,
);

export const SHES_THE_ONE_SECTIONS: SongSection[] = [
  { name: 'Intro', start: 0 },
  ...SHES_THE_ONE_TEMPLATE_GROUPS.map((g) => ({
    name: g.sectionName,
    start: g.startSec,
  })),
];

export interface GeneratedLrcResult {
  lrcContent: string;
  pairedCount: number;
  lyricLineCount: number;
  timestampCount: number;
  mismatchWarning: string | null;
}

/**
 * Pairs plain (non-timestamped) lyric lines with the 44 She's the One timestamps,
 * producing a standard .lrc file identical to the user's Python script.
 */
export function buildShesTheOneLrcFromPlainLyrics(rawPlainText: string): GeneratedLrcResult {
  const lyrics = rawPlainText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const timestampCount = SHES_THE_ONE_TIMESTAMPS.length;
  const lyricLineCount = lyrics.length;
  const pairedCount = Math.min(timestampCount, lyricLineCount);

  if (pairedCount === 0) {
    throw new Error('Plak of laad eerst minimaal één tekstregel.');
  }

  const header = ["[ti:She's the One]", '[ar:Robbie Williams]', '[offset:0]', ''];
  const pairedLines: string[] = [];
  for (let i = 0; i < pairedCount; i++) {
    pairedLines.push(`[${SHES_THE_ONE_TIMESTAMPS[i]}] ${lyrics[i]}`);
  }

  const mismatchWarning =
    lyricLineCount !== timestampCount
      ? `Let op: ${lyricLineCount} tekstregels vs. ${timestampCount} tijdstempels (${pairedCount} regels gekoppeld).`
      : null;

  return {
    lrcContent: [...header, ...pairedLines].join('\n') + '\n',
    pairedCount,
    lyricLineCount,
    timestampCount,
    mismatchWarning,
  };
}

export function triggerLrcDownload(lrcContent: string, fileName = 'shes-the-one.lrc') {
  const blob = new Blob([lrcContent], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
