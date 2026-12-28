/**
 * Median filter over 3–5 frames for MIDI pitch smoothing.
 * Suppresses single-frame octave jumps and vocal jitter without adding perceptible lag.
 */
export class PitchSmoother {
  private windowSize: number;
  private history: number[] = [];
  private unvoicedStreak = 0;
  private lastOutput: number | null = null;

  constructor(windowSize: 3 | 5 = 3) {
    this.windowSize = windowSize;
  }

  setWindowSize(size: 3 | 5) {
    this.windowSize = size;
    if (this.history.length > size) {
      this.history = this.history.slice(-size);
    }
  }

  reset() {
    this.history = [];
    this.unvoicedStreak = 0;
    this.lastOutput = null;
  }

  push(midiFloat: number | null): number | null {
    if (midiFloat === null || !Number.isFinite(midiFloat)) {
      this.unvoicedStreak++;
      // Allow a 1-frame brief drop without immediately shattering the window,
      // but clear after 2 consecutive unvoiced frames so silence stays clean.
      if (this.unvoicedStreak >= 2) {
        this.history = [];
        this.lastOutput = null;
      }
      return null;
    }

    this.unvoicedStreak = 0;

    // Soft octave-jump guard: if a single frame leaps ~12 semitones away from recent stable pitch,
    // still add it to the window so a genuine deliberate octave jump wins within 2 frames,
    // while single-frame glitches are filtered cleanly by the median.
    this.history.push(midiFloat);
    if (this.history.length > this.windowSize) {
      this.history.shift();
    }

    const sorted = [...this.history].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median =
      sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;

    // Gentle micro-smoothing only for tiny jitter (< 0.35 semitone)
    if (this.lastOutput !== null && Math.abs(median - this.lastOutput) < 0.35) {
      const smoothed = this.lastOutput * 0.28 + median * 0.72;
      this.lastOutput = smoothed;
      return smoothed;
    }

    this.lastOutput = median;
    return median;
  }
}
