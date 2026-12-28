import type {
  AudioTrackRole,
  LoopRange,
  MixerSettings,
  SongData,
} from '../types/singcoach';
import { SynthPiano } from './synthPiano';

interface LoadedTrackSlot {
  role: AudioTrackRole;
  url: string;
  element: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  gain: GainNode;
  offsetMs: number;
  duration: number;
}

export interface PlaybackCallbacks {
  onTimeUpdate: (timeSec: number) => void;
  onPlayStateChange: (playing: boolean) => void;
  onSongEnded: () => void;
  onDurationChange: (durationSec: number) => void;
}

/**
 * Unified synchronized playback engine for SingCoach:
 * - Plays Instrumental, Original, and Isolated Vocal HTMLAudioElements in sync
 *   with independent per-track sync offsets (-5000 ms to +5000 ms) and pitch-preserving playback rate.
 * - Instant zero-glitch switching between Instrumental <-> Original.
 * - Drives SynthPiano guide melody, demo chords, and optional metronome click
 *   with rock-solid Web Audio lookahead scheduling, even when no MP3 is loaded.
 */
export class PlaybackEngine {
  private ctx: AudioContext | null = null;
  private synth: SynthPiano | null = null;
  private tracks: Partial<Record<AudioTrackRole, LoadedTrackSlot>> = {};

  private song: SongData | null = null;
  private mixer: MixerSettings;
  private loop: LoopRange = { enabled: false, start: 0, end: 0 };
  private callbacks: PlaybackCallbacks;

  private isPlaying = false;
  private masterTime = 0;
  private totalDuration = 50;
  private lastPerfTime = 0;
  private rafId: number | null = null;

  // Lookahead scheduling cursors
  private scheduledNoteIds = new Set<number>();
  private scheduledChordIds = new Set<number>();
  private lastScheduledBeat = -1;

  constructor(initialMixer: MixerSettings, callbacks: PlaybackCallbacks) {
    this.mixer = { ...initialMixer };
    this.callbacks = callbacks;
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.synth = new SynthPiano(this.ctx);
      this.applyMixerGains();
    }
    return this.ctx;
  }

  setSong(song: SongData) {
    this.song = song;
    this.recomputeDuration();
    this.resetScheduleCursors();
  }

  setLoop(loop: LoopRange) {
    this.loop = { ...loop };
  }

  setMixer(mixer: MixerSettings) {
    const rateChanged = this.mixer.playbackRate !== mixer.playbackRate;
    this.mixer = { ...mixer };

    if (rateChanged) {
      Object.values(this.tracks).forEach((slot) => {
        if (!slot) return;
        this.applyPlaybackRate(slot.element, mixer.playbackRate);
      });
    }

    this.applyMixerGains();
  }

  private applyPlaybackRate(el: HTMLAudioElement, rate: number) {
    el.playbackRate = rate;
    const extended = el as HTMLAudioElement & {
      preservesPitch?: boolean;
      mozPreservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    extended.preservesPitch = true;
    extended.mozPreservesPitch = true;
    extended.webkitPreservesPitch = true;
  }

  private applyMixerGains() {
    const ctx = this.ctx;
    if (!ctx) return;

    const now = ctx.currentTime;
    const hasInstrumental = Boolean(this.tracks.instrumental);
    const hasOriginal = Boolean(this.tracks.original);

    // Choose which main track is audible based on user switch & what's loaded
    const useOriginal =
      this.mixer.primaryMode === 'original' ? hasOriginal : !hasInstrumental && hasOriginal;

    if (this.tracks.instrumental) {
      const target = useOriginal ? 0 : this.mixer.backingVolume;
      this.tracks.instrumental.gain.gain.setTargetAtTime(target, now, 0.025);
    }
    if (this.tracks.original) {
      const target = useOriginal ? this.mixer.backingVolume : 0;
      this.tracks.original.gain.gain.setTargetAtTime(target, now, 0.025);
    }
    if (this.tracks.vocal) {
      // Mute isolated vocal automatically when listening to Original mix so vocals don't double up
      const target = useOriginal ? 0 : this.mixer.vocalVolume;
      this.tracks.vocal.gain.gain.setTargetAtTime(target, now, 0.025);
    }

    if (this.synth) {
      this.synth.setGuideVolume(this.mixer.guideMelodyVolume, this.mixer.guideMelodyEnabled);
      const hasAnyBackingAudio = hasInstrumental || hasOriginal;
      // Play demo chords when demo song has chords & enabled (or no audio file loaded)
      this.synth.setChordsEnabled(this.mixer.chordsEnabled && !hasAnyBackingAudio);
      this.synth.setClickEnabled(this.mixer.metronomeEnabled);
    }
  }

  async loadAudioTrack(role: AudioTrackRole, blob: Blob | null, offsetMs = 0): Promise<void> {
    this.unloadAudioTrack(role);
    if (!blob) {
      this.recomputeDuration();
      this.applyMixerGains();
      return;
    }

    const ctx = this.ensureContext();
    const url = URL.createObjectURL(blob);
    const el = new Audio();
    el.src = url;
    el.preload = 'auto';
    el.crossOrigin = 'anonymous';
    this.applyPlaybackRate(el, this.mixer.playbackRate);

    // Wait for metadata so we know track duration
    const duration = await new Promise<number>((resolve) => {
      const onLoaded = () => {
        cleanup();
        resolve(Number.isFinite(el.duration) ? el.duration : 0);
      };
      const onError = () => {
        cleanup();
        resolve(0);
      };
      const cleanup = () => {
        el.removeEventListener('loadedmetadata', onLoaded);
        el.removeEventListener('error', onError);
      };
      el.addEventListener('loadedmetadata', onLoaded);
      el.addEventListener('error', onError);
      el.load();
    });

    const source = ctx.createMediaElementSource(el);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(ctx.destination);

    this.tracks[role] = {
      role,
      url,
      element: el,
      source,
      gain,
      offsetMs,
      duration,
    };

    this.recomputeDuration();
    this.applyMixerGains();

    if (this.isPlaying) {
      this.syncTrackElement(this.tracks[role]!, true);
    }
  }

  setTrackOffset(role: AudioTrackRole, offsetMs: number) {
    const slot = this.tracks[role];
    if (!slot) return;
    slot.offsetMs = offsetMs;
    this.syncTrackElement(slot, true);
  }

  unloadAudioTrack(role: AudioTrackRole) {
    const slot = this.tracks[role];
    if (!slot) return;
    try {
      slot.element.pause();
      slot.element.src = '';
      slot.source.disconnect();
      slot.gain.disconnect();
      URL.revokeObjectURL(slot.url);
    } catch {
      // ignore cleanup errors
    }
    delete this.tracks[role];
    this.recomputeDuration();
    this.applyMixerGains();
  }

  clearAllAudioTracks() {
    this.unloadAudioTrack('instrumental');
    this.unloadAudioTrack('original');
    this.unloadAudioTrack('vocal');
  }

  hasAnyAudioTrack(): boolean {
    return Boolean(this.tracks.instrumental || this.tracks.original || this.tracks.vocal);
  }

  getDuration(): number {
    return this.totalDuration;
  }

  getCurrentTime(): number {
    return this.masterTime;
  }

  getIsPlaying(): boolean {
    return this.isPlaying;
  }

  private recomputeDuration() {
    let maxDur = 0;

    if (this.song && this.song.notes.length > 0) {
      for (const n of this.song.notes) {
        const end = n.start + n.duration;
        if (end > maxDur) maxDur = end;
      }
      maxDur += 2.5; // trailing room after final note
    }

    if (this.song?.chords) {
      for (const c of this.song.chords) {
        const end = c.start + c.duration;
        if (end > maxDur) maxDur = end;
      }
    }

    if (this.song?.sections && this.song.sections.length > 0) {
      const lastSectionStart = this.song.sections[this.song.sections.length - 1].start;
      if (lastSectionStart + 50 > maxDur) {
        maxDur = lastSectionStart + 50;
      }
    }

    Object.values(this.tracks).forEach((slot) => {
      if (slot && slot.duration > maxDur) {
        maxDur = slot.duration;
      }
    });

    this.totalDuration = Math.max(10, maxDur);
    this.callbacks.onDurationChange(this.totalDuration);
  }

  async play(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    if (this.masterTime >= this.totalDuration - 0.1) {
      this.masterTime = 0;
    }

    if (this.loop.enabled && this.loop.end > this.loop.start) {
      if (this.masterTime < this.loop.start || this.masterTime >= this.loop.end) {
        this.masterTime = this.loop.start;
      }
    }

    this.isPlaying = true;
    this.lastPerfTime = performance.now();
    this.resetScheduleCursors();
    this.applyMixerGains();

    Object.values(this.tracks).forEach((slot) => {
      if (slot) this.syncTrackElement(slot, true);
    });

    this.callbacks.onPlayStateChange(true);
    this.startLoop();
  }

  pause() {
    this.isPlaying = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    Object.values(this.tracks).forEach((slot) => {
      if (slot && !slot.element.paused) {
        slot.element.pause();
      }
    });

    this.synth?.stopAll();
    this.callbacks.onPlayStateChange(false);
  }

  seek(timeSec: number) {
    const clamped = Math.max(0, Math.min(this.totalDuration, timeSec));
    this.masterTime = clamped;
    this.lastPerfTime = performance.now();
    this.synth?.stopAll();
    this.resetScheduleCursors();

    Object.values(this.tracks).forEach((slot) => {
      if (slot) this.syncTrackElement(slot, true);
    });

    this.callbacks.onTimeUpdate(this.masterTime);
  }

  private resetScheduleCursors() {
    this.scheduledNoteIds.clear();
    this.scheduledChordIds.clear();
    if (this.song && this.song.bpm > 0) {
      const beatDuration = 60 / this.song.bpm;
      this.lastScheduledBeat = Math.floor(this.masterTime / beatDuration) - 1;
    } else {
      this.lastScheduledBeat = -1;
    }
  }

  private syncTrackElement(slot: LoadedTrackSlot, forceSeek: boolean) {
    const targetTrackTime = this.masterTime + slot.offsetMs / 1000;

    if (targetTrackTime < 0 || (slot.duration > 0 && targetTrackTime >= slot.duration - 0.05)) {
      if (!slot.element.paused) {
        slot.element.pause();
      }
      return;
    }

    const drift = Math.abs(slot.element.currentTime - targetTrackTime);
    if (forceSeek || drift > 0.065) {
      try {
        slot.element.currentTime = targetTrackTime;
      } catch {
        // ignore before media is seekable
      }
    }

    if (this.isPlaying && slot.element.paused) {
      slot.element.play().catch(() => {
        // autoplay policy handled on user interaction
      });
    }
  }

  private startLoop() {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);

    const tick = (now: number) => {
      if (!this.isPlaying) return;

      const dtSec = Math.min(0.1, Math.max(0, (now - this.lastPerfTime) / 1000));
      this.lastPerfTime = now;
      this.masterTime += dtSec * this.mixer.playbackRate;

      // Handle A-B / Section loop
      if (this.loop.enabled && this.loop.end > this.loop.start + 0.5) {
        if (this.masterTime >= this.loop.end) {
          this.seek(this.loop.start);
          this.rafId = requestAnimationFrame(tick);
          return;
        }
      }

      // Handle end of song
      if (this.masterTime >= this.totalDuration) {
        this.masterTime = this.totalDuration;
        this.callbacks.onTimeUpdate(this.masterTime);
        this.pause();
        this.callbacks.onSongEnded();
        return;
      }

      // Keep audio tracks synced
      Object.values(this.tracks).forEach((slot) => {
        if (slot) this.syncTrackElement(slot, false);
      });

      // Schedule upcoming guide melody notes, demo chords, and metronome clicks
      this.scheduleSynthLookahead();

      this.callbacks.onTimeUpdate(this.masterTime);
      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private scheduleSynthLookahead() {
    if (!this.ctx || !this.synth || !this.song) return;

    const lookaheadSongSec = 0.14 * this.mixer.playbackRate;
    const windowStart = this.masterTime - 0.02;
    const windowEnd = this.masterTime + lookaheadSongSec;
    const audioNow = this.ctx.currentTime;
    const rate = this.mixer.playbackRate;

    // 1. Guide melody piano notes
    if (this.mixer.guideMelodyEnabled) {
      const notes = this.song.notes;
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        if (n.start > windowEnd) break;
        if (n.start >= windowStart && !this.scheduledNoteIds.has(i)) {
          this.scheduledNoteIds.add(i);
          const delaySec = Math.max(0, (n.start - this.masterTime) / rate);
          const scaledDur = n.duration / rate;
          this.synth.scheduleGuideNote(n.midi, audioNow + delaySec, scaledDur);
        }
      }
    }

    // 2. Demo accompaniment chords (when no MP3 backing is loaded)
    if (this.song.chords && this.mixer.chordsEnabled && !this.hasAnyAudioTrack()) {
      for (let i = 0; i < this.song.chords.length; i++) {
        const c = this.song.chords[i];
        if (c.start > windowEnd) break;
        if (c.start >= windowStart && !this.scheduledChordIds.has(i)) {
          this.scheduledChordIds.add(i);
          const delaySec = Math.max(0, (c.start - this.masterTime) / rate);
          this.synth.scheduleChord(c.midiNotes, audioNow + delaySec, c.duration / rate);
        }
      }
    }

    // 3. Optional subtle metronome click
    if (this.mixer.metronomeEnabled && this.song.bpm > 0) {
      const beatSec = 60 / this.song.bpm;
      const maxBeat = Math.floor(windowEnd / beatSec);
      for (let beat = Math.max(0, this.lastScheduledBeat + 1); beat <= maxBeat; beat++) {
        const beatTime = beat * beatSec;
        if (beatTime >= windowStart) {
          const delaySec = Math.max(0, (beatTime - this.masterTime) / rate);
          this.synth.scheduleClick(audioNow + delaySec, beat % 4 === 0);
        }
        this.lastScheduledBeat = beat;
      }
    }
  }

  /**
   * Plays a quick reference note when the user clicks on a note or tests piano volume.
   */
  async previewNote(midi: number) {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    this.synth?.scheduleGuideNote(midi, ctx.currentTime, 0.45);
  }

  destroy() {
    this.pause();
    this.clearAllAudioTracks();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.synth = null;
    }
  }
}
