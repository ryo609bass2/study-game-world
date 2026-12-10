import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BusWorldCanvas } from './engine/BusWorldCanvas.tsx';
import { CITY_MAP_LAYOUT } from './engine/cityScene.ts';
import {
  createInitialPhysicsState,
  refuelBus,
  resetBusToSpawn,
  setGear,
  setTransmissionMode,
  shiftDown,
  shiftUp,
  stepBusPhysics,
  toggleDoors,
} from './engine/physics.ts';
import { BUS_CATALOG, getBusById } from './game/buses.ts';
import { BusAudioEngine } from './game/sound.ts';
import type { AudioRuntimeState } from './game/sound.ts';
import {
  exportSaveJson,
  importSaveJson,
  loadSave,
  persistSave,
  purchaseBus,
  resetSave,
} from './game/storage.ts';
import { SOCIAL_UNITS } from './learning/questions.ts';
import {
  applySessionToSave,
  createBusStopSession,
  createLessonSession,
  createRescueSession,
  submitAnswer,
} from './learning/session.ts';
import type {
  AppScreen,
  BusId,
  BusPhysicsState,
  CameraMode,
  DriveInput,
  GameSettings,
  GearPosition,
  SaveData,
  SocialUnitId,
  StudySessionState,
  TurnSignal,
} from './types/game.ts';
import { DriveControls } from './ui/DriveControls.tsx';
import { GarageModal } from './ui/GarageModal.tsx';
import { SettingsModal } from './ui/SettingsModal.tsx';
import { StudyModal } from './ui/StudyModal.tsx';

const CAMERA_CYCLE: CameraMode[] = ['cockpit', 'hood', 'chase', 'overhead', 'orbit'];

const EMPTY_INPUT: DriveInput = {
  steer: 0,
  throttle: 0,
  brake: 0,
  handbrake: false,
};

function mergeInputs(touch: DriveInput, keys: DriveInput): DriveInput {
  const steer = Math.abs(touch.steer) > 0.01 ? touch.steer : keys.steer;
  return {
    steer: Math.max(-1, Math.min(1, steer)),
    throttle: Math.max(touch.throttle, keys.throttle),
    brake: Math.max(touch.brake, keys.brake),
    handbrake: touch.handbrake || keys.handbrake,
  };
}

export function App() {
  const [save, setSave] = useState<SaveData>(() => loadSave());
  const [screen, setScreen] = useState<AppScreen>('drive');
  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');
  const [studySession, setStudySession] = useState<StudySessionState | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(
    'バス停に停まってクイズに答えるか、「学習でコイン獲得」で大型バスを目指そう！',
  );
  const [webglError, setWebglError] = useState<string | null>(null);
  const [audioRuntimeState, setAudioRuntimeState] = useState<AudioRuntimeState>('uninitialized');

  const activeBus = useMemo(() => getBusById(save.selectedBusId), [save.selectedBusId]);
  const activeBusRef = useRef(activeBus);
  activeBusRef.current = activeBus;

  const saveRef = useRef(save);
  saveRef.current = save;

  const screenRef = useRef(screen);
  screenRef.current = screen;

  const physicsRef = useRef<BusPhysicsState>(
    createInitialPhysicsState(CITY_MAP_LAYOUT.spawn, save.settings.defaultTransmission),
  );
  const [hudPhysics, setHudPhysics] = useState<BusPhysicsState>(() => physicsRef.current);

  const touchInputRef = useRef<DriveInput>({ ...EMPTY_INPUT });
  const keyInputRef = useRef<DriveInput>({ ...EMPTY_INPUT });
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const audioRef = useRef<BusAudioEngine | null>(null);
  const appliedSessionIdRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const lastSavedDistanceRef = useRef<number>(0);

  const showToast = useCallback((message: string, durationMs = 3200) => {
    setStatusMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setStatusMessage(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  const ensureAudio = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new BusAudioEngine();
      audioRef.current.onStateChange(setAudioRuntimeState);
    }
    audioRef.current.unlockFromGesture();
    audioRef.current.setEnabled(saveRef.current.settings.soundEnabled, saveRef.current.settings.volume);
    setAudioRuntimeState(audioRef.current.getState());
    return audioRef.current;
  }, []);

  // Apply text scale & reduceMotion preferences to root element
  useEffect(() => {
    document.documentElement.style.setProperty('--text-scale', String(save.settings.textScale));
    document.documentElement.classList.toggle('reduce-motion', save.settings.reduceMotion);
  }, [save.settings.textScale, save.settings.reduceMotion]);

  // Persist save changes & sync audio settings
  useEffect(() => {
    persistSave(save);
    audioRef.current?.setEnabled(save.settings.soundEnabled, save.settings.volume);
  }, [save]);

  // Clean up audio & timers on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      audioRef.current?.dispose();
    };
  }, []);

  // Reliably unlock Web Audio on iOS / iPadOS Safari across touchstart, touchend, click, pointerdown, and keydown
  useEffect(() => {
    const unlock = () => {
      if (!audioRef.current || !audioRef.current.isRunning()) {
        ensureAudio();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && audioRef.current && !audioRef.current.isRunning()) {
        ensureAudio();
      }
    };
    window.addEventListener('touchstart', unlock, { capture: true, passive: true });
    window.addEventListener('touchend', unlock, { capture: true, passive: true });
    window.addEventListener('click', unlock, { capture: true });
    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('touchstart', unlock, { capture: true });
      window.removeEventListener('touchend', unlock, { capture: true });
      window.removeEventListener('click', unlock, { capture: true });
      window.removeEventListener('pointerdown', unlock, { capture: true });
      window.removeEventListener('keydown', unlock, { capture: true });
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [ensureAudio]);

  // Turn signal click sound ticker
  useEffect(() => {
    if (screen !== 'drive' || hudPhysics.turnSignal === 'off') return;
    const id = window.setInterval(() => {
      audioRef.current?.playTurnClick();
    }, 650);
    return () => window.clearInterval(id);
  }, [screen, hudPhysics.turnSignal]);

  // Classic Japanese bus reverse warning beep when in Reverse gear
  useEffect(() => {
    if (screen !== 'drive' || hudPhysics.gear !== 'R' || hudPhysics.fuel <= 0) return;
    audioRef.current?.playReverseBeep();
    const id = window.setInterval(() => {
      audioRef.current?.playReverseBeep();
    }, 780);
    return () => window.clearInterval(id);
  }, [screen, hudPhysics.gear, hudPhysics.fuel > 0]);

  const commitPhysics = useCallback((next: BusPhysicsState) => {
    physicsRef.current = next;
    setHudPhysics(next);
  }, []);

  // --- Driving actions ---
  const handleInputChange = useCallback(
    (partial: Partial<DriveInput>) => {
      if ((partial.throttle ?? 0) > 0 || (partial.brake ?? 0) > 0 || Math.abs(partial.steer ?? 0) > 0.05) {
        ensureAudio();
      }
      touchInputRef.current = { ...touchInputRef.current, ...partial };
    },
    [ensureAudio],
  );

  const handleToggleSound = useCallback(() => {
    // If sound is enabled in settings but iOS Safari hasn't unlocked audio yet, unlock & chime instead of muting!
    if (saveRef.current.settings.soundEnabled && audioRuntimeState !== 'running') {
      const audio = ensureAudio();
      audio.setEnabled(true, saveRef.current.settings.volume);
      audio.playTestChime();
      showToast('サウンドを有効化しました！走行音と効果音が鳴ります。', 2600);
      return;
    }

    const nextEnabled = !saveRef.current.settings.soundEnabled;
    setSave((prev) => ({
      ...prev,
      settings: { ...prev.settings, soundEnabled: nextEnabled },
      updatedAt: new Date().toISOString(),
    }));
    if (nextEnabled) {
      const audio = ensureAudio();
      audio.setEnabled(true, saveRef.current.settings.volume);
      audio.playTestChime();
    } else {
      audioRef.current?.setEnabled(false, saveRef.current.settings.volume);
    }
    showToast(nextEnabled ? '走行音・効果音をONにしました。' : 'サウンドを消音にしました。', 2200);
  }, [audioRuntimeState, ensureAudio, showToast]);

  const handleTestSound = useCallback(() => {
    const audio = ensureAudio();
    audio.setEnabled(true, saveRef.current.settings.volume);
    audio.playTestChime();
    audio.playHorn(activeBusRef.current.tier >= 3);
  }, [ensureAudio]);

  const handleShiftGear = useCallback(
    (gear: GearPosition) => {
      const audio = ensureAudio();
      const result = setGear(physicsRef.current, gear);
      if (result.changed) {
        commitPhysics(result.state);
        audio.playShift();
      } else if (result.reason) {
        showToast(result.reason);
      }
    },
    [commitPhysics, ensureAudio, showToast],
  );

  const handleShiftUp = useCallback(() => {
    const audio = ensureAudio();
    const result = shiftUp(physicsRef.current);
    if (result.changed) {
      commitPhysics(result.state);
      audio.playShift();
    } else if (result.reason) {
      showToast(result.reason);
    }
  }, [commitPhysics, ensureAudio, showToast]);

  const handleShiftDown = useCallback(() => {
    const audio = ensureAudio();
    const result = shiftDown(physicsRef.current);
    if (result.changed) {
      commitPhysics(result.state);
      audio.playShift();
    } else if (result.reason) {
      showToast(result.reason);
    }
  }, [commitPhysics, ensureAudio, showToast]);

  const handleToggleTransmission = useCallback(() => {
    const audio = ensureAudio();
    const nextMode = physicsRef.current.transmission === 'AT' ? 'MT' : 'AT';
    const next = setTransmissionMode(physicsRef.current, nextMode);
    commitPhysics(next);
    audio.playShift();
    showToast(
      nextMode === 'MT'
        ? 'MT（マニュアル5速）に切り替えました。SHIFT + / − で変速できます！'
        : 'AT（オートマ）に切り替えました。',
    );
  }, [commitPhysics, ensureAudio, showToast]);

  const handleToggleDoors = useCallback(() => {
    const audio = ensureAudio();
    const result = toggleDoors(physicsRef.current);
    if (result.toggled) {
      commitPhysics(result.state);
      audio.playDoor(result.state.doorsOpen);
    } else if (result.reason) {
      showToast(result.reason);
    }
  }, [commitPhysics, ensureAudio, showToast]);

  const handleSetTurnSignal = useCallback(
    (signal: TurnSignal) => {
      const audio = ensureAudio();
      commitPhysics({ ...physicsRef.current, turnSignal: signal });
      if (signal !== 'off') {
        audio.playTurnClick();
      }
    },
    [commitPhysics, ensureAudio],
  );

  const handleToggleHeadlights = useCallback(() => {
    commitPhysics({
      ...physicsRef.current,
      headlightsOn: !physicsRef.current.headlightsOn,
    });
  }, [commitPhysics]);

  const handleHorn = useCallback(() => {
    const audio = ensureAudio();
    audio.playHorn(activeBusRef.current.tier >= 3);
  }, [ensureAudio]);

  const handleSelectCamera = useCallback((mode: CameraMode) => {
    setCameraMode(mode);
  }, []);

  const handleCycleCamera = useCallback(() => {
    setCameraMode((prev) => {
      const idx = CAMERA_CYCLE.indexOf(prev);
      return CAMERA_CYCLE[(idx + 1) % CAMERA_CYCLE.length];
    });
  }, []);

  const handleResetPosition = useCallback(() => {
    const next = resetBusToSpawn(physicsRef.current, CITY_MAP_LAYOUT.spawn);
    commitPhysics(next);
    showToast('バスをスタート地点の道路へ戻しました。');
  }, [commitPhysics, showToast]);

  // --- Learning / Study actions ---
  const flushDistanceToSave = useCallback(() => {
    const deltaMeters = physicsRef.current.distanceMeters - lastSavedDistanceRef.current;
    if (deltaMeters >= 50) {
      lastSavedDistanceRef.current = physicsRef.current.distanceMeters;
      const deltaKm = deltaMeters / 1000;
      setSave((prev) => ({
        ...prev,
        totalDistanceKm: Number((prev.totalDistanceKm + deltaKm).toFixed(3)),
        updatedAt: new Date().toISOString(),
      }));
    }
  }, []);

  const handleOpenStudy = useCallback(() => {
    flushDistanceToSave();
    touchInputRef.current = { ...EMPTY_INPUT };
    keyInputRef.current = { ...EMPTY_INPUT };
    pressedKeysRef.current.clear();
    setStudySession(null);
    setScreen('study');
  }, [flushDistanceToSave]);

  const handleOpenBusStopQuiz = useCallback(() => {
    const cur = physicsRef.current;
    if (!cur.nearStopId) return;
    const stop = CITY_MAP_LAYOUT.stops.find((s) => s.id === cur.nearStopId);
    if (!stop) return;
    if (cur.parkingQuality !== 'good' && cur.parkingQuality !== 'perfect') {
      showToast('バス停の枠内でしっかり停車してから挑戦しよう！');
      return;
    }

    flushDistanceToSave();
    // Auto-open doors if still closed for smooth UX
    if (!cur.doorsOpen) {
      const doorRes = toggleDoors(cur);
      if (doorRes.toggled) {
        commitPhysics(doorRes.state);
        ensureAudio().playDoor(true);
      }
    }
    touchInputRef.current = { ...EMPTY_INPUT };
    keyInputRef.current = { ...EMPTY_INPUT };
    pressedKeysRef.current.clear();

    const session = createBusStopSession(
      stop,
      saveRef.current.wrongQuestionIds,
      cur.parkingQuality,
      activeBusRef.current.fareMultiplier,
    );
    appliedSessionIdRef.current = null;
    setStudySession(session);
    setScreen('study');
  }, [commitPhysics, ensureAudio, flushDistanceToSave, showToast]);

  const handleOpenRescueQuiz = useCallback(() => {
    flushDistanceToSave();
    touchInputRef.current = { ...EMPTY_INPUT };
    keyInputRef.current = { ...EMPTY_INPUT };
    pressedKeysRef.current.clear();
    const session = createRescueSession(saveRef.current.wrongQuestionIds);
    appliedSessionIdRef.current = null;
    setStudySession(session);
    setScreen('study');
  }, [flushDistanceToSave]);

  const handleStartLesson = useCallback((unitIds: SocialUnitId[]) => {
    const session = createLessonSession(
      unitIds,
      saveRef.current.wrongQuestionIds,
      saveRef.current.masteredQuestionIds,
      5,
    );
    appliedSessionIdRef.current = null;
    setStudySession(session);
  }, []);

  const handleAnswer = useCallback(
    (selectedIndex: number, usedHint: boolean) => {
      const audio = ensureAudio();
      setStudySession((prev) => {
        if (!prev || prev.completed) return prev;
        const next = submitAnswer(prev, selectedIndex, usedHint);
        const latest = next.answers[next.answers.length - 1];
        if (latest) {
          if (latest.correct) {
            audio.playCorrect();
          } else {
            audio.playWrong();
          }
        }

        if (next.completed && appliedSessionIdRef.current !== next.id) {
          appliedSessionIdRef.current = next.id;
          if (next.coinsEarned > 0) {
            audio.playCoin();
          }
          setSave((prevSave) => applySessionToSave(prevSave, next));
          if (next.fuelRestored > 0) {
            const refueled = refuelBus(
              physicsRef.current,
              next.fuelRestored,
              next.mode === 'bus-stop' ? next.busStopId : undefined,
            );
            commitPhysics(refueled);
          }
        }
        return next;
      });
    },
    [commitPhysics, ensureAudio],
  );

  const handleCompleteStudyAndClose = useCallback(() => {
    const finished = studySession;
    setScreen('drive');
    setStudySession(null);

    if (finished && finished.completed) {
      if (finished.mode === 'bus-stop') {
        // Close doors smoothly after passenger boarding so player can depart easily
        if (physicsRef.current.doorsOpen) {
          const closed = toggleDoors(physicsRef.current);
          if (closed.toggled) {
            commitPhysics(closed.state);
            audioRef.current?.playDoor(false);
          }
        }
        showToast(
          `乗車完了！ +${finished.coinsEarned}コイン / 燃料 +${Math.round(finished.fuelRestored)}% 回復しました！`,
          4200,
        );
      } else if (finished.mode === 'rescue') {
        showToast(`レスキュー給油完了！燃料 +${Math.round(finished.fuelRestored)}% 回復！`, 3800);
      } else if (finished.coinsEarned > 0) {
        showToast(`教習クリア！ +${finished.coinsEarned}コイン獲得！ガレージをのぞいてみよう。`, 4000);
      }
    }
  }, [commitPhysics, showToast, studySession]);

  // --- Garage & Settings actions ---
  const handleOpenGarage = useCallback(() => {
    flushDistanceToSave();
    touchInputRef.current = { ...EMPTY_INPUT };
    keyInputRef.current = { ...EMPTY_INPUT };
    pressedKeysRef.current.clear();
    setScreen('garage');
  }, [flushDistanceToSave]);

  const handleOpenSettings = useCallback(() => {
    flushDistanceToSave();
    touchInputRef.current = { ...EMPTY_INPUT };
    keyInputRef.current = { ...EMPTY_INPUT };
    pressedKeysRef.current.clear();
    setScreen('settings');
  }, [flushDistanceToSave]);

  const handleSelectBus = useCallback(
    (busId: BusId) => {
      if (!saveRef.current.unlockedBuses.includes(busId)) return;
      const spec = getBusById(busId);
      setSave((prev) => ({
        ...prev,
        selectedBusId: busId,
        updatedAt: new Date().toISOString(),
      }));
      const next = resetBusToSpawn(physicsRef.current, CITY_MAP_LAYOUT.spawn);
      commitPhysics({ ...next, fuel: 100 });
      setScreen('drive');
      showToast(`${spec.name}に乗り換えました！（燃料満タン）`, 3500);
    },
    [commitPhysics, showToast],
  );

  const handleBuyBus = useCallback(
    (busId: BusId) => {
      const audio = ensureAudio();
      const result = purchaseBus(saveRef.current, busId);
      if (!result.ok) {
        if (result.reason) showToast(result.reason);
        return;
      }
      const spec = getBusById(busId);
      audio.playUnlock();
      // Automatically switch to the newly purchased bus so the player gets instant delight
      setSave({
        ...result.save,
        selectedBusId: busId,
        updatedAt: new Date().toISOString(),
      });
      const next = resetBusToSpawn(physicsRef.current, CITY_MAP_LAYOUT.spawn);
      commitPhysics({ ...next, fuel: 100 });
      setScreen('drive');
      showToast(`新車導入！${spec.name}を購入して乗り換えました！`, 4500);
    },
    [commitPhysics, ensureAudio, showToast],
  );

  const handleUpdateSettings = useCallback(
    (partial: Partial<GameSettings>) => {
      setSave((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...partial },
        updatedAt: new Date().toISOString(),
      }));
      if (partial.defaultTransmission) {
        commitPhysics(setTransmissionMode(physicsRef.current, partial.defaultTransmission));
      }
    },
    [commitPhysics],
  );

  const handleExportJson = useCallback(() => {
    const json = exportSaveJson(saveRef.current);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `study-bus-save-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('セーブデータをJSONファイルとして書き出しました。');
  }, [showToast]);

  const handleImportJson = useCallback(
    (raw: string): { ok: boolean; error?: string } => {
      const result = importSaveJson(raw);
      if (!result.ok) return result;
      setSave(result.data);
      const next = createInitialPhysicsState(
        CITY_MAP_LAYOUT.spawn,
        result.data.settings.defaultTransmission,
      );
      commitPhysics(next);
      return { ok: true };
    },
    [commitPhysics],
  );

  const handleResetSave = useCallback(() => {
    const fresh = resetSave();
    setSave(fresh);
    lastSavedDistanceRef.current = 0;
    const next = createInitialPhysicsState(
      CITY_MAP_LAYOUT.spawn,
      fresh.settings.defaultTransmission,
    );
    commitPhysics(next);
    showToast('セーブデータを初期化しました。');
  }, [commitPhysics, showToast]);

  // --- Keyboard Controls (Active on Drive Screen) ---
  useEffect(() => {
    const recomputeKeyInput = () => {
      const keys = pressedKeysRef.current;
      const left = keys.has('ArrowLeft') || keys.has('KeyA');
      const right = keys.has('ArrowRight') || keys.has('KeyD');
      const throttle = keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0;
      const brake = keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0;
      const handbrake = keys.has('Space');
      keyInputRef.current = {
        steer: (right ? 1 : 0) - (left ? 1 : 0),
        throttle,
        brake,
        handbrake,
      };
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (screenRef.current !== 'drive') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)
      ) {
        e.preventDefault();
      }

      if (!e.repeat) {
        switch (e.code) {
          case 'KeyE':
          case 'BracketRight':
            handleShiftUp();
            return;
          case 'KeyQ':
          case 'BracketLeft':
            handleShiftDown();
            return;
          case 'KeyM':
            handleToggleTransmission();
            return;
          case 'KeyO':
          case 'KeyF':
            handleToggleDoors();
            return;
          case 'KeyH':
            handleHorn();
            return;
          case 'KeyC':
            handleCycleCamera();
            return;
          case 'KeyL':
            handleToggleHeadlights();
            return;
          case 'KeyP':
            handleShiftGear('P');
            return;
          case 'KeyR':
            handleShiftGear('R');
            return;
          case 'KeyN':
            handleShiftGear('N');
            return;
          case 'Digit1':
            handleShiftGear('1');
            return;
          case 'Digit2':
            handleShiftGear('2');
            return;
          case 'Digit3':
            handleShiftGear('3');
            return;
          case 'Digit4':
            handleShiftGear('4');
            return;
          case 'Digit5':
            handleShiftGear('5');
            return;
          default:
            break;
        }
      }

      pressedKeysRef.current.add(e.code);
      ensureAudio();
      recomputeKeyInput();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (pressedKeysRef.current.delete(e.code)) {
        recomputeKeyInput();
      }
    };

    const onBlur = () => {
      pressedKeysRef.current.clear();
      keyInputRef.current = { ...EMPTY_INPUT };
      touchInputRef.current = { ...EMPTY_INPUT };
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    handleCycleCamera,
    handleHorn,
    handleShiftDown,
    handleShiftGear,
    handleShiftUp,
    handleToggleDoors,
    handleToggleHeadlights,
    handleToggleTransmission,
  ]);

  // --- Main 60fps Physics Simulation Loop ---
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let lastHudSync = 0;
    let wasMovingFast = false;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (screenRef.current === 'drive') {
        const combined = mergeInputs(touchInputRef.current, keyInputRef.current);
        const prev = physicsRef.current;
        const next = stepBusPhysics(prev, combined, activeBusRef.current, CITY_MAP_LAYOUT, dt);
        physicsRef.current = next;

        // Air brake release hiss when braking to a full stop from cruising speed
        if (next.speedKmh > 6) {
          wasMovingFast = true;
        } else if (wasMovingFast && next.speedKmh < 0.8 && next.brakeLightOn) {
          wasMovingFast = false;
          audioRef.current?.playAirBrake();
        }

        // Subtle shift sound on AT automatic gear changes while accelerating
        if (prev.gear === 'D' && next.gear === 'D' && next.activeGear !== prev.activeGear && next.speedKmh > 5) {
          audioRef.current?.playShift();
        }

        audioRef.current?.updateEngine(
          next.fuel > 0 ? next.rpm : 0,
          next.speedKmh,
          combined.throttle,
          next.activeGear,
          next.doorsOpen,
        );

        const importantChange =
          next.gear !== prev.gear ||
          next.activeGear !== prev.activeGear ||
          next.nearStopId !== prev.nearStopId ||
          next.parkingQuality !== prev.parkingQuality ||
          next.doorsOpen !== prev.doorsOpen ||
          next.shiftAdvice !== prev.shiftAdvice ||
          (next.fuel <= 0 && prev.fuel > 0);

        if (importantChange || now - lastHudSync >= 50) {
          lastHudSync = now;
          setHudPhysics(next);
        }
      } else {
        // Quieter idle while browsing modals
        audioRef.current?.updateEngine(0, 0, 0, 0, false);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Periodic distance save while driving
  useEffect(() => {
    const interval = window.setInterval(flushDistanceToSave, 15000);
    window.addEventListener('beforeunload', flushDistanceToSave);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('beforeunload', flushDistanceToSave);
    };
  }, [flushDistanceToSave]);

  return (
    <div className="sb-app">
      <div className="sb-canvas-layer">
        <BusWorldCanvas
          busSpec={activeBus}
          physicsRef={physicsRef}
          cameraMode={cameraMode}
          showcaseMode={screen === 'garage'}
          reduceMotion={save.settings.reduceMotion}
          onWebGLError={setWebglError}
        />
      </div>

      {webglError ? (
        <div className="sb-webgl-fallback" role="alert">
          <h2>3D表示を初期化できませんでした</h2>
          <p>{webglError}</p>
          <p>
            WebGL非対応端末でも、「学習でコイン獲得」から小学6年社会の100問チャレンジやガレージ機能を利用できます。
          </p>
          <button type="button" className="sb-btn sb-btn-gold sb-btn-lg" onClick={handleOpenStudy}>
            学習モードをひらく
          </button>
        </div>
      ) : null}

      {screen === 'drive' ? (
        <DriveControls
          physics={hudPhysics}
          bus={activeBus}
          stops={CITY_MAP_LAYOUT.stops}
          controlStyle={save.settings.controlStyle}
          cameraMode={cameraMode}
          coins={save.coins}
          soundEnabled={save.settings.soundEnabled}
          audioReady={audioRuntimeState === 'running'}
          statusMessage={statusMessage}
          onInputChange={handleInputChange}
          onShiftGear={handleShiftGear}
          onShiftUp={handleShiftUp}
          onShiftDown={handleShiftDown}
          onToggleTransmission={handleToggleTransmission}
          onToggleDoors={handleToggleDoors}
          onSetTurnSignal={handleSetTurnSignal}
          onToggleHeadlights={handleToggleHeadlights}
          onToggleSound={handleToggleSound}
          onHorn={handleHorn}
          onSelectCamera={handleSelectCamera}
          onCycleCamera={handleCycleCamera}
          onOpenBusStopQuiz={handleOpenBusStopQuiz}
          onOpenRescueQuiz={handleOpenRescueQuiz}
          onOpenStudy={handleOpenStudy}
          onOpenGarage={handleOpenGarage}
          onOpenSettings={handleOpenSettings}
          onResetPosition={handleResetPosition}
        />
      ) : null}

      {screen === 'study' ? (
        <StudyModal
          units={SOCIAL_UNITS}
          session={studySession}
          save={save}
          onStartLesson={handleStartLesson}
          onAnswer={handleAnswer}
          onCompleteAndClose={handleCompleteStudyAndClose}
          onClose={() => {
            setScreen('drive');
            setStudySession(null);
          }}
        />
      ) : null}

      {screen === 'garage' ? (
        <GarageModal
          buses={BUS_CATALOG}
          save={save}
          onSelectBus={handleSelectBus}
          onBuyBus={handleBuyBus}
          onOpenStudy={handleOpenStudy}
          onClose={() => setScreen('drive')}
        />
      ) : null}

      {screen === 'settings' ? (
        <SettingsModal
          save={save}
          audioReady={audioRuntimeState === 'running'}
          onTestSound={handleTestSound}
          onUpdateSettings={handleUpdateSettings}
          onExportJson={handleExportJson}
          onImportJson={handleImportJson}
          onResetSave={handleResetSave}
          onClose={() => setScreen('drive')}
        />
      ) : null}
    </div>
  );
}

export default App;
