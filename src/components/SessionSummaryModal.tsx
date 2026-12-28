import React from 'react';
import { Repeat, RotateCcw, Trophy, X } from 'lucide-react';
import type { SessionScore, SongSection } from '../types/singcoach';

interface SessionSummaryModalProps {
  open: boolean;
  onClose: () => void;
  songTitle: string;
  score: SessionScore;
  sections: SongSection[];
  duration: number;
  onPracticeSectionLoop: (section: SongSection, nextStart: number) => void;
  onResetAndReplay: () => void;
}

export const SessionSummaryModal: React.FC<SessionSummaryModalProps> = ({
  open,
  onClose,
  songTitle,
  score,
  sections,
  duration,
  onPracticeSectionLoop,
  onResetAndReplay,
}) => {
  if (!open) return null;

  const total = Math.max(1, score.totalScoredFrames);
  const inTunePct = Math.round((score.inTuneFrames / total) * 100);
  const closePct = Math.round((score.closeFrames / total) * 100);
  const offPct = Math.max(0, 100 - inTunePct - closePct);

  const biasText =
    score.totalScoredFrames === 0
      ? 'Nog geen noten gescoord'
      : Math.abs(score.averageCentsBias) <= 8
        ? 'Spot-on gecentreerd op de toonhoogte'
        : score.averageCentsBias > 0
          ? `Gemiddeld +${Math.round(score.averageCentsBias)} cent (iets te hoog)`
          : `Gemiddeld ${Math.round(score.averageCentsBias)} cent (iets te laag)`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="summary-modal-title"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#2a3140] bg-[#151820] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#232938] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 text-[#e6b86a]" />
            <div>
              <h2 id="summary-modal-title" className="text-base font-bold text-[#f4f2ed]">
                Zang-overzicht
              </h2>
              <p className="text-xs text-[#8d96a8]">{songTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Sluiten"
            className="rounded-lg p-1.5 text-[#8d96a8] hover:bg-[#232938] hover:text-[#f4f2ed] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {/* Headline Score */}
          <div className="flex items-center justify-between rounded-xl border border-[#242b3a] bg-[#101319] p-4">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#7e8799]">
                Zuiverheid
              </div>
              <div className="mt-1 font-mono text-4xl font-extrabold tabular-nums text-[#34d399]">
                {score.totalScoredFrames > 0 ? `${score.accuracyPct}%` : '—'}
              </div>
              <div className="mt-1 text-xs text-[#9aa3b2]">{biasText}</div>
            </div>

            {score.totalScoredFrames > 0 && (
              <div className="space-y-1 text-right font-mono text-xs tabular-nums">
                <div className="text-[#34d399]">Zuiver: {inTunePct}%</div>
                <div className="text-[#f59e0b]">Net ernaast: {closePct}%</div>
                <div className="text-[#f43f5e]">Ernaast: {offPct}%</div>
              </div>
            )}
          </div>

          {/* Per-section breakdown */}
          {score.sections.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-[#cfd5e0]">
                Score per sectie
              </div>
              <div className="space-y-1.5">
                {score.sections.map((secStat, idx) => {
                  const secObj = sections[idx];
                  const nextStart = sections[idx + 1]?.start ?? duration;
                  return (
                    <div
                      key={`${secStat.name}-${secStat.start}`}
                      className="flex items-center justify-between rounded-xl border border-[#222836] bg-[#11151d] px-3.5 py-2.5"
                    >
                      <div>
                        <div className="text-xs font-bold text-[#f4f2ed]">
                          {secStat.name}
                        </div>
                        <div className="text-[11px] text-[#7e8799]">
                          {secStat.accuracyPct !== null
                            ? `${secStat.accuracyPct}% zuiver`
                            : 'Nog niet gezongen'}
                        </div>
                      </div>

                      {secObj && (
                        <button
                          type="button"
                          onClick={() => {
                            onPracticeSectionLoop(secObj, nextStart);
                            onClose();
                          }}
                          className="flex items-center gap-1.5 rounded-lg border border-[#2d3547] bg-[#1a202c] px-2.5 py-1 text-[11px] font-semibold text-[#e6b86a] hover:border-[#e6b86a]/60 cursor-pointer"
                        >
                          <Repeat className="h-3 w-3" />
                          Oefen in loop
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#232938] bg-[#12151d] px-5 py-3">
          <button
            type="button"
            onClick={() => {
              onResetAndReplay();
              onClose();
            }}
            className="flex items-center gap-1.5 rounded-xl bg-[#e6b86a] px-4 py-1.5 text-xs font-bold text-[#0e1014] hover:bg-[#f0c77e] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Opnieuw zingen
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#2d3547] px-4 py-1.5 text-xs font-semibold text-[#d5dae3] hover:bg-[#1e2432] cursor-pointer"
          >
            Sluiten
          </button>
        </div>
      </div>
    </div>
  );
};
