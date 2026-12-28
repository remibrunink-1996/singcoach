/**
 * SingCoach YIN Pitch Detection AudioWorkletProcessor.
 * Runs off the main thread for minimal latency and smooth 60fps UI rendering.
 */
class YinPitchProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bufferSize = 2048;
    this.hopSize = 512;
    this.ringBuffer = new Float32Array(this.bufferSize);
    this.writeIndex = 0;
    this.samplesSinceLastHop = 0;
    this.filled = false;

    this.rmsThreshold = 0.012;
    this.yinThreshold = 0.15;
    this.minFreq = 65;
    this.maxFreq = 1150;

    // Reusable analysis arrays to avoid GC pauses in audio thread
    this.frame = new Float32Array(this.bufferSize);
    this.yinBuffer = new Float32Array(this.bufferSize / 2 + 1);

    // Optional latency click-test peak monitoring
    this.clickTestActive = false;

    this.port.onmessage = (event) => {
      const data = event.data;
      if (!data) return;
      if (typeof data.rmsThreshold === 'number') {
        this.rmsThreshold = data.rmsThreshold;
      }
      if (typeof data.yinThreshold === 'number') {
        this.yinThreshold = data.yinThreshold;
      }
      if (typeof data.clickTestActive === 'boolean') {
        this.clickTestActive = data.clickTestActive;
      }
    };
  }

  analyzeFrame() {
    const N = this.bufferSize;
    const half = N >> 1;

    // Unwrap ring buffer into contiguous chronological frame
    let readIdx = this.writeIndex;
    let sumSq = 0;
    for (let i = 0; i < N; i++) {
      const s = this.ringBuffer[readIdx];
      this.frame[i] = s;
      sumSq += s * s;
      readIdx++;
      if (readIdx >= N) readIdx = 0;
    }

    const rms = Math.sqrt(sumSq / N);
    if (rms < this.rmsThreshold) {
      this.port.postMessage({ type: 'pitch', frequency: null, clarity: 0, rms });
      return;
    }

    const minTau = Math.max(2, Math.floor(sampleRate / this.maxFreq));
    const maxTau = Math.min(half - 1, Math.ceil(sampleRate / this.minFreq));

    const yin = this.yinBuffer;
    yin[0] = 1;

    let runningSum = 0;
    for (let tau = 1; tau <= maxTau; tau++) {
      let sum = 0;
      for (let i = 0; i < half; i++) {
        const delta = this.frame[i] - this.frame[i + tau];
        sum += delta * delta;
      }
      runningSum += sum;
      yin[tau] = runningSum > 0 ? (sum * tau) / runningSum : 1;
    }

    let tauEstimate = -1;
    for (let tau = minTau; tau <= maxTau; tau++) {
      if (yin[tau] < this.yinThreshold) {
        while (tau + 1 <= maxTau && yin[tau + 1] < yin[tau]) {
          tau++;
        }
        tauEstimate = tau;
        break;
      }
    }

    if (tauEstimate === -1) {
      this.port.postMessage({ type: 'pitch', frequency: null, clarity: 0, rms });
      return;
    }

    const clarity = Math.max(0, Math.min(1, 1 - yin[tauEstimate]));
    let betterTau = tauEstimate;
    if (tauEstimate > 1 && tauEstimate < maxTau) {
      const s0 = yin[tauEstimate - 1];
      const s1 = yin[tauEstimate];
      const s2 = yin[tauEstimate + 1];
      const denom = 2 * s1 - s2 - s0;
      if (Math.abs(denom) > 1e-8) {
        betterTau = tauEstimate + (s2 - s0) / (2 * denom);
      }
    }

    const frequency = sampleRate / betterTau;
    if (!Number.isFinite(frequency) || frequency < this.minFreq || frequency > this.maxFreq) {
      this.port.postMessage({ type: 'pitch', frequency: null, clarity: 0, rms });
      return;
    }

    this.port.postMessage({ type: 'pitch', frequency, clarity, rms });
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;

    const channel = input[0];
    let blockPeak = 0;

    for (let i = 0; i < channel.length; i++) {
      const s = channel[i];
      const absS = s < 0 ? -s : s;
      if (absS > blockPeak) blockPeak = absS;

      this.ringBuffer[this.writeIndex] = s;
      this.writeIndex++;
      if (this.writeIndex >= this.bufferSize) {
        this.writeIndex = 0;
        this.filled = true;
      }

      this.samplesSinceLastHop++;
      if (this.filled && this.samplesSinceLastHop >= this.hopSize) {
        this.samplesSinceLastHop = 0;
        this.analyzeFrame();
      }
    }

    if (this.clickTestActive && blockPeak > 0.08) {
      this.port.postMessage({
        type: 'peak',
        peak: blockPeak,
        audioTime: currentTime,
      });
    }

    return true;
  }
}

registerProcessor('yin-pitch-processor', YinPitchProcessor);
