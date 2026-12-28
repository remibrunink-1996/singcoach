import { midiToFreq } from './musicTheory';

/**
 * Lightweight, warm Web Audio synthesizer for:
 * - Guide melody (acoustic/electric piano tone with gentle overtone)
 * - Soft accompaniment chords (demo ballad pad/Rhodes feel)
 * - Optional subtle woodblock metronome click
 */
export class SynthPiano {
  private ctx: AudioContext;
  private guideGain: GainNode;
  private chordGain: GainNode;
  private clickGain: GainNode;
  private activeNodes: Set<AudioNode> = new Set();

  constructor(ctx: AudioContext) {
    this.ctx = ctx;

    this.guideGain = ctx.createGain();
    this.guideGain.gain.value = 0.55;
    this.guideGain.connect(ctx.destination);

    this.chordGain = ctx.createGain();
    this.chordGain.gain.value = 0.24;
    this.chordGain.connect(ctx.destination);

    this.clickGain = ctx.createGain();
    this.clickGain.gain.value = 0.28;
    this.clickGain.connect(ctx.destination);
  }

  setGuideVolume(volume: number, enabled: boolean) {
    const target = enabled ? Math.max(0, Math.min(1, volume)) * 0.45 : 0;
    this.guideGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
  }

  setChordsEnabled(enabled: boolean) {
    this.chordGain.gain.setTargetAtTime(enabled ? 0.2 : 0, this.ctx.currentTime, 0.03);
  }

  setClickEnabled(enabled: boolean) {
    this.clickGain.gain.setTargetAtTime(enabled ? 0.25 : 0, this.ctx.currentTime, 0.02);
  }

  /**
   * Schedules a single warm guide-piano note at `when` (AudioContext seconds) for `duration` seconds.
   */
  scheduleGuideNote(midi: number, when: number, duration: number) {
    const startTime = Math.max(this.ctx.currentTime, when);
    const dur = Math.max(0.08, duration);
    const freq = midiToFreq(midi);

    const env = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(4800, freq * 6.5), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(700, freq * 2.2), startTime + Math.min(dur, 0.6));

    // Fundamental (triangle) + warm 2nd harmonic (sine)
    const osc1 = this.ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, startTime);

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, startTime);
    const osc2Gain = this.ctx.createGain();
    osc2Gain.gain.value = 0.22;

    // Piano-like ADSR envelope
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(0.85, startTime + 0.012);
    env.gain.exponentialRampToValueAtTime(0.42, startTime + Math.min(dur * 0.6, 0.28));
    env.gain.setValueAtTime(0.36, startTime + Math.max(0.03, dur - 0.06));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur + 0.16);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(env);
    env.connect(this.guideGain);

    osc1.start(startTime);
    osc2.start(startTime);
    const stopTime = startTime + dur + 0.18;
    osc1.stop(stopTime);
    osc2.stop(stopTime);

    this.activeNodes.add(osc1);
    this.activeNodes.add(osc2);
    osc1.onended = () => {
      this.activeNodes.delete(osc1);
      this.activeNodes.delete(osc2);
      env.disconnect();
      filter.disconnect();
    };
  }

  /**
   * Schedules a warm accompaniment chord for demo/practice mode.
   */
  scheduleChord(midiNotes: number[], when: number, duration: number) {
    const startTime = Math.max(this.ctx.currentTime, when);
    const dur = Math.max(0.2, duration);

    const chordEnv = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1150, startTime);

    chordEnv.gain.setValueAtTime(0.0001, startTime);
    chordEnv.gain.linearRampToValueAtTime(0.55 / Math.max(1, midiNotes.length), startTime + 0.04);
    chordEnv.gain.exponentialRampToValueAtTime(
      0.24 / Math.max(1, midiNotes.length),
      startTime + dur * 0.7,
    );
    chordEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + dur + 0.22);

    filter.connect(chordEnv);
    chordEnv.connect(this.chordGain);

    for (const midi of midiNotes) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(midiToFreq(midi), startTime);
      osc.connect(filter);
      osc.start(startTime);
      osc.stop(startTime + dur + 0.25);
      this.activeNodes.add(osc);
      osc.onended = () => {
        this.activeNodes.delete(osc);
      };
    }
  }

  /**
   * Schedules a soft metronome click (accented on downbeat).
   */
  scheduleClick(when: number, accented: boolean) {
    const startTime = Math.max(this.ctx.currentTime, when);
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(accented ? 1280 : 880, startTime);
    osc.frequency.exponentialRampToValueAtTime(accented ? 760 : 540, startTime + 0.025);

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(accented ? 0.65 : 0.35, startTime + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.035);

    osc.connect(env);
    env.connect(this.clickGain);
    osc.start(startTime);
    osc.stop(startTime + 0.045);
    this.activeNodes.add(osc);
    osc.onended = () => {
      this.activeNodes.delete(osc);
      env.disconnect();
    };
  }

  /**
   * Immediately silences all scheduled synth notes (e.g. on pause or seek).
   */
  stopAll() {
    const now = this.ctx.currentTime;
    for (const node of this.activeNodes) {
      try {
        if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
          (node as OscillatorNode).stop(now);
        }
        node.disconnect();
      } catch {
        // ignore already-stopped nodes
      }
    }
    this.activeNodes.clear();
  }
}
