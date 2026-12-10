/**
 * STUDY BUS 共通型定義・座標系規約
 * ---------------------------------------------------------------------------
 * 【座標系規約（3Dエンジンと物理エンジンで厳密に統一）】
 * - ワールド座標系: 右手系。Y 軸が上（地面は Y = 0）、X・Z が水平面。
 * - 車両の向き heading (rad):
 *     heading = 0 のとき +Z 方向を向く。
 *     前進単位ベクトル = (Math.sin(heading), 0, Math.cos(heading))
 *     Three.js の mesh.rotation.y = heading と完全一致する。
 * - 車両ローカル座標系:
 *     +Z = 前方（フロントガラス側）
 *     -Z = 後方（リア側）
 *     +Y = 上方向
 *     +X = 車両左側（日本仕様のため乗降ドア側）
 *     -X = 車両右側（日本仕様のため運転席側）
 * - ステアリング入力 steer (-1 .. +1):
 *     -1 = 左に全開 / 0 = 直進 / +1 = 右に全開
 *     前輪メッシュの rotation.y（wheelSteerRad）は左切りが正 (+)、右切りが負 (-)。
 */

export type BusId =
  | 'community'
  | 'mid-route'
  | 'large-route'
  | 'highway'
  | 'deluxe-tour'
  | 'double-decker';

export type BusVisualStyle =
  | 'community'
  | 'route'
  | 'highway'
  | 'tour'
  | 'double-decker';

export interface BusSpec {
  id: BusId;
  tier: 1 | 2 | 3 | 4 | 5 | 6;
  name: string;
  shortName: string;
  category: string;
  price: number;
  description: string;
  unlockTip: string;
  // Dimensions in meters
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  frontOverhang: number;
  rearOverhang: number;
  wheelRadius: number;
  // Driving performance
  maxSpeedKmh: number;
  acceleration: number; // m/s^2 baseline at 1st/2nd gear
  brakeForce: number; // m/s^2
  maxSteerAngle: number; // radians
  turnRadiusMeters: number;
  capacity: number;
  fareMultiplier: number; // coin multiplier at bus stops
  fuelCapacity: number; // nominal tank size for display (L)
  fuelEfficiency: number; // higher = slower fuel drain
  // Camera & visual styling
  cockpitEyeHeight: number;
  cockpitEyeZ: number; // local +Z position of driver's eyes
  cockpitEyeX: number; // local -X position (right-hand drive in Japan)
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  roofColor: string;
  interiorColor: string;
  destinationText: string;
  style: BusVisualStyle;
}

export type TransmissionMode = 'AT' | 'MT';

export type GearPosition =
  | 'P'
  | 'R'
  | 'N'
  | 'D'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5';

export type ShiftAdvice =
  | 'ok'
  | 'shift-up'
  | 'shift-down'
  | 'in-neutral'
  | 'in-park'
  | 'door-open';

export type TurnSignal = 'off' | 'left' | 'right' | 'hazard';

export type CameraMode = 'chase' | 'cockpit' | 'hood' | 'overhead' | 'orbit';

export interface DriveInput {
  /** -1 = full left, 0 = straight, +1 = full right */
  steer: number;
  /** 0..1 */
  throttle: number;
  /** 0..1 */
  brake: number;
  handbrake: boolean;
}

export type SocialUnitId = 'S01' | 'S02' | 'S03' | 'S04';

export interface SocialUnitMeta {
  id: SocialUnitId;
  code: string;
  name: string;
  shortName: string;
  description: string;
  color: string;
}

export interface BusStopZone {
  id: string;
  name: string;
  landmark: string;
  themeUnitId: SocialUnitId;
  x: number;
  z: number;
  /** Direction the bus should face when parked at this stop (radians) */
  heading: number;
  length: number;
  width: number;
  order: number;
}

export interface MapCollider {
  id: string;
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
  kind: 'building' | 'prop' | 'boundary';
}

export interface CityMapLayout {
  worldHalfSize: number;
  spawn: { x: number; z: number; heading: number };
  stops: BusStopZone[];
  colliders: MapCollider[];
}

export type ParkingQuality = 'none' | 'approaching' | 'good' | 'perfect';

export interface BusPhysicsState {
  x: number;
  z: number;
  heading: number;
  /** Signed forward velocity in m/s (+ forward, - reverse) */
  speedMs: number;
  /** Absolute speed in km/h */
  speedKmh: number;
  /** Normalized steering wheel state: -1 (left) .. +1 (right) */
  steerNormalized: number;
  /** Front wheel yaw angle in radians: + left, - right */
  wheelSteerRad: number;
  /** Cumulative wheel rotation angle in radians */
  wheelSpinRad: number;
  transmission: TransmissionMode;
  /** Selected shifter gate position */
  gear: GearPosition;
  /** Engaged internal gear: -1 reverse, 0 neutral/park, 1..5 forward */
  activeGear: number;
  /** Engine speed in RPM (650..3200 diesel bus range) */
  rpm: number;
  shiftAdvice: ShiftAdvice;
  /** Remaining fuel percentage 0..100 */
  fuel: number;
  doorsOpen: boolean;
  turnSignal: TurnSignal;
  headlightsOn: boolean;
  brakeLightOn: boolean;
  reverseLightOn: boolean;
  /** Total distance traveled in this session (meters) */
  distanceMeters: number;
  /** Smooth driving / optimal shifting score 0..100 */
  ecoScore: number;
  colliding: boolean;
  nearStopId: string | null;
  parkingQuality: ParkingQuality;
  /** Last visited stop id to encourage visiting next stops */
  lastServedStopId: string | null;
}

export type Difficulty = 'basic' | 'standard' | 'challenge';

export interface SocialQuestion {
  id: string;
  unitId: SocialUnitId;
  difficulty: Difficulty;
  prompt: string;
  choices: [string, string, string, string];
  answerIndex: 0 | 1 | 2 | 3;
  hint: string;
  explanation: string;
  keyword: string;
}

export type StudyMode = 'lesson' | 'bus-stop' | 'rescue';

export interface StudyAnswerRecord {
  questionId: string;
  unitId: SocialUnitId;
  selectedIndex: number;
  correctIndex: number;
  correct: boolean;
  usedHint: boolean;
  coinsAwarded: number;
}

export interface StudySessionState {
  id: string;
  mode: StudyMode;
  unitIds: SocialUnitId[];
  questions: SocialQuestion[];
  currentIndex: number;
  answers: StudyAnswerRecord[];
  streak: number;
  maxStreak: number;
  coinsEarned: number;
  fuelRestored: number;
  completed: boolean;
  busStopId?: string;
  busStopName?: string;
  parkingQuality?: 'good' | 'perfect';
  fareMultiplier?: number;
}

export type ControlStyle = 'wheel' | 'buttons';

export interface GameSettings {
  controlStyle: ControlStyle;
  defaultTransmission: TransmissionMode;
  textScale: 1 | 1.15 | 1.3;
  reduceMotion: boolean;
  soundEnabled: boolean;
  volume: number;
  guestMode: boolean;
}

export interface SaveData {
  version: 1;
  coins: number;
  totalCoinsEarned: number;
  unlockedBuses: BusId[];
  selectedBusId: BusId;
  totalDistanceKm: number;
  totalStopsServed: number;
  questionsAnswered: number;
  questionsCorrect: number;
  wrongQuestionIds: string[];
  masteredQuestionIds: string[];
  unitCorrectCounts: Record<SocialUnitId, number>;
  settings: GameSettings;
  updatedAt: string;
}

export type AppScreen = 'drive' | 'garage' | 'study' | 'settings';
