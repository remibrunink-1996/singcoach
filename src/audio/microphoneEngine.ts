import { detectPitchYIN } from './yin';

export type MicEngineMode = 'idle' | 'worklet' | 'analyser-fallback';

export interface RawPitchReading {
  frequency: number | null;
  clarity: number;
  rms: number;
  timestamp: number;
}

export interface ClickTestResult {
  measuredMs: number | null;
  samples: number[];
  message: string;
}

type PitchCallback = (reading: RawPitchReading) => void;

/**
 * Manages microphone capture via Web Audio API with DSP voice filters explicitly disabled
 * so sustained vocal notes are never suppressed by the browser.
 * Uses AudioWorklet (YIN off-main-thread) with automatic AnalyserNode fallback.
 */
export class MicrophoneEngine {
  private audioCtx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private analyserBuffer: Float32Array<ArrayBuffer> | null = null;
  private rafId: number | null = null;

  private rmsThreshold = 0.012;
  private mode: MicEngineMode = 'idle';
  private onPitch: PitchCallback | null = null;

  // Click-test latency measurement state
  private clickTestActive = false;
  private lastPeakHandler: ((audioTime: number, peak: number) => void) | null = null;

  getMode(): MicEngineMode {
    return this.mode;
  }

  isRunning(): boolean {
    return this.mode !== 'idle' && this.stream !== null;
  }

  getAudioContext(): AudioContext | null {
    return this.audioCtx;
  }

  setRmsThreshold(threshold: number) {
    this.rmsThreshold = threshold;
    if (this.workletNode) {
      this.workletNode.port.postMessage({ rmsThreshold: threshold });
    }
  }

  async listInputDevices(): Promise<MediaDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audioinput');
  }

  async start(
    onPitch: PitchCallback,
    options: { deviceId?: string; rmsThreshold?: number } = {},
  ): Promise<{ mode: MicEngineMode; sampleRate: number }> {
    await this.stop();

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        'Je browser ondersteunt geen microfoontoegang (getUserMedia). Gebruik HTTPS of localhost in een moderne browser.',
      );
    }

    this.onPitch = onPitch;
    if (typeof options.rmsThreshold === 'number') {
      this.rmsThreshold = options.rmsThreshold;
    }

    // Explicitly disable browser speech filters so sustained singing notes stay intact
    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      ...(options.deviceId ? { deviceId: { exact: options.deviceId } } : {}),
    };

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
    });

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.audioCtx = new AudioCtx({ latencyHint: 'interactive' });
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }

    this.sourceNode = this.audioCtx.createMediaStreamSource(this.stream);

    // Prefer AudioWorklet; seamlessly fall back to AnalyserNode if unavailable
    const workletStarted = await this.tryStartWorklet();
    if (!workletStarted) {
      this.startAnalyserFallback();
    }

    return {
      mode: this.mode,
      sampleRate: this.audioCtx.sampleRate,
    };
  }

  private async tryStartWorklet(): Promise<boolean> {
    if (!this.audioCtx || !this.sourceNode || !this.audioCtx.audioWorklet) {
      return false;
    }
    try {
      const workletUrl = new URL(`${import.meta.env.BASE_URL}yin-worklet.js`, window.location.origin);
      await this.audioCtx.audioWorklet.addModule(workletUrl.href);

      const node = new AudioWorkletNode(this.audioCtx, 'yin-pitch-processor', {
        numberOfInputs: 1,
        numberOfOutputs: 0,
        channelCount: 1,
      });

      node.port.postMessage({
        rmsThreshold: this.rmsThreshold,
        yinThreshold: 0.15,
        clickTestActive: this.clickTestActive,
      });

      node.port.onmessage = (event) => {
        const msg = event.data;
        if (!msg) return;
        if (msg.type === 'pitch') {
          this.onPitch?.({
            frequency: msg.frequency,
            clarity: msg.clarity,
            rms: msg.rms,
            timestamp: performance.now(),
          });
        } else if (msg.type === 'peak' && this.lastPeakHandler) {
          this.lastPeakHandler(msg.audioTime, msg.peak);
        }
      };

      this.sourceNode.connect(node);
      this.workletNode = node;
      this.mode = 'worklet';
      return true;
    } catch {
      return false;
    }
  }

  private startAnalyserFallback() {
    if (!this.audioCtx || !this.sourceNode) return;
    const analyser = this.audioCtx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0;

    this.sourceNode.connect(analyser);
    this.analyserNode = analyser;
    this.analyserBuffer = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
    this.mode = 'analyser-fallback';

    const tick = () => {
      if (!this.analyserNode || !this.analyserBuffer || !this.audioCtx) return;
      this.analyserNode.getFloatTimeDomainData(this.analyserBuffer);

      if (this.clickTestActive && this.lastPeakHandler) {
        let peak = 0;
        for (let i = 0; i < this.analyserBuffer.length; i++) {
          const v = Math.abs(this.analyserBuffer[i]);
          if (v > peak) peak = v;
        }
        if (peak > 0.08) {
          this.lastPeakHandler(this.audioCtx.currentTime, peak);
        }
      }

      const res = detectPitchYIN(this.analyserBuffer, this.audioCtx.sampleRate, {
        rmsThreshold: this.rmsThreshold,
        threshold: 0.15,
      });

      this.onPitch?.({
        frequency: res.frequency,
        clarity: res.clarity,
        rms: res.rms,
        timestamp: performance.now(),
      });

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  /**
   * Runs a short 4-click latency calibration test.
   * Plays 4 crisp clicks at 650ms intervals and listens for mic peaks (via speaker loopback or user clapping/tapping along).
   */
  async runClickTest(onBeat?: (beatIndex: number, totalBeats: number) => void): Promise<ClickTestResult> {
    if (!this.audioCtx || !this.isRunning()) {
      return {
        measuredMs: null,
        samples: [],
        message: 'Activeer eerst je microfoon om de klik-test uit te voeren.',
      };
    }

    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }

    const ctx = this.audioCtx;
    const totalBeats = 4;
    const intervalSec = 0.65;
    const startAudioTime = ctx.currentTime + 0.25;
    const clickTimes: number[] = [];

    for (let i = 0; i < totalBeats; i++) {
      const t = startAudioTime + i * intervalSec;
      clickTimes.push(t);
      this.scheduleSharpClick(ctx, t);
    }

    const detectedDeltasMs: number[] = [];
    const matchedBeats = new Set<number>();

    this.clickTestActive = true;
    this.workletNode?.port.postMessage({ clickTestActive: true });

    this.lastPeakHandler = (audioTime: number) => {
      for (let i = 0; i < clickTimes.length; i++) {
        if (matchedBeats.has(i)) continue;
        const deltaMs = (audioTime - clickTimes[i]) * 1000;
        // Accept realistic round-trip / human-tap window: -120ms to +320ms
        if (deltaMs >= -120 && deltaMs <= 320) {
          matchedBeats.add(i);
          detectedDeltasMs.push(Math.round(deltaMs));
          break;
        }
      }
    };

    // Visual beat callbacks
    for (let i = 0; i < totalBeats; i++) {
      const delayMs = Math.max(0, (clickTimes[i] - ctx.currentTime) * 1000);
      window.setTimeout(() => onBeat?.(i + 1, totalBeats), delayMs);
    }

    // Wait until after final click window finishes
    const totalWaitMs = (startAudioTime + totalBeats * intervalSec - ctx.currentTime + 0.35) * 1000;
    await new Promise((resolve) => window.setTimeout(resolve, Math.max(500, totalWaitMs)));

    this.clickTestActive = false;
    this.lastPeakHandler = null;
    this.workletNode?.port.postMessage({ clickTestActive: false });

    if (detectedDeltasMs.length === 0) {
      return {
        measuredMs: null,
        samples: [],
        message:
          'Geen duidelijke tik of terugkoppeling gedetecteerd. Klap zacht mee op elke tik (of houd je koptelefoon even bij de microfoon) en probeer opnieuw.',
      };
    }

    const sorted = [...detectedDeltasMs].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const clamped = Math.max(-300, Math.min(300, median));

    return {
      measuredMs: clamped,
      samples: detectedDeltasMs,
      message: `${detectedDeltasMs.length} van ${totalBeats} tikken gemeten (mediaan ${clamped > 0 ? '+' : ''}${clamped} ms).`,
    };
  }

  private scheduleSharpClick(ctx: AudioContext, time: number) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1600, time);
    osc.frequency.exponentialRampToValueAtTime(520, time + 0.025);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.65, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.04);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.05);
  }

  async stop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.clickTestActive = false;
    this.lastPeakHandler = null;

    if (this.workletNode) {
      try {
        this.workletNode.disconnect();
      } catch {
        // ignore
      }
      this.workletNode = null;
    }

    if (this.analyserNode) {
      try {
        this.analyserNode.disconnect();
      } catch {
        // ignore
      }
      this.analyserNode = null;
    }

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // ignore
      }
      this.sourceNode = null;
    }

    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }

    if (this.audioCtx) {
      try {
        await this.audioCtx.close();
      } catch {
        // ignore
      }
      this.audioCtx = null;
    }

    this.analyserBuffer = null;
    this.mode = 'idle';
  }
}
