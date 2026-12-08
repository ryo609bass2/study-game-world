import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type {
  BusPhysicsState,
  BusSpec,
  BusStopZone,
  CameraMode,
  ControlStyle,
  DriveInput,
  GearPosition,
  ShiftAdvice,
  TurnSignal,
} from '../types/game.ts';

export interface DriveControlsProps {
  physics: BusPhysicsState;
  bus: BusSpec;
  stops: BusStopZone[];
  controlStyle: ControlStyle;
  cameraMode: CameraMode;
  coins: number;
  statusMessage: string | null;
  onInputChange: (partial: Partial<DriveInput>) => void;
  onShiftGear: (gear: GearPosition) => void;
  onShiftUp: () => void;
  onShiftDown: () => void;
  onToggleTransmission: () => void;
  onToggleDoors: () => void;
  onSetTurnSignal: (signal: TurnSignal) => void;
  onToggleHeadlights: () => void;
  onHorn: () => void;
  onCycleCamera: () => void;
  onOpenBusStopQuiz: () => void;
  onOpenRescueQuiz: () => void;
  onOpenStudy: () => void;
  onOpenGarage: () => void;
  onOpenSettings: () => void;
  onResetPosition: () => void;
}

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: '後方',
  cockpit: '運転席',
  orbit: '展示',
};

const AT_GATES: GearPosition[] = ['P', 'R', 'N', 'D'];
const MT_GATES: GearPosition[] = ['P', 'R', 'N', '1', '2', '3', '4', '5'];

const RPM_MIN = 650;
const RPM_MAX = 3200;
const RPM_SEGMENTS = 18;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function safeSetPointerCapture(target: HTMLElement, pointerId: number): void {
  try {
    target.setPointerCapture(pointerId);
  } catch {
    // Ignore when pointer capture is unavailable (e.g. synthetic test events)
  }
}

function formatGearReadout(physics: BusPhysicsState): string {
  if (physics.gear === 'P' || physics.gear === 'R' || physics.gear === 'N') {
    return physics.gear;
  }
  if (physics.transmission === 'AT' && physics.gear === 'D') {
    const engaged = Math.max(1, Math.min(5, physics.activeGear || 1));
    return `D${engaged}`;
  }
  return physics.gear;
}

function getGearToneClass(physics: BusPhysicsState): string {
  if (physics.gear === 'P') return 'is-park';
  if (physics.gear === 'R') return 'is-reverse';
  if (physics.gear === 'N') return 'is-neutral';
  return 'is-drive';
}

function getShiftAdviceInfo(advice: ShiftAdvice): { label: string; toneClass: string } {
  switch (advice) {
    case 'shift-up':
      return { label: 'シフトUP ▲', toneClass: 'is-up' };
    case 'shift-down':
      return { label: 'シフトDOWN ▼', toneClass: 'is-down' };
    case 'door-open':
      return { label: 'ドア開放中', toneClass: 'is-alert' };
    case 'in-park':
      return { label: 'Pレンジ', toneClass: 'is-muted' };
    case 'in-neutral':
      return { label: 'Nレンジ', toneClass: 'is-muted' };
    case 'ok':
    default:
      return { label: '適正回転', toneClass: 'is-ok' };
  }
}

export function DriveControls(props: DriveControlsProps) {
  const {
    physics,
    bus,
    stops,
    controlStyle,
    cameraMode,
    coins,
    statusMessage,
    onInputChange,
    onShiftGear,
    onShiftUp,
    onShiftDown,
    onToggleTransmission,
    onToggleDoors,
    onSetTurnSignal,
    onToggleHeadlights,
    onHorn,
    onCycleCamera,
    onOpenBusStopQuiz,
    onOpenRescueQuiz,
    onOpenStudy,
    onOpenGarage,
    onOpenSettings,
    onResetPosition,
  } = props;

  // Steering wheel pointer state
  const wheelPointerRef = useRef<{
    pointerId: number;
    prevX: number;
    prevY: number;
    steerValue: number;
  } | null>(null);
  const [wheelGrabbed, setWheelGrabbed] = useState(false);

  // Steering button pointer states
  const leftBtnPointerRef = useRef<number | null>(null);
  const rightBtnPointerRef = useRef<number | null>(null);
  const [leftPressed, setLeftPressed] = useState(false);
  const [rightPressed, setRightPressed] = useState(false);

  // Pedal pointer states
  const brakePointerRef = useRef<number | null>(null);
  const accelPointerRef = useRef<number | null>(null);
  const [brakePressed, setBrakePressed] = useState(false);
  const [accelPressed, setAccelPressed] = useState(false);

  // Keep latest callback ref for cleanup on unmount
  const onInputChangeRef = useRef(onInputChange);
  onInputChangeRef.current = onInputChange;

  useEffect(() => {
    return () => {
      onInputChangeRef.current({ steer: 0, throttle: 0, brake: 0 });
    };
  }, []);

  // Reset steering if controlStyle changes mid-hold
  useEffect(() => {
    wheelPointerRef.current = null;
    leftBtnPointerRef.current = null;
    rightBtnPointerRef.current = null;
    setWheelGrabbed(false);
    setLeftPressed(false);
    setRightPressed(false);
    onInputChangeRef.current({ steer: 0 });
  }, [controlStyle]);

  // --- Steering Wheel Pointer Handlers ---
  const handleWheelPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (wheelPointerRef.current !== null) return;
    e.preventDefault();
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    wheelPointerRef.current = {
      pointerId: e.pointerId,
      prevX: e.clientX,
      prevY: e.clientY,
      steerValue: physics.steerNormalized,
    };
    setWheelGrabbed(true);
  };

  const handleWheelPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = wheelPointerRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.preventDefault();

    const rect = e.currentTarget.getBoundingClientRect();
    const radius = Math.max(40, Math.min(rect.width, rect.height) * 0.5);
    const cx = rect.left + rect.width * 0.5;
    const relX = clamp((e.clientX - cx) / radius, -1.2, 1.2);

    const dx = (e.clientX - drag.prevX) / (radius * 0.85);
    const dy = (e.clientY - drag.prevY) / (radius * 0.85);

    // Supports both horizontal drag and circular hand-over-hand turning on the 9/3 o'clock rim
    const deltaSteer = dx * 0.85 + relX * dy * 0.65;
    const nextSteer = clamp(drag.steerValue + deltaSteer, -1, 1);

    drag.prevX = e.clientX;
    drag.prevY = e.clientY;
    drag.steerValue = nextSteer;
    onInputChange({ steer: nextSteer });
  };

  const releaseWheel = (pointerId: number) => {
    const drag = wheelPointerRef.current;
    if (!drag || drag.pointerId !== pointerId) return;
    wheelPointerRef.current = null;
    setWheelGrabbed(false);
    onInputChange({ steer: 0 });
  };

  // --- Steering Button Pointer Handlers ---
  const syncButtonSteer = (nextLeft: boolean, nextRight: boolean) => {
    const steer = (nextRight ? 1 : 0) - (nextLeft ? 1 : 0);
    onInputChange({ steer });
  };

  const handleLeftSteerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    leftBtnPointerRef.current = e.pointerId;
    setLeftPressed(true);
    syncButtonSteer(true, rightBtnPointerRef.current !== null);
  };

  const handleLeftSteerUp = (pointerId: number) => {
    if (leftBtnPointerRef.current !== pointerId) return;
    leftBtnPointerRef.current = null;
    setLeftPressed(false);
    syncButtonSteer(false, rightBtnPointerRef.current !== null);
  };

  const handleRightSteerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    rightBtnPointerRef.current = e.pointerId;
    setRightPressed(true);
    syncButtonSteer(leftBtnPointerRef.current !== null, true);
  };

  const handleRightSteerUp = (pointerId: number) => {
    if (rightBtnPointerRef.current !== pointerId) return;
    rightBtnPointerRef.current = null;
    setRightPressed(false);
    syncButtonSteer(leftBtnPointerRef.current !== null, false);
  };

  // --- Pedal Pointer Handlers ---
  const handleBrakeDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    brakePointerRef.current = e.pointerId;
    setBrakePressed(true);
    onInputChange({ brake: 1 });
  };

  const handleBrakeUp = (pointerId: number) => {
    if (brakePointerRef.current !== pointerId) return;
    brakePointerRef.current = null;
    setBrakePressed(false);
    onInputChange({ brake: 0 });
  };

  const handleAccelDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    accelPointerRef.current = e.pointerId;
    setAccelPressed(true);
    onInputChange({ throttle: 1 });
  };

  const handleAccelUp = (pointerId: number) => {
    if (accelPointerRef.current !== pointerId) return;
    accelPointerRef.current = null;
    setAccelPressed(false);
    onInputChange({ throttle: 0 });
  };

  // --- Computed HUD states ---
  const fuelPct = clamp(Math.round(physics.fuel), 0, 100);
  const fuelClass =
    physics.fuel < 10 ? 'is-critical' : physics.fuel < 25 ? 'is-low' : 'is-normal';

  const nearStop = useMemo(
    () => (physics.nearStopId ? stops.find((s) => s.id === physics.nearStopId) ?? null : null),
    [physics.nearStopId, stops],
  );

  const sortedStops = useMemo(
    () => [...stops].sort((a, b) => a.order - b.order),
    [stops],
  );

  // Recommend next stop in route order after lastServedStopId, or nearest stop initially
  const targetStop = useMemo(() => {
    if (sortedStops.length === 0) return null;
    if (physics.lastServedStopId) {
      const idx = sortedStops.findIndex((s) => s.id === physics.lastServedStopId);
      if (idx >= 0) {
        return sortedStops[(idx + 1) % sortedStops.length];
      }
    }
    let nearest = sortedStops[0];
    let bestDistSq = Number.POSITIVE_INFINITY;
    for (const stop of sortedStops) {
      const dx = stop.x - physics.x;
      const dz = stop.z - physics.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        nearest = stop;
      }
    }
    return nearest;
  }, [sortedStops, physics.lastServedStopId, physics.x, physics.z]);

  // Mini-map projection: +Z is UP (North), +X is LEFT (matching right-handed world viewed from +Y)
  const mapHalfRange = useMemo(() => {
    let maxCoord = 115;
    for (const stop of stops) {
      maxCoord = Math.max(maxCoord, Math.abs(stop.x) + 26, Math.abs(stop.z) + 26);
    }
    maxCoord = Math.max(maxCoord, Math.abs(physics.x) + 18, Math.abs(physics.z) + 18);
    return maxCoord;
  }, [stops, physics.x, physics.z]);

  const MAP_SIZE = 180;
  const MAP_CENTER = MAP_SIZE / 2;
  const mapScale = (MAP_SIZE * 0.44) / mapHalfRange;

  const toMapX = (worldX: number) => clamp(MAP_CENTER - worldX * mapScale, 12, MAP_SIZE - 12);
  const toMapY = (worldZ: number) => clamp(MAP_CENTER - worldZ * mapScale, 12, MAP_SIZE - 12);

  const busMapX = toMapX(physics.x);
  const busMapY = toMapY(physics.z);
  const busRotateDeg = -(physics.heading * 180) / Math.PI;

  const gearReadout = formatGearReadout(physics);
  const gearToneClass = getGearToneClass(physics);
  const shiftAdviceInfo = getShiftAdviceInfo(physics.shiftAdvice);

  const rpmNormalized = clamp((physics.rpm - RPM_MIN) / (RPM_MAX - RPM_MIN), 0, 1);
  const activeRpmSegments = Math.round(rpmNormalized * RPM_SEGMENTS);

  const wheelAngleDeg = clamp(physics.steerNormalized, -1, 1) * 360;
  const speedDisplay = Math.round(physics.speedKmh);

  const toggleSignal = (target: 'left' | 'right' | 'hazard') => {
    onSetTurnSignal(physics.turnSignal === target ? 'off' : target);
  };

  const canTakeBusStopQuiz =
    nearStop !== null &&
    (physics.parkingQuality === 'good' || physics.parkingQuality === 'perfect');

  return (
    <div className="sb-hud" aria-label="バス運転コクピットHUD">
      {/* Top Bar */}
      <header className="sb-topbar">
        <div className="sb-topbar-left">
          <div className="sb-bus-badge" title={`${bus.name} (${bus.category})`}>
            <span className="sb-tier-pill">Lv.{bus.tier}</span>
            <div className="sb-bus-badge-text">
              <strong className="sb-bus-name">{bus.shortName}</strong>
              <span className="sb-bus-dest">{bus.destinationText}</span>
            </div>
          </div>

          <div className="sb-coin-pill" aria-label={`所持コイン ${coins} コイン`}>
            <span className="sb-coin-icon" aria-hidden="true">
              🪙
            </span>
            <span className="sb-coin-value">{coins.toLocaleString('ja-JP')}</span>
            <span className="sb-coin-unit">コイン</span>
          </div>

          <div
            className={`sb-fuel-meter ${fuelClass}`}
            role="meter"
            aria-label="燃料残量"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={fuelPct}
          >
            <div className="sb-fuel-header">
              <span className="sb-fuel-label">⛽ 燃料</span>
              <span className="sb-fuel-pct">{fuelPct}%</span>
            </div>
            <div className="sb-fuel-track">
              <div className="sb-fuel-fill" style={{ width: `${fuelPct}%` }} />
            </div>
          </div>
        </div>

        <nav className="sb-topbar-right" aria-label="メニュー操作">
          <button
            type="button"
            className="sb-btn sb-btn-gold"
            onClick={onOpenStudy}
          >
            学習でコイン獲得
          </button>
          <button
            type="button"
            className="sb-btn sb-btn-glass"
            onClick={onOpenGarage}
          >
            ガレージ
          </button>
          <button
            type="button"
            className="sb-btn sb-btn-glass"
            onClick={onCycleCamera}
          >
            視点: {CAMERA_LABELS[cameraMode]}
          </button>
          <button
            type="button"
            className="sb-btn sb-btn-glass"
            onClick={onOpenSettings}
          >
            設定
          </button>
        </nav>
      </header>

      {/* Top-Center Dynamic Banner & Toast */}
      <div className="sb-banner-area">
        {physics.fuel <= 0 ? (
          <div className="sb-banner sb-banner-danger" role="alert">
            <div className="sb-banner-text">
              <span className="sb-banner-badge is-danger">燃料エンプティ</span>
              <strong>燃料切れでエンジンが停止しました</strong>
            </div>
            <button
              type="button"
              className="sb-btn sb-btn-urgent"
              onClick={onOpenRescueQuiz}
            >
              燃料切れ！1問クイズでレスキュー給油
            </button>
          </div>
        ) : nearStop ? (
          <div className={`sb-banner sb-banner-stop is-${physics.parkingQuality}`}>
            <div className="sb-banner-stop-meta">
              <span className="sb-stop-order">停留所 {nearStop.order}</span>
              <strong className="sb-stop-name">{nearStop.name}</strong>
              <span className="sb-stop-landmark">{nearStop.landmark}</span>
              <span className={`sb-parking-pill is-${physics.parkingQuality}`}>
                {physics.parkingQuality === 'perfect'
                  ? 'パーフェクト停車！'
                  : physics.parkingQuality === 'good'
                    ? '停車OK'
                    : '接近中'}
              </span>
            </div>

            {canTakeBusStopQuiz ? (
              <div className="sb-banner-actions">
                {!physics.doorsOpen ? (
                  <>
                    <button
                      type="button"
                      className="sb-btn sb-btn-quiz"
                      onClick={onOpenBusStopQuiz}
                    >
                      乗客クイズに挑戦（燃料回復＋運賃コイン）
                    </button>
                    <span className="sb-banner-subhint">
                      ドアを開けて乗客クイズへ
                    </span>
                  </>
                ) : (
                  <button
                    type="button"
                    className="sb-btn sb-btn-quiz is-pulsing"
                    onClick={onOpenBusStopQuiz}
                  >
                    乗客クイズに挑戦！
                  </button>
                )}
              </div>
            ) : (
              <p className="sb-banner-hint">
                停車枠に合わせてブレーキでしっかり止まろう
              </p>
            )}
          </div>
        ) : null}

        {statusMessage ? (
          <div className="sb-toast" role="status" aria-live="polite">
            {statusMessage}
          </div>
        ) : null}
      </div>

      {/* Top-Right Mini-Map */}
      <aside className="sb-minimap" aria-label="タウンミニマップ">
        <div className="sb-minimap-header">
          <span className="sb-minimap-title">ROUTE MAP</span>
          <span className="sb-minimap-compass" aria-hidden="true">
            N ▲
          </span>
        </div>

        <svg
          className="sb-minimap-svg"
          viewBox={`0 0 ${MAP_SIZE} ${MAP_SIZE}`}
          role="img"
          aria-label="街とバス停のミニマップ"
        >
          <defs>
            <radialGradient id="sb-radar-bg" cx="50%" cy="50%" r="60%">
              <stop offset="0%" stopColor="rgba(22, 34, 51, 0.92)" />
              <stop offset="100%" stopColor="rgba(10, 17, 28, 0.96)" />
            </radialGradient>
          </defs>

          <rect
            x="2"
            y="2"
            width={MAP_SIZE - 4}
            height={MAP_SIZE - 4}
            rx="12"
            fill="url(#sb-radar-bg)"
            stroke="rgba(148, 163, 184, 0.25)"
            strokeWidth="1.5"
          />

          {/* Town road grid lines */}
          <g className="sb-minimap-grid" stroke="rgba(148, 163, 184, 0.22)" strokeWidth="4">
            <line x1={toMapX(0)} y1="12" x2={toMapX(0)} y2={MAP_SIZE - 12} />
            <line x1="12" y1={toMapY(0)} x2={MAP_SIZE - 12} y2={toMapY(0)} />
            <rect
              x={toMapX(70)}
              y={toMapY(70)}
              width={Math.abs(toMapX(-70) - toMapX(70))}
              height={Math.abs(toMapY(-70) - toMapY(70))}
              rx="6"
              fill="none"
              stroke="rgba(148, 163, 184, 0.2)"
              strokeWidth="3"
            />
          </g>

          {/* Subtle crosshairs */}
          <g stroke="rgba(148, 163, 184, 0.1)" strokeWidth="1" strokeDasharray="3 3">
            <line x1={MAP_CENTER} y1="10" x2={MAP_CENTER} y2={MAP_SIZE - 10} />
            <line x1="10" y1={MAP_CENTER} x2={MAP_SIZE - 10} y2={MAP_CENTER} />
          </g>

          {/* Bus stops */}
          {sortedStops.map((stop) => {
            const sx = toMapX(stop.x);
            const sy = toMapY(stop.z);
            const isTarget = targetStop?.id === stop.id;
            const isNear = physics.nearStopId === stop.id;
            const isLastServed = physics.lastServedStopId === stop.id;
            return (
              <g key={stop.id} className="sb-minimap-stop">
                {isTarget ? (
                  <circle
                    cx={sx}
                    cy={sy}
                    r="11"
                    className="sb-minimap-target-ring"
                    fill="none"
                    stroke="#f59e0b"
                    strokeWidth="2"
                  />
                ) : null}
                <circle
                  cx={sx}
                  cy={sy}
                  r={isNear ? 7.5 : 6.5}
                  fill={
                    isNear
                      ? '#22c55e'
                      : isTarget
                        ? '#f59e0b'
                        : isLastServed
                          ? '#64748b'
                          : '#38bdf8'
                  }
                  stroke="#0f172a"
                  strokeWidth="1.5"
                />
                <text
                  x={sx}
                  y={sy + 2.8}
                  textAnchor="middle"
                  fontSize="8"
                  fontWeight="700"
                  fill="#0f172a"
                >
                  {stop.order}
                </text>
              </g>
            );
          })}

          {/* Player Bus Icon (+Z forward -> pointing UP before rotation) */}
          <g transform={`translate(${busMapX}, ${busMapY}) rotate(${busRotateDeg})`}>
            <path
              d="M 0 -17 L -8 -5 L 8 -5 Z"
              fill="rgba(56, 189, 248, 0.25)"
            />
            <rect
              x="-5"
              y="-9"
              width="10"
              height="18"
              rx="3"
              fill={bus.accentColor}
              stroke="#ffffff"
              strokeWidth="1.6"
            />
            <rect x="-3.4" y="-7.2" width="6.8" height="3.2" rx="1" fill="#0f172a" />
            <circle cx="0" cy="-10.5" r="2" fill="#facc15" />
          </g>
        </svg>

        {targetStop ? (
          <div className="sb-minimap-footer">
            <span className="sb-minimap-next-label">つぎの停留所</span>
            <strong className="sb-minimap-next-name">
              {targetStop.order}. {targetStop.name}
            </strong>
          </div>
        ) : null}
      </aside>

      {/* Bottom Cockpit Controls */}
      <div className="sb-cockpit-bottom">
        {/* Bottom-Left Steering Deck */}
        <section className="sb-deck-left" aria-label="ステアリングと灯火スイッチ">
          <div className="sb-dash-switches" role="group" aria-label="ウインカーとライト">
            <button
              type="button"
              className={`sb-switch-btn ${
                physics.turnSignal === 'left' || physics.turnSignal === 'hazard'
                  ? 'is-blinking'
                  : ''
              }`}
              aria-pressed={physics.turnSignal === 'left'}
              aria-label="左ウインカー"
              onClick={() => toggleSignal('left')}
            >
              ◀
            </button>
            <button
              type="button"
              className={`sb-switch-btn sb-switch-hazard ${
                physics.turnSignal === 'hazard' ? 'is-blinking' : ''
              }`}
              aria-pressed={physics.turnSignal === 'hazard'}
              aria-label="ハザードランプ"
              onClick={() => toggleSignal('hazard')}
            >
              △
            </button>
            <button
              type="button"
              className={`sb-switch-btn ${
                physics.turnSignal === 'right' || physics.turnSignal === 'hazard'
                  ? 'is-blinking'
                  : ''
              }`}
              aria-pressed={physics.turnSignal === 'right'}
              aria-label="右ウインカー"
              onClick={() => toggleSignal('right')}
            >
              ▶
            </button>
            <button
              type="button"
              className={`sb-switch-btn sb-switch-light ${
                physics.headlightsOn ? 'is-active' : ''
              }`}
              aria-pressed={physics.headlightsOn}
              aria-label="ヘッドライト"
              onClick={onToggleHeadlights}
            >
              ☀
            </button>
          </div>

          {controlStyle === 'wheel' ? (
            <div
              className={`sb-steering-wheel ${wheelGrabbed ? 'is-grabbed' : ''}`}
              role="slider"
              aria-label="ステアリングハンドル"
              aria-valuemin={-100}
              aria-valuemax={100}
              aria-valuenow={Math.round(physics.steerNormalized * 100)}
              tabIndex={0}
              style={{ touchAction: 'none' }}
              onPointerDown={handleWheelPointerDown}
              onPointerMove={handleWheelPointerMove}
              onPointerUp={(e) => releaseWheel(e.pointerId)}
              onPointerCancel={(e) => releaseWheel(e.pointerId)}
              onLostPointerCapture={(e) => releaseWheel(e.pointerId)}
            >
              <svg
                className="sb-wheel-svg"
                viewBox="0 0 180 180"
                style={{ transform: `rotate(${wheelAngleDeg}deg)` }}
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="sb-wheel-rim" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#334155" />
                    <stop offset="50%" stopColor="#0f172a" />
                    <stop offset="100%" stopColor="#1e293b" />
                  </linearGradient>
                  <radialGradient id="sb-wheel-hub" cx="40%" cy="35%" r="65%">
                    <stop offset="0%" stopColor="#475569" />
                    <stop offset="100%" stopColor="#0f172a" />
                  </radialGradient>
                </defs>

                {/* Outer rim */}
                <circle
                  cx="90"
                  cy="90"
                  r="74"
                  fill="none"
                  stroke="url(#sb-wheel-rim)"
                  strokeWidth="18"
                />
                <circle
                  cx="90"
                  cy="90"
                  r="74"
                  fill="none"
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="2"
                />
                {/* Top center marker */}
                <rect x="85" y="9" width="10" height="14" rx="3" fill="#f59e0b" />

                {/* Grip accents */}
                <path
                  d="M 22 66 A 74 74 0 0 0 22 114"
                  fill="none"
                  stroke="#475569"
                  strokeWidth="6"
                  strokeLinecap="round"
                />
                <path
                  d="M 158 66 A 74 74 0 0 1 158 114"
                  fill="none"
                  stroke="#475569"
                  strokeWidth="6"
                  strokeLinecap="round"
                />

                {/* 3 bus wheel spokes */}
                <line x1="25" y1="90" x2="155" y2="90" stroke="#1e293b" strokeWidth="14" strokeLinecap="round" />
                <line x1="90" y1="92" x2="90" y2="156" stroke="#1e293b" strokeWidth="16" strokeLinecap="round" />

                {/* Center horn pad */}
                <circle
                  cx="90"
                  cy="90"
                  r="26"
                  fill="url(#sb-wheel-hub)"
                  stroke="#64748b"
                  strokeWidth="2"
                />
                <text
                  x="90"
                  y="93"
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight="700"
                  letterSpacing="1"
                  fill="#e2e8f0"
                >
                  BUS
                </text>
              </svg>
              <span className="sb-wheel-caption">左右にドラッグでハンドル操作</span>
            </div>
          ) : (
            <div className="sb-steer-buttons" role="group" aria-label="左右ステアリングボタン">
              <button
                type="button"
                className={`sb-steer-btn ${leftPressed ? 'is-pressed' : ''}`}
                style={{ touchAction: 'none' }}
                onPointerDown={handleLeftSteerDown}
                onPointerUp={(e) => handleLeftSteerUp(e.pointerId)}
                onPointerCancel={(e) => handleLeftSteerUp(e.pointerId)}
                onLostPointerCapture={(e) => handleLeftSteerUp(e.pointerId)}
              >
                ◀ 左
              </button>
              <button
                type="button"
                className={`sb-steer-btn ${rightPressed ? 'is-pressed' : ''}`}
                style={{ touchAction: 'none' }}
                onPointerDown={handleRightSteerDown}
                onPointerUp={(e) => handleRightSteerUp(e.pointerId)}
                onPointerCancel={(e) => handleRightSteerUp(e.pointerId)}
                onLostPointerCapture={(e) => handleRightSteerUp(e.pointerId)}
              >
                右 ▶
              </button>
            </div>
          )}
        </section>

        {/* Bottom-Center Instrument Cluster & Multi-Gear Shifter Console */}
        <section className="sb-deck-center" aria-label="計器パネルとシフトコンソール">
          <div className="sb-cluster">
            <div className="sb-cluster-main">
              <div className="sb-speedo" aria-label={`速度 ${speedDisplay} km/h`}>
                <span className="sb-speedo-value">{speedDisplay}</span>
                <span className="sb-speedo-unit">km/h</span>
              </div>

              <div
                className={`sb-gear-readout ${gearToneClass}`}
                aria-label={`現在のギア ${gearReadout}`}
              >
                <span className="sb-gear-mode-tag">{physics.transmission}</span>
                <strong className="sb-gear-value">{gearReadout}</strong>
              </div>

              <div className="sb-cluster-status">
                <span className={`sb-shift-advice ${shiftAdviceInfo.toneClass}`}>
                  {shiftAdviceInfo.label}
                </span>
                <span className="sb-rpm-text">{Math.round(physics.rpm)} RPM</span>
              </div>
            </div>

            {/* Segmented RPM Tachometer Bar */}
            <div
              className="sb-rpm-meter"
              role="meter"
              aria-label="エンジン回転数"
              aria-valuemin={RPM_MIN}
              aria-valuemax={RPM_MAX}
              aria-valuenow={Math.round(physics.rpm)}
            >
              {Array.from({ length: RPM_SEGMENTS }, (_, idx) => {
                const segRpm =
                  RPM_MIN + ((idx + 1) / RPM_SEGMENTS) * (RPM_MAX - RPM_MIN);
                const zoneClass =
                  segRpm > 2650
                    ? 'is-redline'
                    : segRpm >= 1100 && segRpm <= 2300
                      ? 'is-eco'
                      : segRpm > 2300
                        ? 'is-warn'
                        : 'is-idle';
                const isLit = idx < activeRpmSegments;
                return (
                  <span
                    key={idx}
                    className={`sb-rpm-seg ${zoneClass} ${isLit ? 'is-lit' : ''}`}
                  />
                );
              })}
            </div>
          </div>

          {/* Interactive Shift Gate & Lever Console */}
          <div className="sb-shifter" role="group" aria-label="ギアシフト操作">
            <div className="sb-shifter-top">
              <button
                type="button"
                className={`sb-trans-toggle is-${physics.transmission.toLowerCase()}`}
                onClick={onToggleTransmission}
                title="AT / MT を切り替え"
              >
                <span className={physics.transmission === 'AT' ? 'is-current' : ''}>
                  AT
                </span>
                <span className="sb-trans-divider">/</span>
                <span className={physics.transmission === 'MT' ? 'is-current' : ''}>
                  MT
                </span>
              </button>

              <div className="sb-gear-gate">
                {(physics.transmission === 'AT' ? AT_GATES : MT_GATES).map((gate) => {
                  const isActive = physics.gear === gate;
                  return (
                    <button
                      key={gate}
                      type="button"
                      className={`sb-gear-btn ${isActive ? 'is-active' : ''} ${
                        gate === 'R' ? 'is-rev' : gate === 'P' ? 'is-park' : ''
                      }`}
                      aria-pressed={isActive}
                      onClick={() => onShiftGear(gate)}
                    >
                      {gate}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sb-shift-paddles">
              <button
                type="button"
                className="sb-paddle-btn sb-paddle-down"
                onClick={onShiftDown}
                aria-label="シフトダウン"
              >
                SHIFT −
              </button>
              <button
                type="button"
                className="sb-paddle-btn sb-paddle-up"
                onClick={onShiftUp}
                aria-label="シフトアップ"
              >
                SHIFT +
              </button>
            </div>
          </div>
        </section>

        {/* Bottom-Right Pedal & Bus Utility Deck */}
        <section className="sb-deck-right" aria-label="ペダルと車両装備">
          <div className="sb-utility-row" role="group" aria-label="ドア・クラクション・復帰">
            <button
              type="button"
              className={`sb-util-btn sb-util-door ${physics.doorsOpen ? 'is-open' : ''}`}
              aria-pressed={physics.doorsOpen}
              onClick={onToggleDoors}
            >
              <span className="sb-util-led" aria-hidden="true" />
              <span>{physics.doorsOpen ? 'ドア開' : 'ドア閉'}</span>
            </button>
            <button
              type="button"
              className="sb-util-btn sb-util-horn"
              onClick={onHorn}
            >
              クラクション
            </button>
            <button
              type="button"
              className="sb-util-btn sb-util-reset"
              onClick={onResetPosition}
            >
              道路復帰
            </button>
          </div>

          <div className="sb-pedals" role="group" aria-label="ブレーキとアクセルペダル">
            <button
              type="button"
              className={`sb-pedal sb-pedal-brake ${
                brakePressed || physics.brakeLightOn ? 'is-pressed' : ''
              }`}
              style={{ touchAction: 'none' }}
              onPointerDown={handleBrakeDown}
              onPointerUp={(e) => handleBrakeUp(e.pointerId)}
              onPointerCancel={(e) => handleBrakeUp(e.pointerId)}
              onLostPointerCapture={(e) => handleBrakeUp(e.pointerId)}
            >
              <span className="sb-pedal-tread" aria-hidden="true" />
              <span className="sb-pedal-en">BRAKE</span>
              <span className="sb-pedal-ja">ブレーキ</span>
            </button>

            <button
              type="button"
              className={`sb-pedal sb-pedal-accel ${accelPressed ? 'is-pressed' : ''}`}
              style={{ touchAction: 'none' }}
              onPointerDown={handleAccelDown}
              onPointerUp={(e) => handleAccelUp(e.pointerId)}
              onPointerCancel={(e) => handleAccelUp(e.pointerId)}
              onLostPointerCapture={(e) => handleAccelUp(e.pointerId)}
            >
              <span className="sb-pedal-tread" aria-hidden="true" />
              <span className="sb-pedal-en">ACCEL</span>
              <span className="sb-pedal-ja">アクセル</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
