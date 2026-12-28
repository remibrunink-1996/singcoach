import { freqToMidi } from './musicTheory';
import { computeRMS, detectPitchYIN } from './yin';
import type { SongData, SongNote, SongSection } from '../types/singcoach';

export interface ExtractionProgress {
  percent: number;
  stage: string;
}

/**
 * Decodes an uploaded vocal audio Blob locally in the browser and extracts
 * SingCoach target notes ({ start, duration, midi }) using offline YIN pitch detection.
 * Runs completely client-side with zero uploads to any server.
 */
export async function extractMelodyFromAudioBlob(
  blob: Blob,
  title: string,
  bpm = 72,
  onProgress?: (progress: ExtractionProgress) => void,
): Promise<SongData> {
  onProgress?.({ percent: 5, stage: 'Audio decoderen in browser…' });

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();

  let audioBuffer: AudioBuffer;
  try {
    const arrayBuffer = await blob.arrayBuffer();
    audioBuffer = await ctx.decodeAudioData(arrayBuffer);
  } finally {
    ctx.close().catch(() => {});
  }

  onProgress?.({ percent: 15, stage: 'Signaal voorbereiden (mono 16 kHz)…' });

  // Mix down to mono and downsample to 16 kHz for fast, accurate vocal YIN analysis
  const targetSampleRate = 16000;
  const mono = downsampleToMono(audioBuffer, targetSampleRate);

  const frameSize = 512; // 32 ms window at 16 kHz (resolves down to ~62 Hz)
  const hopSize = 256; // 16 ms hop
  const totalFrames = Math.max(0, Math.floor((mono.length - frameSize) / hopSize));

  if (totalFrames === 0) {
    throw new Error('Het audiobestand is te kort om een melodie uit te halen.');
  }

  // First pass: quick RMS profile to determine an adaptive vocal gate
  const frameRms = new Float32Array(totalFrames);
  const frameBuf = new Float32Array(frameSize);
  for (let i = 0; i < totalFrames; i++) {
    const offset = i * hopSize;
    frameBuf.set(mono.subarray(offset, offset + frameSize));
    frameRms[i] = computeRMS(frameBuf);
  }

  const sortedRms = Float32Array.from(frameRms).sort();
  const p95Rms = sortedRms[Math.floor(sortedRms.length * 0.95)] ?? 0.05;
  const adaptiveGate = Math.max(0.012, Math.min(0.045, p95Rms * 0.14));

  // Second pass: YIN pitch detection across frames, yielding periodically to keep UI responsive
  const rawMidi = new Float32Array(totalFrames);
  rawMidi.fill(Number.NaN);

  const chunkSize = 350;
  for (let i = 0; i < totalFrames; i++) {
    if (frameRms[i] >= adaptiveGate) {
      const offset = i * hopSize;
      frameBuf.set(mono.subarray(offset, offset + frameSize));
      const res = detectPitchYIN(frameBuf, targetSampleRate, {
        rmsThreshold: adaptiveGate,
        threshold: 0.16,
        minFreq: 80, // E2
        maxFreq: 1050, // C6
      });
      if (res.frequency !== null && res.clarity >= 0.72) {
        rawMidi[i] = freqToMidi(res.frequency);
      }
    }

    if (i % chunkSize === 0) {
      const pct = 20 + Math.round((i / totalFrames) * 70);
      onProgress?.({ percent: pct, stage: 'Toonhoogtes analyseren met YIN…' });
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    }
  }

  onProgress?.({ percent: 94, stage: 'Noten opschonen en groeperen…' });

  // 5-frame median smoothing to suppress brief octave jumps and vibrato spikes
  const smoothedMidi = medianSmoothArray(rawMidi, 5);

  // Quantize to semitone integers and segment into clean singing notes
  const hopSec = hopSize / targetSampleRate;
  const notes = segmentFramesToNotes(smoothedMidi, hopSec);

  if (notes.length === 0) {
    throw new Error(
      'Geen duidelijke zangnoten gedetecteerd. Gebruik bij voorkeur een los zangspoor (isolated vocal) zonder harde begeleiding.',
    );
  }

  const sections = detectPhraseSections(notes);
  onProgress?.({ percent: 100, stage: `${notes.length} doelnoten gevonden!` });

  return {
    title: title.replace(/\.(mp3|wav|m4a|ogg|flac)$/i, '').trim() || 'Geëxtraheerde melodie',
    bpm,
    offsetMs: 0,
    sections,
    notes,
    isDemo: false,
  };
}

function downsampleToMono(buffer: AudioBuffer, targetRate: number): Float32Array {
  const numChannels = buffer.numberOfChannels;
  const srcRate = buffer.sampleRate;
  const srcLen = buffer.length;

  const ch0 = buffer.getChannelData(0);
  const ch1 = numChannels > 1 ? buffer.getChannelData(1) : null;

  if (srcRate <= targetRate) {
    const out = new Float32Array(srcLen);
    if (ch1) {
      for (let i = 0; i < srcLen; i++) out[i] = (ch0[i] + ch1[i]) * 0.5;
    } else {
      out.set(ch0);
    }
    return out;
  }

  const ratio = srcRate / targetRate;
  const outLen = Math.floor(srcLen / ratio);
  const out = new Float32Array(outLen);

  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(srcLen, Math.floor((i + 1) * ratio));
    let sum = 0;
    const count = Math.max(1, end - start);
    if (ch1) {
      for (let j = start; j < end; j++) {
        sum += (ch0[j] + ch1[j]) * 0.5;
      }
    } else {
      for (let j = start; j < end; j++) {
        sum += ch0[j];
      }
    }
    out[i] = sum / count;
  }

  return out;
}

function medianSmoothArray(arr: Float32Array, windowSize: number): Float32Array {
  const half = Math.floor(windowSize / 2);
  const out = new Float32Array(arr.length);
  out.fill(Number.NaN);

  const vals: number[] = [];
  for (let i = 0; i < arr.length; i++) {
    if (Number.isNaN(arr[i])) continue;
    vals.length = 0;
    const lo = Math.max(0, i - half);
    const hi = Math.min(arr.length - 1, i + half);
    for (let j = lo; j <= hi; j++) {
      if (!Number.isNaN(arr[j])) vals.push(arr[j]);
    }
    if (vals.length >= 2) {
      vals.sort((a, b) => a - b);
      out[i] = vals[Math.floor(vals.length / 2)];
    }
  }
  return out;
}

function segmentFramesToNotes(smoothedMidi: Float32Array, hopSec: number): SongNote[] {
  const quantized = new Int16Array(smoothedMidi.length);
  for (let i = 0; i < smoothedMidi.length; i++) {
    quantized[i] = Number.isNaN(smoothedMidi[i]) ? -1 : Math.round(smoothedMidi[i]);
  }

  // Bridge tiny 1–2 frame unvoiced gaps if surrounding pitch matches
  for (let i = 1; i < quantized.length - 2; i++) {
    if (quantized[i] === -1 && quantized[i - 1] !== -1) {
      if (quantized[i + 1] === quantized[i - 1]) {
        quantized[i] = quantized[i - 1];
      } else if (quantized[i + 1] === -1 && quantized[i + 2] === quantized[i - 1]) {
        quantized[i] = quantized[i - 1];
        quantized[i + 1] = quantized[i - 1];
      }
    }
  }

  const rawNotes: SongNote[] = [];
  let curMidi = -1;
  let startIdx = 0;

  const flush = (endIdx: number) => {
    if (curMidi === -1) return;
    const duration = (endIdx - startIdx) * hopSec;
    if (duration >= 0.095) {
      rawNotes.push({
        start: Number((startIdx * hopSec).toFixed(3)),
        duration: Number(duration.toFixed(3)),
        midi: curMidi,
      });
    }
  };

  for (let i = 0; i < quantized.length; i++) {
    const m = quantized[i];
    if (m !== curMidi) {
      flush(i);
      curMidi = m;
      startIdx = i;
    }
  }
  flush(quantized.length);

  // Merge adjacent identical-pitch notes separated by tiny breath/consonant gaps (< 70 ms)
  const merged: SongNote[] = [];
  for (const n of rawNotes) {
    const prev = merged[merged.length - 1];
    if (prev && prev.midi === n.midi && n.start - (prev.start + prev.duration) < 0.07) {
      prev.duration = Number((n.start + n.duration - prev.start).toFixed(3));
    } else {
      merged.push({ ...n });
    }
  }

  return merged;
}

function detectPhraseSections(notes: SongNote[]): SongSection[] {
  if (notes.length === 0) return [{ name: 'Start', start: 0 }];

  const sections: SongSection[] = [{ name: 'Intro', start: 0 }];
  if (notes[0].start > 2.5) {
    sections.push({
      name: 'Couplet 1',
      start: Math.max(0, Number((notes[0].start - 0.5).toFixed(2))),
    });
  } else {
    sections[0] = { name: 'Couplet 1', start: 0 };
  }

  let part = 2;
  for (let i = 1; i < notes.length; i++) {
    const gap = notes[i].start - (notes[i - 1].start + notes[i - 1].duration);
    const lastStart = sections[sections.length - 1].start;
    if (gap >= 4.2 && notes[i].start - lastStart >= 15 && part <= 8) {
      sections.push({
        name: `Deel ${part}`,
        start: Math.max(0, Number((notes[i].start - 0.5).toFixed(2))),
      });
      part++;
    }
  }

  return sections;
}
