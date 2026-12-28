import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MicrophoneEngine,
  type ClickTestResult,
  type MicEngineMode,
  type RawPitchReading,
} from './audio/microphoneEngine';
import {
  computeTargetDeviation,
  findActiveNote,
  findActiveSection,
  freqToMidi,
  midiToNoteName,
} from './audio/musicTheory';
import { PitchSmoother } from './audio/pitchSmoother';
import { PlaybackEngine } from './audio/playbackEngine';
import {
  extractMelodyFromAudioBlob,
  type ExtractionProgress,
} from './audio/vocalToNotes';
import { CalibrationModal } from './components/CalibrationModal';
import { LyricsStage } from './components/LyricsStage';
import { PitchLaneCanvas, type PitchTrailPoint } from './components/PitchLaneCanvas';
import { SessionSummaryModal } from './components/SessionSummaryModal';
import { SongPackModal } from './components/SongPackModal';
import { TopStatusBar } from './components/TopStatusBar';
import { TransportMixerDock } from './components/TransportMixerDock';
import { DEMO_LYRICS, DEMO_SONG } from './data/demoSong';
import { parseSongJson } from './parsers/jsonSongSchema';
import { buildLyricLinesFromNotes, parseLrc } from './parsers/lrcParser';
import {
  buildSongDataFromMidi,
  parseMidiBuffer,
  type ParsedMidiFile,
} from './parsers/midiParser';
import {
  clearStoredSongPack,
  loadActiveSourceMode,
  loadCalibrationSettings,
  loadMixerSettings,
  loadStoredSongPack,
  saveActiveSourceMode,
  saveCalibrationSettings,
  saveMixerSettings,
  saveStoredSongPack,
} from './storage/songPackDb';
import {
  TOLERANCE_CENTS,
  type AudioTrackRole,
  type CalibrationSettings,
  type LivePitchFrame,
  type LoopRange,
  type LyricLine,
  type MidiTrackSummary,
  type MixerSettings,
  type PitchJudgement,
  type SectionStats,
  type SessionScore,
  type SongData,
  type SongSection,
  type StoredSongPack,
} from './types/singcoach';

interface MutableScoreAccumulator {
  inTune: number;
  close: number;
  off: number;
  centsSum: number;
  centsCount: number;
  bySection: Map<number, { inTune: number; close: number; off: number }>;
}

function createEmptyAccumulator(): MutableScoreAccumulator {
  return {
    inTune: 0,
    close: 0,
    off: 0,
    centsSum: 0,
    centsCount: 0,
    bySection: new Map(),
  };
}

function buildScoreSnapshot(
  acc: MutableScoreAccumulator,
  sections: SongSection[],
): SessionScore {
  const total = acc.inTune + acc.close + acc.off;
  // Weighted accuracy: in-tune = 100%, close = 45%, off = 0%
  const weighted = acc.inTune + acc.close * 0.45;
  const accuracyPct = total > 0 ? Math.round((weighted / total) * 100) : 0;
  const averageCentsBias = acc.centsCount > 0 ? acc.centsSum / acc.centsCount : 0;

  const sectionStats: SectionStats[] = sections.map((sec, idx) => {
    const s = acc.bySection.get(idx) ?? { inTune: 0, close: 0, off: 0 };
    const sTotal = s.inTune + s.close + s.off;
    const sWeighted = s.inTune + s.close * 0.45;
    return {
      name: sec.name,
      start: sec.start,
      inTuneFrames: s.inTune,
      closeFrames: s.close,
      offFrames: s.off,
      totalScoredFrames: sTotal,
      accuracyPct: sTotal > 0 ? Math.round((sWeighted / sTotal) * 100) : null,
    };
  });

  return {
    inTuneFrames: acc.inTune,
    closeFrames: acc.close,
    offFrames: acc.off,
    totalScoredFrames: total,
    accuracyPct,
    averageCentsBias,
    sections: sectionStats,
  };
}

export function App() {
  // Persisted user preferences
  const [calibration, setCalibration] = useState<CalibrationSettings>(() =>
    loadCalibrationSettings(),
  );
  const [mixer, setMixer] = useState<MixerSettings>(() => loadMixerSettings());
  const [sourceMode, setSourceMode] = useState<'demo' | 'custom'>(() =>
    loadActiveSourceMode(),
  );

  // Song pack state (IndexedDB)
  const [storedPack, setStoredPack] = useState<StoredSongPack | null>(null);
  const [parsedMidi, setParsedMidi] = useState<ParsedMidiFile | null>(null);
  const [midiTracks, setMidiTracks] = useState<MidiTrackSummary[]>([]);

  // Playback UI state
  const [isPlaying, setIsPlaying] = useState(false);
  const [uiTime, setUiTime] = useState(0);
  const [duration, setDuration] = useState(50);
  const [loop, setLoop] = useState<LoopRange>({ enabled: false, start: 0, end: 0 });

  // Microphone UI state
  const [micActive, setMicActive] = useState(false);
  const [micMode, setMicMode] = useState<MicEngineMode>('idle');
  const [micError, setMicError] = useState<string | null>(null);
  const [micDevices, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [uiLivePitch, setUiLivePitch] = useState<LivePitchFrame | null>(null);

  // Modals
  const [calibrationOpen, setCalibrationOpen] = useState(false);
  const [songPackOpen, setSongPackOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);

  // Scoring
  const scoreAccRef = useRef<MutableScoreAccumulator>(createEmptyAccumulator());
  const [sessionScore, setSessionScore] = useState<SessionScore>(() =>
    buildScoreSnapshot(createEmptyAccumulator(), DEMO_SONG.sections),
  );

  // High-frequency mutable refs for 60fps canvas without React re-render pressure
  const currentTimeRef = useRef(0);
  const isPlayingRef = useRef(false);
  const livePitchRef = useRef<LivePitchFrame | null>(null);
  const pitchTrailRef = useRef<PitchTrailPoint[]>([]);
  const calibrationRef = useRef(calibration);

  const lastUiTimeUpdateRef = useRef(0);
  const lastUiPitchUpdateRef = useRef(0);

  // Core audio engines
  const playbackRef = useRef<PlaybackEngine | null>(null);
  const micEngineRef = useRef<MicrophoneEngine | null>(null);
  const smootherRef = useRef<PitchSmoother>(new PitchSmoother(calibration.smoothingFrames));

  // Derive active song (Demo vs Custom MIDI / Extracted / JSON)
  const activeSong: SongData = useMemo(() => {
    if (sourceMode === 'custom' && storedPack) {
      let base: SongData;
      if (storedPack.midiFile && parsedMidi) {
        base = buildSongDataFromMidi(
          parsedMidi,
          storedPack.midiFile.selectedTrackIndex,
          storedPack.midiFile.offsetMs,
        );
      } else if (storedPack.jsonSong) {
        base = { ...storedPack.jsonSong, isDemo: false };
      } else {
        const fallbackTitle =
          storedPack.instrumental?.fileName ||
          storedPack.original?.fileName ||
          storedPack.vocal?.fileName ||
          'Eigen nummerpakket (laad audio en doelnoten)';
        base = {
          title: fallbackTitle.replace(/\.(mp3|wav|m4a)$/i, ''),
          bpm: 72,
          offsetMs: 0,
          sections: [{ name: 'Start', start: 0 }],
          notes: [],
          isDemo: false,
        };
      }

      return {
        ...base,
        title: storedPack.title?.trim() ? storedPack.title.trim() : base.title,
        bpm: storedPack.customBpm ?? base.bpm,
        sections:
          storedPack.customSections && storedPack.customSections.length > 0
            ? storedPack.customSections
            : base.sections,
      };
    }
    return DEMO_SONG;
  }, [sourceMode, storedPack, parsedMidi]);

  const activeSongRef = useRef(activeSong);

  // Derive synchronized lyric lines
  const lyricLines: LyricLine[] = useMemo(() => {
    if (sourceMode === 'demo') return DEMO_LYRICS;
    if (storedPack?.lrcFile) {
      return parseLrc(storedPack.lrcFile.content, storedPack.lrcFile.offsetMs);
    }
    return buildLyricLinesFromNotes(activeSong.notes);
  }, [sourceMode, storedPack, activeSong.notes]);

  const activeSection = useMemo(
    () => findActiveSection(activeSong.sections, uiTime),
    [activeSong.sections, uiTime],
  );

  const resetSessionScore = useCallback((sections: SongSection[]) => {
    scoreAccRef.current = createEmptyAccumulator();
    pitchTrailRef.current = [];
    setSessionScore(buildScoreSnapshot(scoreAccRef.current, sections));
  }, []);

  // Initialize PlaybackEngine once
  useEffect(() => {
    const engine = new PlaybackEngine(mixer, {
      onTimeUpdate: (timeSec) => {
        currentTimeRef.current = timeSec;
        const now = performance.now();
        if (now - lastUiTimeUpdateRef.current >= 50 || !isPlayingRef.current) {
          lastUiTimeUpdateRef.current = now;
          setUiTime(timeSec);
        }
      },
      onPlayStateChange: (playing) => {
        isPlayingRef.current = playing;
        setIsPlaying(playing);
      },
      onSongEnded: () => {
        if (scoreAccRef.current.inTune + scoreAccRef.current.close + scoreAccRef.current.off > 10) {
          setSummaryOpen(true);
        }
      },
      onDurationChange: (dur) => {
        setDuration(dur);
      },
    });
    playbackRef.current = engine;
    micEngineRef.current = new MicrophoneEngine();

    return () => {
      engine.destroy();
      micEngineRef.current?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Hydrate stored custom song pack from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const pack = await loadStoredSongPack();
      if (cancelled) return;
      if (pack) {
        setStoredPack(pack);
        if (pack.midiFile) {
          try {
            const buf = await pack.midiFile.blob.arrayBuffer();
            const parsed = parseMidiBuffer(buf, pack.midiFile.fileName);
            if (!cancelled) {
              setParsedMidi(parsed);
              setMidiTracks(parsed.tracks);
            }
          } catch {
            // ignore corrupted MIDI blob
          }
        }
      } else if (sourceMode === 'custom') {
        setSourceMode('demo');
        saveActiveSourceMode('demo');
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep PlaybackEngine & ref in sync with activeSong
  useEffect(() => {
    activeSongRef.current = activeSong;
    const engine = playbackRef.current;
    if (!engine) return;
    engine.setSong(activeSong);
    resetSessionScore(activeSong.sections);
  }, [activeSong, resetSessionScore]);

  const instrumentalBlob = storedPack?.instrumental?.blob ?? null;
  const originalBlob = storedPack?.original?.blob ?? null;
  const vocalBlob = storedPack?.vocal?.blob ?? null;
  const storedPackOffsetsRef = useRef({
    instrumental: 0,
    original: 0,
    vocal: 0,
  });

  useEffect(() => {
    storedPackOffsetsRef.current = {
      instrumental: storedPack?.instrumental?.offsetMs ?? 0,
      original: storedPack?.original?.offsetMs ?? 0,
      vocal: storedPack?.vocal?.offsetMs ?? 0,
    };
  }, [
    storedPack?.instrumental?.offsetMs,
    storedPack?.original?.offsetMs,
    storedPack?.vocal?.offsetMs,
  ]);

  // Keep PlaybackEngine audio tracks synced with sourceMode & uploaded audio blobs
  useEffect(() => {
    const engine = playbackRef.current;
    if (!engine) return;

    let cancelled = false;
    (async () => {
      if (sourceMode === 'demo') {
        engine.clearAllAudioTracks();
        return;
      }

      const entries: Array<[AudioTrackRole, Blob | null]> = [
        ['instrumental', instrumentalBlob],
        ['original', originalBlob],
        ['vocal', vocalBlob],
      ];
      for (const [role, blob] of entries) {
        if (cancelled) return;
        await engine.loadAudioTrack(role, blob, storedPackOffsetsRef.current[role]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [sourceMode, instrumentalBlob, originalBlob, vocalBlob]);

  // Keep PlaybackEngine mixer & loop synced
  useEffect(() => {
    playbackRef.current?.setMixer(mixer);
    saveMixerSettings(mixer);
  }, [mixer]);

  useEffect(() => {
    playbackRef.current?.setLoop(loop);
  }, [loop]);

  // Persist calibration & push updates to ref/smoother/mic
  useEffect(() => {
    calibrationRef.current = calibration;
    saveCalibrationSettings(calibration);
    smootherRef.current.setWindowSize(calibration.smoothingFrames);
    micEngineRef.current?.setRmsThreshold(calibration.rmsThreshold);
  }, [calibration]);

  // Process incoming YIN pitch readings from MicrophoneEngine
  const handlePitchReading = useCallback((reading: RawPitchReading) => {
    const cal = calibrationRef.current;
    const song = activeSongRef.current;
    const compensatedSongTime = Math.max(0, currentTimeRef.current - cal.latencyMs / 1000);

    const rawMidi = reading.frequency ? freqToMidi(reading.frequency) : null;
    const smoothedMidi = smootherRef.current.push(rawMidi);

    const activeNote = findActiveNote(song.notes, compensatedSongTime);

    let displayMidiFloat: number | null = smoothedMidi;
    let octaveShift = 0;
    let centsFromTarget: number | null = null;
    let direction: 'up' | 'down' | null = null;
    let judgement: PitchJudgement = 'unvoiced';

    if (smoothedMidi !== null && activeNote) {
      const dev = computeTargetDeviation(smoothedMidi, activeNote.midi, cal.octaveTolerance);
      centsFromTarget = dev.cents;
      displayMidiFloat = dev.displayMidiFloat;
      octaveShift = dev.octaveShift;

      const absCents = Math.abs(dev.cents);
      const tol = TOLERANCE_CENTS[cal.tolerancePreset];
      if (absCents <= tol) {
        judgement = 'in-tune';
      } else if (absCents <= 75) {
        judgement = 'close';
        direction = dev.cents < 0 ? 'up' : 'down';
      } else {
        judgement = 'off';
        direction = dev.cents < 0 ? 'up' : 'down';
      }

      // Accumulate accuracy stats while playing
      if (isPlayingRef.current) {
        const acc = scoreAccRef.current;
        if (judgement === 'in-tune') acc.inTune++;
        else if (judgement === 'close') acc.close++;
        else acc.off++;

        acc.centsSum += dev.cents;
        acc.centsCount++;

        // Per-section accumulator
        let secIdx = 0;
        for (let i = 0; i < song.sections.length; i++) {
          if (song.sections[i].start <= compensatedSongTime + 0.05) {
            secIdx = i;
          } else {
            break;
          }
        }
        const entry = acc.bySection.get(secIdx) ?? { inTune: 0, close: 0, off: 0 };
        if (judgement === 'in-tune') entry.inTune++;
        else if (judgement === 'close') entry.close++;
        else entry.off++;
        acc.bySection.set(secIdx, entry);
      }
    }

    const frame: LivePitchFrame = {
      timestamp: reading.timestamp,
      songTime: compensatedSongTime,
      frequency: reading.frequency,
      midiFloat: smoothedMidi,
      displayMidiFloat,
      octaveShift,
      noteName: smoothedMidi !== null ? midiToNoteName(smoothedMidi) : null,
      centsFromTarget,
      targetMidi: activeNote?.midi ?? null,
      direction,
      judgement,
      rms: reading.rms,
      clarity: reading.clarity,
    };

    livePitchRef.current = frame;

    // Append to rolling vocal pitch trail while playing
    if (isPlayingRef.current && displayMidiFloat !== null) {
      const trail = pitchTrailRef.current;
      trail.push({
        songTime: compensatedSongTime,
        midiFloat: displayMidiFloat,
        judgement,
      });
      // Keep last ~5 seconds of trail points
      const cutoff = compensatedSongTime - 5;
      while (trail.length > 0 && trail[0].songTime < cutoff) {
        trail.shift();
      }
    }

    // Throttled React HUD update (~16fps)
    const now = performance.now();
    if (now - lastUiPitchUpdateRef.current >= 62) {
      lastUiPitchUpdateRef.current = now;
      setUiLivePitch(frame);
      if (isPlayingRef.current) {
        setSessionScore(buildScoreSnapshot(scoreAccRef.current, song.sections));
      }
    }
  }, []);

  const startMicrophone = useCallback(
    async (overrideDeviceId?: string) => {
      const engine = micEngineRef.current;
      if (!engine) return;
      setMicError(null);
      smootherRef.current.reset();

      try {
        const deviceId = overrideDeviceId ?? calibrationRef.current.selectedMicDeviceId;
        const result = await engine.start(handlePitchReading, {
          deviceId: deviceId || undefined,
          rmsThreshold: calibrationRef.current.rmsThreshold,
        });
        setMicActive(true);
        setMicMode(result.mode);
        const devices = await engine.listInputDevices();
        setMicDevices(devices);
      } catch (err) {
        setMicActive(false);
        setMicMode('idle');
        setMicError(
          err instanceof Error
            ? err.message
            : 'Microfoontoegang geweigerd of niet beschikbaar.',
        );
      }
    },
    [handlePitchReading],
  );

  const stopMicrophone = useCallback(async () => {
    await micEngineRef.current?.stop();
    setMicActive(false);
    setMicMode('idle');
    livePitchRef.current = null;
    setUiLivePitch(null);
  }, []);

  const handleToggleMic = useCallback(() => {
    if (micActive) {
      stopMicrophone();
    } else {
      startMicrophone();
    }
  }, [micActive, startMicrophone, stopMicrophone]);

  const handleSelectMicDevice = useCallback(
    (deviceId: string) => {
      setCalibration((prev) => ({ ...prev, selectedMicDeviceId: deviceId }));
      if (micActive) {
        startMicrophone(deviceId);
      }
    },
    [micActive, startMicrophone],
  );

  const handleRunClickTest = useCallback(
    async (onBeat: (beat: number, total: number) => void): Promise<ClickTestResult> => {
      if (!micEngineRef.current) {
        return { measuredMs: null, samples: [], message: 'Microfoon niet beschikbaar.' };
      }
      playbackRef.current?.pause();
      return micEngineRef.current.runClickTest(onBeat);
    },
    [],
  );

  // Transport actions
  const handleTogglePlay = useCallback(() => {
    const engine = playbackRef.current;
    if (!engine) return;
    if (engine.getIsPlaying()) {
      engine.pause();
    } else {
      engine.play();
    }
  }, []);

  const handleSeek = useCallback((timeSec: number) => {
    playbackRef.current?.seek(timeSec);
    // Prune future trail points when seeking backwards
    pitchTrailRef.current = pitchTrailRef.current.filter((p) => p.songTime <= timeSec);
    setUiTime(timeSec);
  }, []);

  const handleRestart = useCallback(() => {
    const startTarget = loop.enabled ? loop.start : 0;
    if (!loop.enabled) {
      resetSessionScore(activeSong.sections);
    } else {
      pitchTrailRef.current = [];
    }
    playbackRef.current?.seek(startTarget);
    setUiTime(startTarget);
  }, [loop, activeSong.sections, resetSessionScore]);

  const handleStepBack = useCallback(() => {
    handleSeek(Math.max(0, currentTimeRef.current - 5));
  }, [handleSeek]);

  const handleJumpToSection = useCallback(
    (section: SongSection) => {
      handleSeek(section.start);
    },
    [handleSeek],
  );

  const handleToggleSectionLoop = useCallback(
    (section: SongSection, nextSectionStart: number) => {
      const isSame =
        loop.enabled &&
        Math.abs(loop.start - section.start) < 0.2 &&
        Math.abs(loop.end - nextSectionStart) < 0.2;

      if (isSame) {
        setLoop({ enabled: false, start: 0, end: 0 });
      } else {
        setLoop({
          enabled: true,
          start: section.start,
          end: Math.max(section.start + 1, nextSectionStart),
          label: section.name,
        });
        handleSeek(section.start);
      }
    },
    [loop, handleSeek],
  );

  // Keyboard shortcuts (Space = Play/Pause, Arrows = Seek, R = Restart)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        handleStepBack();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        handleSeek(Math.min(duration, currentTimeRef.current + 5));
      } else if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        handleRestart();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay, handleStepBack, handleSeek, handleRestart, duration]);

  // IndexedDB Song Pack Mutators
  const persistPack = useCallback(async (nextPack: StoredSongPack) => {
    setStoredPack(nextPack);
    await saveStoredSongPack(nextPack);
  }, []);

  const ensurePackBase = useCallback((): StoredSongPack => {
    return (
      storedPack ?? {
        id: 'custom-pack',
        updatedAt: Date.now(),
      }
    );
  }, [storedPack]);

  const handleSwitchSourceMode = useCallback((mode: 'demo' | 'custom') => {
    playbackRef.current?.pause();
    playbackRef.current?.seek(0);
    setLoop({ enabled: false, start: 0, end: 0 });
    setSourceMode(mode);
    saveActiveSourceMode(mode);
  }, []);

  const handleUploadAudio = useCallback(
    async (role: AudioTrackRole, file: File) => {
      const base = ensurePackBase();
      const nextPack: StoredSongPack = {
        ...base,
        [role]: {
          role,
          fileName: file.name,
          mimeType: file.type || 'audio/mpeg',
          size: file.size,
          blob: file,
          offsetMs: base[role]?.offsetMs ?? 0,
        },
      };
      await persistPack(nextPack);
      if (sourceMode !== 'custom') {
        setSourceMode('custom');
        saveActiveSourceMode('custom');
      }
    },
    [ensurePackBase, persistPack, sourceMode],
  );

  const handleDeleteAudio = useCallback(
    async (role: AudioTrackRole) => {
      if (!storedPack) return;
      const nextPack = { ...storedPack };
      delete nextPack[role];
      await persistPack(nextPack);
      playbackRef.current?.unloadAudioTrack(role);
    },
    [storedPack, persistPack],
  );

  const handleUpdateAudioOffset = useCallback(
    (role: AudioTrackRole, offsetMs: number) => {
      if (!storedPack || !storedPack[role]) return;
      const nextPack: StoredSongPack = {
        ...storedPack,
        [role]: {
          ...storedPack[role]!,
          offsetMs,
        },
      };
      setStoredPack(nextPack);
      saveStoredSongPack(nextPack).catch(() => {});
      playbackRef.current?.setTrackOffset(role, offsetMs);
    },
    [storedPack],
  );

  const handleUploadMidi = useCallback(
    async (file: File) => {
      const buffer = await file.arrayBuffer();
      const parsed = parseMidiBuffer(buffer, file.name);
      if (parsed.tracks.length === 0) {
        throw new Error('Dit MIDI-bestand bevat geen noten.');
      }

      setParsedMidi(parsed);
      setMidiTracks(parsed.tracks);

      const base = ensurePackBase();
      const nextPack: StoredSongPack = {
        ...base,
        midiFile: {
          fileName: file.name,
          size: file.size,
          blob: file,
          selectedTrackIndex: parsed.defaultTrackIndex,
          offsetMs: 0,
        },
      };
      await persistPack(nextPack);
      if (sourceMode !== 'custom') {
        setSourceMode('custom');
        saveActiveSourceMode('custom');
      }
    },
    [ensurePackBase, persistPack, sourceMode],
  );

  const handleDeleteMidi = useCallback(async () => {
    if (!storedPack) return;
    const nextPack = { ...storedPack };
    delete nextPack.midiFile;
    setParsedMidi(null);
    setMidiTracks([]);
    await persistPack(nextPack);
  }, [storedPack, persistPack]);

  const handleSelectMidiTrack = useCallback(
    (trackIndex: number) => {
      if (!storedPack?.midiFile) return;
      const nextPack: StoredSongPack = {
        ...storedPack,
        midiFile: {
          ...storedPack.midiFile,
          selectedTrackIndex: trackIndex,
        },
      };
      setStoredPack(nextPack);
      saveStoredSongPack(nextPack).catch(() => {});
    },
    [storedPack],
  );

  const handleUpdateMidiOffset = useCallback(
    (offsetMs: number) => {
      if (!storedPack?.midiFile) return;
      const nextPack: StoredSongPack = {
        ...storedPack,
        midiFile: {
          ...storedPack.midiFile,
          offsetMs,
        },
      };
      setStoredPack(nextPack);
      saveStoredSongPack(nextPack).catch(() => {});
    },
    [storedPack],
  );

  const handleImportJsonText = useCallback(
    async (rawText: string) => {
      const parsedSong = parseSongJson(rawText);
      const base = ensurePackBase();
      // Remove MIDI if user explicitly imports JSON so JSON takes precedence
      const nextPack: StoredSongPack = {
        ...base,
        jsonSong: parsedSong,
      };
      delete nextPack.midiFile;
      setParsedMidi(null);
      setMidiTracks([]);
      await persistPack(nextPack);
      if (sourceMode !== 'custom') {
        setSourceMode('custom');
        saveActiveSourceMode('custom');
      }
    },
    [ensurePackBase, persistPack, sourceMode],
  );

  const handleDeleteJsonSong = useCallback(async () => {
    if (!storedPack) return;
    const nextPack = { ...storedPack };
    delete nextPack.jsonSong;
    await persistPack(nextPack);
  }, [storedPack, persistPack]);

  const handleUploadLrc = useCallback(
    async (file: File) => {
      const content = await file.text();
      const lines = parseLrc(content);
      if (lines.length === 0) {
        throw new Error(
          'Geen geldige LRC-tijdstempels gevonden (bijv. [00:15.20] Songtekstregel).',
        );
      }
      const base = ensurePackBase();
      const nextPack: StoredSongPack = {
        ...base,
        lrcFile: {
          fileName: file.name,
          content,
          offsetMs: 0,
        },
      };
      await persistPack(nextPack);
      if (sourceMode !== 'custom') {
        setSourceMode('custom');
        saveActiveSourceMode('custom');
      }
    },
    [ensurePackBase, persistPack, sourceMode],
  );

  const handleDeleteLrc = useCallback(async () => {
    if (!storedPack) return;
    const nextPack = { ...storedPack };
    delete nextPack.lrcFile;
    await persistPack(nextPack);
  }, [storedPack, persistPack]);

  const handleUpdateLrcOffset = useCallback(
    (offsetMs: number) => {
      if (!storedPack?.lrcFile) return;
      const nextPack: StoredSongPack = {
        ...storedPack,
        lrcFile: {
          ...storedPack.lrcFile,
          offsetMs,
        },
      };
      setStoredPack(nextPack);
      saveStoredSongPack(nextPack).catch(() => {});
    },
    [storedPack],
  );

  const handlePasteLrcText = useCallback(
    async (content: string) => {
      const lines = parseLrc(content);
      if (lines.length === 0) {
        throw new Error(
          'Geen geldige LRC-tijdstempels gevonden (bijv. [00:15.20] Songtekstregel).',
        );
      }
      setStoredPack((prev) => {
        const base: StoredSongPack = prev ?? {
          id: 'custom-pack',
          updatedAt: Date.now(),
        };
        const nextPack: StoredSongPack = {
          ...base,
          lrcFile: {
            fileName: 'Geplakte songtekst (.lrc)',
            content,
            offsetMs: base.lrcFile?.offsetMs ?? 0,
          },
        };
        saveStoredSongPack(nextPack).catch(() => {});
        return nextPack;
      });
      if (sourceMode !== 'custom') {
        setSourceMode('custom');
        saveActiveSourceMode('custom');
      }
    },
    [sourceMode],
  );

  const handleExtractMelodyFromAudio = useCallback(
    async (
      role: AudioTrackRole,
      onProgress: (p: ExtractionProgress) => void,
    ): Promise<number> => {
      const slot = storedPack?.[role];
      if (!slot) {
        throw new Error('Upload eerst een los zangspoor of originele track.');
      }
      const base = ensurePackBase();
      const extracted = await extractMelodyFromAudioBlob(
        slot.blob,
        base.title?.trim() || slot.fileName,
        base.customBpm ?? 72,
        onProgress,
      );
      const nextPack: StoredSongPack = {
        ...base,
        jsonSong: extracted,
        melodySourceLabel:
          role === 'vocal'
            ? 'Geëxtraheerd uit los zangspoor (YIN)'
            : 'Geëxtraheerd uit originele track (YIN)',
      };
      delete nextPack.midiFile;
      setParsedMidi(null);
      setMidiTracks([]);
      await persistPack(nextPack);
      if (sourceMode !== 'custom') {
        setSourceMode('custom');
        saveActiveSourceMode('custom');
      }
      return extracted.notes.length;
    },
    [storedPack, ensurePackBase, persistPack, sourceMode],
  );

  const handleUpdateCustomMetadata = useCallback(
    (patch: { title?: string; customBpm?: number; customSections?: SongSection[] }) => {
      setStoredPack((prev) => {
        const base: StoredSongPack = prev ?? {
          id: 'custom-pack',
          updatedAt: Date.now(),
        };
        const nextPack: StoredSongPack = {
          ...base,
          ...patch,
        };
        saveStoredSongPack(nextPack).catch(() => {});
        return nextPack;
      });
    },
    [],
  );

  const handleAddCustomSection = useCallback(
    (name: string, startSec: number) => {
      const base = ensurePackBase();
      const currentList = base.customSections ?? activeSong.sections;
      const filtered = currentList.filter((s) => Math.abs(s.start - startSec) > 0.35);
      const nextSections = [...filtered, { name, start: Math.max(0, startSec) }].sort(
        (a, b) => a.start - b.start,
      );
      const nextPack: StoredSongPack = {
        ...base,
        customSections: nextSections,
      };
      setStoredPack(nextPack);
      saveStoredSongPack(nextPack).catch(() => {});
      if (sourceMode !== 'custom') {
        setSourceMode('custom');
        saveActiveSourceMode('custom');
      }
    },
    [ensurePackBase, activeSong.sections, sourceMode],
  );

  const handleDeleteCustomSection = useCallback(
    (index: number) => {
      const base = ensurePackBase();
      const currentList = base.customSections ?? activeSong.sections;
      const nextSections = currentList.filter((_, i) => i !== index);
      const nextPack: StoredSongPack = {
        ...base,
        customSections: nextSections.length > 0 ? nextSections : [{ name: 'Start', start: 0 }],
      };
      setStoredPack(nextPack);
      saveStoredSongPack(nextPack).catch(() => {});
    },
    [ensurePackBase, activeSong.sections],
  );

  const handleResetCustomSections = useCallback(() => {
    if (!storedPack) return;
    const nextPack = { ...storedPack };
    delete nextPack.customSections;
    setStoredPack(nextPack);
    saveStoredSongPack(nextPack).catch(() => {});
  }, [storedPack]);

  const handleQuickMarkSection = useCallback(() => {
    const existingCount = activeSong.sections.length;
    const defaultLabels = ['Intro', 'Couplet 1', 'Refrein', 'Couplet 2', 'Brug', 'Slot'];
    const label =
      defaultLabels[existingCount] ?? `Sectie ${existingCount + 1}`;
    handleAddCustomSection(label, Number(currentTimeRef.current.toFixed(2)));
  }, [activeSong.sections.length, handleAddCustomSection]);

  const handleClearAllFiles = useCallback(async () => {
    playbackRef.current?.pause();
    playbackRef.current?.clearAllAudioTracks();
    await clearStoredSongPack();
    setStoredPack(null);
    setParsedMidi(null);
    setMidiTracks([]);
    setSourceMode('demo');
    saveActiveSourceMode('demo');
  }, []);

  const activeTargetNote = useMemo(
    () => findActiveNote(activeSong.notes, uiTime),
    [activeSong.notes, uiTime],
  );

  const hasInstrumental = sourceMode === 'custom' && Boolean(storedPack?.instrumental);
  const hasOriginal = sourceMode === 'custom' && Boolean(storedPack?.original);
  const hasVocal = sourceMode === 'custom' && Boolean(storedPack?.vocal);

  return (
    <div className="flex min-h-dvh lg:h-dvh lg:overflow-hidden flex-col bg-[#0e1014] text-[#f4f2ed]">
      <main className="mx-auto flex w-full max-w-[1440px] flex-1 min-h-0 flex-col gap-2.5 p-2.5 sm:gap-3 sm:p-3.5">
        {/* Top Compact Status Bar */}
        <TopStatusBar
          songTitle={activeSong.title}
          isDemo={sourceMode === 'demo'}
          activeSection={activeSection}
          activeTargetMidi={activeTargetNote?.midi ?? null}
          livePitch={uiLivePitch}
          score={sessionScore}
          micActive={micActive}
          micError={micError}
          onToggleMic={handleToggleMic}
          onOpenSongPack={() => setSongPackOpen(true)}
          onOpenCalibration={() => setCalibrationOpen(true)}
          onOpenSummary={() => setSummaryOpen(true)}
        />

        {/* Hero 60fps HTML5 Canvas Pitch Lane */}
        <div className="flex-1 min-h-[250px] lg:min-h-[220px] flex flex-col overflow-hidden">
          <PitchLaneCanvas
            song={activeSong}
            currentTimeRef={currentTimeRef}
            livePitchRef={livePitchRef}
            pitchTrailRef={pitchTrailRef}
            calibration={calibration}
            loop={loop}
            micActive={micActive}
            onEnableMic={handleToggleMic}
            onPreviewNote={(midi) => playbackRef.current?.previewNote(midi)}
          />
        </div>

        {/* Synchronized Lyrics Bar */}
        <LyricsStage
          lines={lyricLines}
          currentTime={uiTime}
          hasCustomPackWithoutLrc={sourceMode === 'custom' && !storedPack?.lrcFile}
          onOpenSongPack={() => setSongPackOpen(true)}
        />

        {/* Bottom Transport, Section Loop & Audio Mixer Dock */}
        <TransportMixerDock
          isPlaying={isPlaying}
          currentTime={uiTime}
          duration={duration}
          sections={activeSong.sections}
          loop={loop}
          mixer={mixer}
          calibration={calibration}
          hasInstrumental={hasInstrumental}
          hasOriginal={hasOriginal}
          hasVocal={hasVocal}
          hasChords={Boolean(activeSong.chords && activeSong.chords.length > 0)}
          isCustomMode={sourceMode === 'custom'}
          onTogglePlay={handleTogglePlay}
          onRestart={handleRestart}
          onStepBack={handleStepBack}
          onSeek={handleSeek}
          onJumpToSection={handleJumpToSection}
          onToggleSectionLoop={handleToggleSectionLoop}
          onQuickMarkSection={handleQuickMarkSection}
          onClearLoop={() => setLoop({ enabled: false, start: 0, end: 0 })}
          onUpdateMixer={(patch) => setMixer((prev) => ({ ...prev, ...patch }))}
          onUpdateCalibration={(patch) =>
            setCalibration((prev) => ({ ...prev, ...patch }))
          }
        />
      </main>

      {/* Modals */}
      <CalibrationModal
        open={calibrationOpen}
        onClose={() => setCalibrationOpen(false)}
        calibration={calibration}
        onUpdateCalibration={(patch) =>
          setCalibration((prev) => ({ ...prev, ...patch }))
        }
        micActive={micActive}
        micMode={micMode}
        micError={micError}
        micDevices={micDevices}
        livePitch={uiLivePitch}
        onToggleMic={handleToggleMic}
        onSelectMicDevice={handleSelectMicDevice}
        onRunClickTest={handleRunClickTest}
      />

      <SongPackModal
        open={songPackOpen}
        onClose={() => setSongPackOpen(false)}
        sourceMode={sourceMode}
        onSwitchSourceMode={handleSwitchSourceMode}
        activeSong={activeSong}
        currentTime={uiTime}
        storedPack={storedPack}
        midiTracks={midiTracks}
        onUploadAudio={handleUploadAudio}
        onDeleteAudio={handleDeleteAudio}
        onUpdateAudioOffset={handleUpdateAudioOffset}
        onExtractMelodyFromAudio={handleExtractMelodyFromAudio}
        onUploadMidi={handleUploadMidi}
        onDeleteMidi={handleDeleteMidi}
        onSelectMidiTrack={handleSelectMidiTrack}
        onUpdateMidiOffset={handleUpdateMidiOffset}
        onImportJsonText={handleImportJsonText}
        onDeleteJsonSong={handleDeleteJsonSong}
        onUploadLrc={handleUploadLrc}
        onPasteLrcText={handlePasteLrcText}
        onDeleteLrc={handleDeleteLrc}
        onUpdateLrcOffset={handleUpdateLrcOffset}
        onUpdateCustomMetadata={handleUpdateCustomMetadata}
        onAddCustomSection={handleAddCustomSection}
        onDeleteCustomSection={handleDeleteCustomSection}
        onResetCustomSections={handleResetCustomSections}
        onClearAllFiles={handleClearAllFiles}
      />

      <SessionSummaryModal
        open={summaryOpen}
        onClose={() => setSummaryOpen(false)}
        songTitle={activeSong.title}
        score={sessionScore}
        sections={activeSong.sections}
        duration={duration}
        onPracticeSectionLoop={(sec, nextStart) => {
          handleToggleSectionLoop(sec, nextStart);
          playbackRef.current?.play();
        }}
        onResetAndReplay={() => {
          handleRestart();
          playbackRef.current?.play();
        }}
      />
    </div>
  );
}

export default App;
