import React from 'react';
import { getActiveLyricIndices } from '../parsers/lrcParser';
import type { LyricLine } from '../types/singcoach';

interface LyricsStageProps {
  lines: LyricLine[];
  currentTime: number;
  hasCustomPackWithoutLrc?: boolean;
  onOpenSongPack?: () => void;
}

export const LyricsStage: React.FC<LyricsStageProps> = ({
  lines,
  currentTime,
  hasCustomPackWithoutLrc,
  onOpenSongPack,
}) => {
  if (lines.length === 0) {
    return (
      <div className="flex min-h-[82px] flex-col items-center justify-center rounded-xl border border-[#222836] bg-[#131720]/80 px-4 py-3 text-center">
        <p className="text-sm text-[#929aa8]">
          Geen songtekst geladen voor dit nummer.
          {hasCustomPackWithoutLrc && onOpenSongPack && (
            <>
              {' '}
              <button
                type="button"
                onClick={onOpenSongPack}
                className="font-semibold text-[#e6b86a] underline underline-offset-4 hover:text-[#f3cf8c] cursor-pointer"
              >
                Voeg een .lrc-bestand toe
              </button>
            </>
          )}
        </p>
      </div>
    );
  }

  const { currentIndex, nextIndex } = getActiveLyricIndices(lines, currentTime);
  const currentText = currentIndex >= 0 ? lines[currentIndex].text : '…';
  const nextText = nextIndex >= 0 ? lines[nextIndex].text : currentIndex === -1 ? lines[0]?.text ?? '' : '';

  return (
    <div
      className="flex min-h-[86px] flex-col items-center justify-center rounded-xl border border-[#222836] bg-[#141821] px-4 py-3 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.02)]"
      aria-live="polite"
    >
      <p className="max-w-3xl text-lg font-bold tracking-[-0.015em] text-[#f4f2ed] sm:text-2xl transition-all duration-150">
        {currentText}
      </p>
      <p className="mt-1 max-w-2xl text-xs font-medium text-[#8d96a8] sm:text-sm">
        {nextText || '\u00A0'}
      </p>
    </div>
  );
};
