import React, { useEffect, useRef } from 'react';
import {
  findActiveNote,
  getSongMidiBounds,
  isBlackKey,
  midiToNoteName,
} from '../audio/musicTheory';
import {
  TOLERANCE_CENTS,
  type CalibrationSettings,
  type LivePitchFrame,
  type LoopRange,
  type PitchJudgement,
  type SongData,
} from '../types/singcoach';

export interface PitchTrailPoint {
  songTime: number;
  midiFloat: number;
  judgement: PitchJudgement;
}

interface PitchLaneCanvasProps {
  song: SongData;
  currentTimeRef: React.MutableRefObject<number>;
  livePitchRef: React.MutableRefObject<LivePitchFrame | null>;
  pitchTrailRef: React.MutableRefObject<PitchTrailPoint[]>;
  calibration: CalibrationSettings;
  loop: LoopRange;
  micActive: boolean;
  onEnableMic: () => void;
  onPreviewNote?: (midi: number) => void;
}

const COLORS = {
  bg: '#101319',
  blackRow: '#0c0f14',
  whiteRow: '#131720',
  hairline: 'rgba(148, 163, 184, 0.08)',
  cLine: 'rgba(230, 184, 106, 0.16)',
  gutterBg: '#12151d',
  gutterBorder: '#242a38',
  nowLine: '#e6b86a',
  noteDefault: '#283142',
  noteDefaultBorder: '#43506b',
  noteActive: '#364156',
  noteActiveBorder: '#e6b86a',
  good: '#34d399',
  close: '#f59e0b',
  off: '#f43f5e',
  neutralPitch: '#cbd5e1',
  textMuted: '#7e8799',
  textLight: '#f4f2ed',
};

function judgementColor(j: PitchJudgement): string {
  switch (j) {
    case 'in-tune':
      return COLORS.good;
    case 'close':
      return COLORS.close;
    case 'off':
      return COLORS.off;
    default:
      return COLORS.neutralPitch;
  }
}

export const PitchLaneCanvas: React.FC<PitchLaneCanvasProps> = ({
  song,
  currentTimeRef,
  livePitchRef,
  pitchTrailRef,
  calibration,
  loop,
  micActive,
  onEnableMic,
  onPreviewNote,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Keep fresh props in refs inside effects so the 60fps loop stays decoupled
  const songRef = useRef(song);
  const calibrationRef = useRef(calibration);
  const loopRef = useRef(loop);
  const boundsRef = useRef(getSongMidiBounds(song.notes));

  useEffect(() => {
    songRef.current = song;
    boundsRef.current = getSongMidiBounds(song.notes);
  }, [song]);

  useEffect(() => {
    calibrationRef.current = calibration;
  }, [calibration]);

  useEffect(() => {
    loopRef.current = loop;
  }, [loop]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = container.clientWidth;
    let height = container.clientHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      if (!container || !canvas) return;
      width = container.clientWidth;
      height = container.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    let rafId = 0;

    const render = () => {
      rafId = requestAnimationFrame(render);
      if (width <= 0 || height <= 0) return;

      ctx.save();
      ctx.scale(dpr, dpr);

      const curSong = songRef.current;
      const curCal = calibrationRef.current;
      const curLoop = loopRef.current;
      const songTime = currentTimeRef.current;
      const livePitch = livePitchRef.current;
      const trail = pitchTrailRef.current;
      const { minMidi, maxMidi } = boundsRef.current;

      const gutterW = width < 520 ? 44 : 56;
      const topRailH = 26;
      const bottomPad = 10;
      const laneW = Math.max(100, width - gutterW);
      const laneH = Math.max(80, height - topRailH - bottomPad);

      // Fixed vertical "nu"-lijn at 25% of the pitch lane width
      const nowX = gutterW + laneW * 0.25;
      // Show ~8 seconds across the full lane (2s history left of nowX, 6s lookahead right)
      const totalWindowSec = width < 640 ? 6.5 : 8.5;
      const pxPerSec = laneW / totalWindowSec;

      const semitoneSpan = Math.max(12, maxMidi - minMidi);
      const rowH = laneH / semitoneSpan;

      const midiToY = (midi: number) => {
        const norm = (maxMidi - midi) / semitoneSpan;
        return topRailH + norm * laneH;
      };

      const timeToX = (t: number) => nowX + (t - songTime) * pxPerSec;

      // 1. Background
      ctx.fillStyle = COLORS.bg;
      ctx.fillRect(0, 0, width, height);

      // 2. Semitone horizontal bands & grid lines
      for (let m = Math.floor(minMidi); m <= Math.ceil(maxMidi); m++) {
        const yCenter = midiToY(m);
        const yTop = yCenter - rowH / 2;
        const black = isBlackKey(m);

        ctx.fillStyle = black ? COLORS.blackRow : COLORS.whiteRow;
        ctx.fillRect(gutterW, yTop, laneW, rowH);

        // Subtle horizontal hairline
        const isC = ((m % 12) + 12) % 12 === 0;
        ctx.strokeStyle = isC ? COLORS.cLine : COLORS.hairline;
        ctx.lineWidth = isC ? 1 : 0.75;
        ctx.beginPath();
        ctx.moveTo(gutterW, yCenter + rowH / 2);
        ctx.lineTo(width, yCenter + rowH / 2);
        ctx.stroke();
      }

      // 3. A-B Loop bracket shading
      if (curLoop.enabled && curLoop.end > curLoop.start) {
        const lx1 = Math.max(gutterW, timeToX(curLoop.start));
        const lx2 = Math.min(width, timeToX(curLoop.end));
        if (lx2 > gutterW && lx1 < width) {
          ctx.fillStyle = 'rgba(230, 184, 106, 0.06)';
          ctx.fillRect(lx1, topRailH, lx2 - lx1, laneH);

          ctx.strokeStyle = 'rgba(230, 184, 106, 0.35)';
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1;
          ctx.beginPath();
          if (lx1 >= gutterW) {
            ctx.moveTo(lx1, topRailH);
            ctx.lineTo(lx1, topRailH + laneH);
          }
          if (lx2 <= width) {
            ctx.moveTo(lx2, topRailH);
            ctx.lineTo(lx2, topRailH + laneH);
          }
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // 4. Subtle vertical beat lines
      if (curSong.bpm > 0) {
        const beatSec = 60 / curSong.bpm;
        const visibleStart = Math.max(0, songTime - (nowX - gutterW) / pxPerSec);
        const visibleEnd = songTime + (width - nowX) / pxPerSec;
        const firstBeat = Math.floor(visibleStart / beatSec);
        const lastBeat = Math.ceil(visibleEnd / beatSec);

        for (let bIdx = firstBeat; bIdx <= lastBeat; bIdx++) {
          const bx = timeToX(bIdx * beatSec);
          if (bx < gutterW || bx > width) continue;
          const isBar = bIdx % 4 === 0;
          ctx.strokeStyle = isBar ? 'rgba(148, 163, 184, 0.14)' : 'rgba(148, 163, 184, 0.05)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(bx, topRailH);
          ctx.lineTo(bx, topRailH + laneH);
          ctx.stroke();
        }
      }

      // 5. Active target note tolerance corridor (shows exact green in-tune band)
      const activeNote = findActiveNote(curSong.notes, songTime);
      const tolSemitones = TOLERANCE_CENTS[curCal.tolerancePreset] / 100;

      if (activeNote) {
        const targetY = midiToY(activeNote.midi);
        const bandHalfH = tolSemitones * rowH;
        const nX1 = Math.max(gutterW, timeToX(activeNote.start));
        const nX2 = Math.min(width, timeToX(activeNote.start + activeNote.duration));
        if (nX2 > nX1) {
          ctx.fillStyle = 'rgba(52, 211, 153, 0.09)';
          ctx.fillRect(nX1, targetY - bandHalfH, nX2 - nX1, bandHalfH * 2);
        }
      }

      // 6. Target note blocks scrolling right-to-left
      const visibleStart = songTime - (nowX - gutterW) / pxPerSec - 1;
      const visibleEnd = songTime + (width - nowX) / pxPerSec + 1;
      const noteBlockH = Math.max(10, Math.min(rowH * 0.72, 22));
      const radius = Math.min(6, noteBlockH / 2);

      ctx.save();
      ctx.beginPath();
      ctx.rect(gutterW, topRailH, laneW, laneH);
      ctx.clip();

      for (let i = 0; i < curSong.notes.length; i++) {
        const note = curSong.notes[i];
        const noteEnd = note.start + note.duration;
        if (noteEnd < visibleStart) continue;
        if (note.start > visibleEnd) break;

        const x1 = timeToX(note.start);
        const x2 = timeToX(noteEnd);
        const w = Math.max(6, x2 - x1);
        const cy = midiToY(note.midi);
        const y = cy - noteBlockH / 2;

        const isActive = songTime >= note.start && songTime <= noteEnd;
        const isPast = noteEnd < songTime;

        // Base note pill
        ctx.beginPath();
        ctx.roundRect(x1, y, w, noteBlockH, radius);

        if (isActive) {
          const grad = ctx.createLinearGradient(x1, y, x1, y + noteBlockH);
          grad.addColorStop(0, '#46546f');
          grad.addColorStop(1, '#2b3549');
          ctx.fillStyle = grad;
          ctx.fill();

          // Progress fill up to nowX
          const progressW = Math.max(0, Math.min(w, nowX - x1));
          if (progressW > 1) {
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(x1, y, progressW, noteBlockH, radius);
            ctx.clip();
            const liveColor =
              livePitch && livePitch.judgement !== 'unvoiced'
                ? judgementColor(livePitch.judgement)
                : COLORS.nowLine;
            ctx.fillStyle = liveColor;
            ctx.globalAlpha = 0.34;
            ctx.fillRect(x1, y, progressW, noteBlockH);
            ctx.restore();
          }

          ctx.strokeStyle = COLORS.noteActiveBorder;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(x1, y, w, noteBlockH, radius);
          ctx.stroke();
        } else {
          ctx.fillStyle = isPast ? 'rgba(38, 46, 63, 0.55)' : COLORS.noteDefault;
          ctx.fill();
          ctx.strokeStyle = isPast ? 'rgba(67, 80, 107, 0.4)' : COLORS.noteDefaultBorder;
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Subtle syllable/note label inside or above note pill
        if (w >= 26) {
          const label = note.lyric || midiToNoteName(note.midi);
          ctx.font = note.lyric
            ? '600 11px "Plus Jakarta Sans", sans-serif'
            : '500 10px "JetBrains Mono", monospace';
          ctx.fillStyle = isActive ? COLORS.textLight : isPast ? '#667085' : '#cbd5e1';
          ctx.textBaseline = 'middle';
          ctx.textAlign = 'left';

          ctx.save();
          ctx.beginPath();
          ctx.rect(x1 + 5, y, Math.max(0, w - 10), noteBlockH);
          ctx.clip();
          ctx.fillText(label, x1 + 6, cy + 0.5);
          ctx.restore();
        }
      }

      // 7. Vocal pitch trail (color-coded smoothed curve behind nowX)
      if (trail.length > 1) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 3.2;

        for (let i = 1; i < trail.length; i++) {
          const prev = trail[i - 1];
          const curr = trail[i];
          // Break curve on silence gaps (> 120ms) or huge jumps
          if (curr.songTime - prev.songTime > 0.14) continue;
          if (Math.abs(curr.midiFloat - prev.midiFloat) > 5) continue;

          const x1 = timeToX(prev.songTime);
          const x2 = timeToX(curr.songTime);
          if (x2 < gutterW || x1 > nowX + 4) continue;

          const y1 = midiToY(prev.midiFloat);
          const y2 = midiToY(curr.midiFloat);

          const ageSec = Math.max(0, songTime - curr.songTime);
          const alpha = Math.max(0.15, 1 - ageSec / 2.2);

          ctx.strokeStyle = judgementColor(curr.judgement);
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      ctx.restore(); // end pitch-lane clip

      // 8. Top section rail
      ctx.fillStyle = '#12161f';
      ctx.fillRect(gutterW, 0, laneW, topRailH);
      ctx.strokeStyle = '#222836';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, topRailH);
      ctx.lineTo(width, topRailH);
      ctx.stroke();

      ctx.save();
      ctx.beginPath();
      ctx.rect(gutterW, 0, laneW, topRailH);
      ctx.clip();

      for (let i = 0; i < curSong.sections.length; i++) {
        const sec = curSong.sections[i];
        const nextSec = curSong.sections[i + 1];
        const sx = timeToX(sec.start);
        const nextSx = nextSec ? timeToX(nextSec.start) : width + 200;

        if (sx >= gutterW && sx <= width + 20) {
          ctx.strokeStyle = 'rgba(230, 184, 106, 0.32)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx, topRailH + laneH);
          ctx.stroke();
        }

        // Sticky label for current section: stays cleanly pinned at gutterW + 8 until pushed left by next section
        const text = sec.name.toUpperCase();
        ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
        const textW = ctx.measureText(text).width;
        const maxLabelX = nextSx - textW - 14;
        const labelX = sx < gutterW + 6 ? Math.min(gutterW + 8, maxLabelX) : sx + 6;

        if (labelX + textW < gutterW || labelX > width) continue;

        ctx.fillStyle = sx <= nowX && nextSx > nowX ? '#e6b86a' : '#b8c0cf';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, labelX, topRailH / 2 + 0.5);
      }
      ctx.restore();

      // 9. Fixed "NU"-lijn at 25%
      const nowGrad = ctx.createLinearGradient(nowX, topRailH, nowX, height);
      nowGrad.addColorStop(0, 'rgba(230, 184, 106, 0.95)');
      nowGrad.addColorStop(0.5, 'rgba(230, 184, 106, 0.55)');
      nowGrad.addColorStop(1, 'rgba(230, 184, 106, 0.12)');
      ctx.strokeStyle = nowGrad;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(nowX, topRailH);
      ctx.lineTo(nowX, height);
      ctx.stroke();

      // Small gold playhead diamond cap on top rail
      ctx.fillStyle = COLORS.nowLine;
      ctx.beginPath();
      ctx.moveTo(nowX, topRailH);
      ctx.lineTo(nowX - 5, topRailH - 7);
      ctx.lineTo(nowX + 5, topRailH - 7);
      ctx.closePath();
      ctx.fill();

      // 10. Live vocal pitch dot + ↑ / ↓ feedback indicator on the "nu"-lijn
      if (livePitch && livePitch.displayMidiFloat !== null) {
        const clampedMidi = Math.max(minMidi + 0.4, Math.min(maxMidi - 0.4, livePitch.displayMidiFloat));
        const dotY = midiToY(clampedMidi);
        const dotColor = judgementColor(livePitch.judgement);

        // Outer soft halo
        ctx.beginPath();
        ctx.arc(nowX, dotY, 13, 0, Math.PI * 2);
        ctx.fillStyle = dotColor;
        ctx.globalAlpha = 0.22;
        ctx.fill();
        ctx.globalAlpha = 1;

        // Crisp inner dot
        ctx.beginPath();
        ctx.arc(nowX, dotY, 6, 0, Math.PI * 2);
        ctx.fillStyle = dotColor;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        // Subtle ↑ or ↓ direction hint when orange (close) or red (off)
        if (livePitch.direction && (livePitch.judgement === 'close' || livePitch.judgement === 'off')) {
          const arrow = livePitch.direction === 'up' ? '↑' : '↓';
          const pillX = nowX + 14;
          const pillY = dotY;

          ctx.fillStyle = 'rgba(14, 16, 20, 0.88)';
          ctx.strokeStyle = dotColor;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.roundRect(pillX, pillY - 11, 24, 22, 6);
          ctx.fill();
          ctx.stroke();

          ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
          ctx.fillStyle = dotColor;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(arrow, pillX + 12, pillY + 0.5);
        }

        // Compact octave-tolerance badge when singing an octave shifted
        if (livePitch.octaveShift !== 0) {
          const badgeText = `${livePitch.octaveShift > 0 ? '+' : ''}${livePitch.octaveShift} oct`;
          const bx = nowX - 52;
          ctx.fillStyle = 'rgba(14, 16, 20, 0.85)';
          ctx.strokeStyle = 'rgba(230, 184, 106, 0.5)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(bx, dotY - 9, 40, 18, 5);
          ctx.fill();
          ctx.stroke();

          ctx.font = '600 9px "JetBrains Mono", monospace';
          ctx.fillStyle = COLORS.nowLine;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badgeText, bx + 20, dotY + 0.5);
        }
      }

      // 11. Left piano-key note gutter
      ctx.fillStyle = COLORS.gutterBg;
      ctx.fillRect(0, topRailH, gutterW, height - topRailH);
      ctx.strokeStyle = COLORS.gutterBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gutterW, 0);
      ctx.lineTo(gutterW, height);
      ctx.stroke();

      // Label gutter header
      ctx.fillStyle = '#12161f';
      ctx.fillRect(0, 0, gutterW, topRailH);
      ctx.font = '600 9px "JetBrains Mono", monospace';
      ctx.fillStyle = COLORS.textMuted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('NOOT', gutterW / 2, topRailH / 2 + 0.5);

      const liveRoundedMidi =
        livePitch && livePitch.displayMidiFloat !== null
          ? Math.round(livePitch.displayMidiFloat)
          : null;

      for (let m = Math.floor(minMidi); m <= Math.ceil(maxMidi); m++) {
        const y = midiToY(m);
        if (y < topRailH + 6 || y > height - 6) continue;

        const black = isBlackKey(m);
        const isTarget = activeNote?.midi === m;
        const isSung = liveRoundedMidi === m;
        const isC = ((m % 12) + 12) % 12 === 0;

        if (isTarget) {
          ctx.fillStyle = 'rgba(230, 184, 106, 0.16)';
          ctx.fillRect(2, y - rowH / 2 + 1, gutterW - 4, rowH - 2);
        }

        if (isSung && livePitch) {
          ctx.fillStyle = judgementColor(livePitch.judgement);
          ctx.fillRect(gutterW - 3, y - rowH / 2 + 1, 3, rowH - 2);
        }

        // Only draw note labels when rows have room (always draw C, target, sung, or white keys)
        const showLabel = rowH >= 14 || isC || isTarget || isSung || !black;
        if (showLabel) {
          ctx.font = isTarget || isC ? '700 10px "JetBrains Mono", monospace' : '500 9.5px "JetBrains Mono", monospace';
          ctx.fillStyle = isTarget
            ? COLORS.nowLine
            : isSung && livePitch
              ? judgementColor(livePitch.judgement)
              : black
                ? '#5c6578'
                : '#8d96a8';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillText(midiToNoteName(m), gutterW - 8, y + 0.5);
        }
      }

      ctx.restore();
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [currentTimeRef, livePitchRef, pitchTrailRef]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onPreviewNote || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const gutterW = rect.width < 520 ? 44 : 56;
    const topRailH = 26;
    const laneH = Math.max(80, rect.height - topRailH - 10);

    // Clicking the left note gutter previews that reference piano note!
    if (clickX <= gutterW && clickY >= topRailH) {
      const { minMidi, maxMidi } = boundsRef.current;
      const span = Math.max(12, maxMidi - minMidi);
      const norm = (clickY - topRailH) / laneH;
      const midi = Math.round(maxMidi - norm * span);
      onPreviewNote(midi);
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full min-h-[260px] select-none overflow-hidden rounded-2xl border border-[#242a38] bg-[#101319] shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
    >
      <canvas
        ref={canvasRef}
        onClick={handleCanvasClick}
        className="block w-full h-full cursor-pointer"
        aria-label="Interactieve pitch lane voor zangtraining"
      />

      {/* Compact legend pill top-right */}
      <div className="pointer-events-none absolute top-8 right-3 hidden sm:flex items-center gap-3 rounded-lg border border-[#252c3b]/90 bg-[#0e1014]/80 px-2.5 py-1 text-[11px] text-[#929aa8] backdrop-blur-sm">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#34d399]" />
          Zuiver (±{TOLERANCE_CENTS[calibration.tolerancePreset]}c)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#f59e0b]" />
          Net ernaast
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#f43f5e]" />
          Ernaast (&gt;75c)
        </span>
      </div>

      {/* Non-intrusive mic activation cue when mic is off */}
      {!micActive && (
        <button
          id="canvas-enable-mic-btn"
          type="button"
          onClick={onEnableMic}
          className="absolute bottom-3 right-3 flex items-center gap-2 rounded-xl border border-[#e6b86a]/45 bg-[#151820]/90 px-3.5 py-2 text-xs font-semibold text-[#f4f2ed] shadow-lg backdrop-blur-md transition hover:border-[#e6b86a] hover:bg-[#1e2330] cursor-pointer"
        >
          <span className="h-2 w-2 rounded-full bg-[#e6b86a]" />
          Microfoon aanzetten voor live stemlijn
        </button>
      )}
    </div>
  );
};
