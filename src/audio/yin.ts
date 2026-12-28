export interface YinResult {
  frequency: number | null;
  clarity: number;
  rms: number;
}

export interface YinOptions {
  /** Absolute YIN CMNDF threshold (lower = stricter, typical 0.10–0.20) */
  threshold?: number;
  /** Minimum detectable vocal frequency in Hz */
  minFreq?: number;
  /** Maximum detectable vocal frequency in Hz */
  maxFreq?: number;
  /** RMS volume gate threshold */
  rmsThreshold?: number;
}

const DEFAULT_THRESHOLD = 0.15;
const DEFAULT_MIN_FREQ = 65; // ~C2
const DEFAULT_MAX_FREQ = 1150; // ~D6

/**
 * Computes root-mean-square amplitude of a PCM frame.
 */
export function computeRMS(buffer: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) {
    const sample = buffer[i];
    sum += sample * sample;
  }
  return Math.sqrt(sum / buffer.length);
}

/**
 * Low-latency YIN pitch detection algorithm in TypeScript.
 * Based on de Cheveigné & Kawahara (2002):
 * 1. Difference function d(tau)
 * 2. Cumulative mean normalized difference function d'(tau)
 * 3. Absolute threshold search for first local minimum
 * 4. Parabolic interpolation for sub-sample frequency precision
 */
export function detectPitchYIN(
  buffer: Float32Array,
  sampleRate: number,
  options: YinOptions = {},
): YinResult {
  const rms = computeRMS(buffer);
  const rmsThreshold = options.rmsThreshold ?? 0.012;

  if (rms < rmsThreshold) {
    return { frequency: null, clarity: 0, rms };
  }

  const threshold = options.threshold ?? DEFAULT_THRESHOLD;
  const minFreq = options.minFreq ?? DEFAULT_MIN_FREQ;
  const maxFreq = options.maxFreq ?? DEFAULT_MAX_FREQ;

  const halfSize = Math.floor(buffer.length / 2);
  const minTau = Math.max(2, Math.floor(sampleRate / maxFreq));
  const maxTau = Math.min(halfSize - 1, Math.ceil(sampleRate / minFreq));

  if (maxTau <= minTau) {
    return { frequency: null, clarity: 0, rms };
  }

  const yinBuffer = new Float32Array(maxTau + 1);
  yinBuffer[0] = 1;

  // Step 1 & 2: Difference function + CMNDF
  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    let sum = 0;
    for (let i = 0; i < halfSize; i++) {
      const delta = buffer[i] - buffer[i + tau];
      sum += delta * delta;
    }
    runningSum += sum;
    yinBuffer[tau] = runningSum > 0 ? (sum * tau) / runningSum : 1;
  }

  // Step 3: Absolute threshold search starting from minTau
  let tauEstimate = -1;
  for (let tau = minTau; tau <= maxTau; tau++) {
    if (yinBuffer[tau] < threshold) {
      while (tau + 1 <= maxTau && yinBuffer[tau + 1] < yinBuffer[tau]) {
        tau++;
      }
      tauEstimate = tau;
      break;
    }
  }

  if (tauEstimate === -1) {
    return { frequency: null, clarity: 0, rms };
  }

  const clarity = Math.max(0, Math.min(1, 1 - yinBuffer[tauEstimate]));

  // Step 4: Parabolic interpolation around tauEstimate
  let betterTau = tauEstimate;
  if (tauEstimate > 1 && tauEstimate < maxTau) {
    const s0 = yinBuffer[tauEstimate - 1];
    const s1 = yinBuffer[tauEstimate];
    const s2 = yinBuffer[tauEstimate + 1];
    const denom = 2 * s1 - s2 - s0;
    if (Math.abs(denom) > 1e-8) {
      betterTau = tauEstimate + (s2 - s0) / (2 * denom);
    }
  }

  const frequency = sampleRate / betterTau;
  if (!Number.isFinite(frequency) || frequency < minFreq || frequency > maxFreq) {
    return { frequency: null, clarity: 0, rms };
  }

  return { frequency, clarity, rms };
}
