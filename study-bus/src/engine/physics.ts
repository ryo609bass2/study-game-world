import type {
  BusPhysicsState,
  BusSpec,
  CityMapLayout,
  DriveInput,
  GearPosition,
  MapCollider,
  ShiftAdvice,
  TransmissionMode,
} from '../types/game.ts'

const IDLE_RPM = 650
const REDLINE_RPM = 3150
const DOOR_SPEED_KMH = 2.5
const MAX_SUBSTEP = 1 / 60
const KMH_PER_MS = 3.6
const DEGREE = Math.PI / 180

/** Each band's thresholds are fractions of the vehicle's maximum forward speed. */
export const GEAR_SPEED_BANDS = [
  { gear: 1, upshift: 0.20, downshift: 0, redline: 0.29, torque: 1.12 },
  { gear: 2, upshift: 0.36, downshift: 0.14, redline: 0.52, torque: 1.03 },
  { gear: 3, upshift: 0.54, downshift: 0.28, redline: 0.77, torque: 0.95 },
  { gear: 4, upshift: 0.73, downshift: 0.44, redline: 1.03, torque: 0.87 },
  { gear: 5, upshift: 1, downshift: 0.61, redline: 1.20, torque: 0.81 },
] as const

const REVERSE_BAND = { redline: 1, torque: 0.8 }
const AT_GATES: readonly GearPosition[] = ['P', 'R', 'N', 'D']
const FORWARD_GATES = ['1', '2', '3', '4', '5'] as const
const MT_GATES: readonly GearPosition[] = ['P', 'R', 'N', ...FORWARD_GATES]

interface Spawn {
  x: number
  z: number
  heading: number
}

interface GearChange {
  state: BusPhysicsState
  changed: boolean
  reason?: string
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function approach(value: number, target: number, response: number, dt: number): number {
  return target + (value - target) * Math.exp(-response * dt)
}

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle))
}

export function createInitialPhysicsState(spawn: Spawn, transmission: TransmissionMode): BusPhysicsState {
  return {
    ...spawn,
    speedMs: 0,
    speedKmh: 0,
    steerNormalized: 0,
    wheelSteerRad: 0,
    wheelSpinRad: 0,
    transmission,
    gear: transmission === 'AT' ? 'D' : '1',
    activeGear: 1,
    rpm: IDLE_RPM,
    shiftAdvice: 'ok',
    fuel: 100,
    doorsOpen: false,
    turnSignal: 'off',
    headlightsOn: false,
    brakeLightOn: false,
    reverseLightOn: false,
    distanceMeters: 0,
    ecoScore: 100,
    colliding: false,
    nearStopId: null,
    parkingQuality: 'none',
    lastServedStopId: null,
  }
}

function getShiftAdvice(state: BusPhysicsState): ShiftAdvice {
  if (state.doorsOpen) return 'door-open'
  if (state.gear === 'P') return 'in-park'
  if (state.gear === 'N') return 'in-neutral'
  if (state.gear === 'D' || state.fuel <= 0) return 'ok'
  if (state.activeGear >= 1 && state.activeGear < 5 && state.rpm > 2450) return 'shift-up'
  if (state.activeGear > 1 && state.rpm < 950 && state.speedKmh > 1.5) return 'shift-down'
  return 'ok'
}

export function setGear(state: BusPhysicsState, gear: GearPosition): GearChange {
  if (gear === state.gear) return { state, changed: false }
  if (gear === 'D' && state.transmission === 'MT') {
    return { state, changed: false, reason: 'MTでは1〜5速を選んでください。' }
  }

  const speedKmh = Math.max(state.speedKmh, Math.abs(state.speedMs) * KMH_PER_MS)
  if (gear === 'P' && speedKmh > 3) {
    return { state, changed: false, reason: '3 km/h以下まで減速してからPに入れてください。' }
  }

  const forward = gear === 'D' || FORWARD_GATES.some(position => position === gear)
  const movingInReverse = state.speedMs < 0 || (state.speedMs === 0 && state.gear === 'R')
  if (speedKmh > 4 && ((gear === 'R' && !movingInReverse) || (forward && movingInReverse))) {
    return { state, changed: false, reason: '4 km/h以下まで減速してから進行方向を切り替えてください。' }
  }

  const activeGear = gear === 'D' ? Math.max(1, state.activeGear)
    : gear === 'R' ? -1
    : forward ? Number(gear) : 0
  const next = { ...state, gear, activeGear, reverseLightOn: gear === 'R' }
  next.shiftAdvice = getShiftAdvice(next)
  return { state: next, changed: true }
}

function shift(state: BusPhysicsState, direction: -1 | 1): GearChange {
  const gates = state.transmission === 'MT' ? MT_GATES
    : AT_GATES.includes(state.gear) ? AT_GATES : FORWARD_GATES
  const index = (gates as readonly GearPosition[]).indexOf(state.gear)
  const gear = gates[index + direction]
  return gear === undefined ? { state, changed: false } : setGear(state, gear)
}

export function shiftUp(state: BusPhysicsState): GearChange {
  return shift(state, 1)
}

export function shiftDown(state: BusPhysicsState): GearChange {
  return shift(state, -1)
}

export function setTransmissionMode(state: BusPhysicsState, mode: TransmissionMode): BusPhysicsState {
  if (state.transmission === mode) return state
  const next = { ...state, transmission: mode }
  if (mode === 'MT' && state.gear === 'D') {
    return setGear(next, FORWARD_GATES[clamp(state.activeGear, 1, 5) - 1]).state
  }
  if (mode === 'AT' && state.activeGear > 0) return setGear(next, 'D').state
  return next
}

export function toggleDoors(state: BusPhysicsState): { state: BusPhysicsState; toggled: boolean; reason?: string } {
  if (!state.doorsOpen && Math.max(state.speedKmh, Math.abs(state.speedMs) * KMH_PER_MS) >= DOOR_SPEED_KMH) {
    return { state, toggled: false, reason: '2.5 km/h未満まで減速してからドアを開けてください。' }
  }
  const next = { ...state, doorsOpen: !state.doorsOpen }
  next.shiftAdvice = getShiftAdvice(next)
  return { state: next, toggled: true }
}

function getAutomaticGear(activeGear: number, speedFraction: number): number {
  let gear = clamp(activeGear, 1, 5)
  while (gear > 1 && speedFraction < GEAR_SPEED_BANDS[gear - 1].downshift) gear -= 1
  while (gear < 5 && speedFraction >= GEAR_SPEED_BANDS[gear - 1].upshift) gear += 1
  return gear
}

interface Footprint {
  sin: number
  cos: number
  halfWidth: number
  halfLength: number
  extentX: number
  extentZ: number
}

function getFootprint(heading: number, bus: BusSpec): Footprint {
  const sin = Math.sin(heading)
  const cos = Math.cos(heading)
  const halfWidth = bus.width / 2
  const halfLength = bus.length / 2
  return {
    sin,
    cos,
    halfWidth,
    halfLength,
    extentX: Math.abs(cos) * halfWidth + Math.abs(sin) * halfLength,
    extentZ: Math.abs(sin) * halfWidth + Math.abs(cos) * halfLength,
  }
}

function pushOutOfCollider(state: BusPhysicsState, collider: MapCollider, footprint: Footprint): boolean {
  const { halfWidth, halfDepth } = collider
  const { sin, cos, extentX, extentZ } = footprint
  const dx = state.x - collider.x
  const dz = state.z - collider.z
  const overlapX = extentX + halfWidth - Math.abs(dx)
  const overlapZ = extentZ + halfDepth - Math.abs(dz)
  if (overlapX <= 0 || overlapZ <= 0) return false

  const leftDistance = dx * cos - dz * sin
  const forwardDistance = dx * sin + dz * cos
  const overlapLeft = footprint.halfWidth + halfWidth * Math.abs(cos) + halfDepth * Math.abs(sin) - Math.abs(leftDistance)
  const overlapForward = footprint.halfLength + halfWidth * Math.abs(sin) + halfDepth * Math.abs(cos) - Math.abs(forwardDistance)
  if (overlapLeft <= 0 || overlapForward <= 0) return false

  // Minimum translation along a separating axis preserves motion along the surface.
  let axisX = 1
  let axisZ = 0
  let distance = dx
  let overlap = overlapX
  if (overlapZ < overlap) {
    axisX = 0
    axisZ = 1
    distance = dz
    overlap = overlapZ
  }
  if (overlapLeft < overlap) {
    axisX = cos
    axisZ = -sin
    distance = leftDistance
    overlap = overlapLeft
  }
  if (overlapForward < overlap) {
    axisX = sin
    axisZ = cos
    distance = forwardDistance
    overlap = overlapForward
  }
  const push = (overlap + 0.001) * (distance < 0 ? -1 : 1)
  state.x += axisX * push
  state.z += axisZ * push
  return true
}

function resolveCollisions(state: BusPhysicsState, bus: BusSpec, layout: CityMapLayout): boolean {
  const footprint = getFootprint(state.heading, bus)
  const boundX = Math.max(0, layout.worldHalfSize - footprint.extentX)
  const boundZ = Math.max(0, layout.worldHalfSize - footprint.extentZ)
  let collided = false

  for (let attempt = 0; attempt < 3; attempt += 1) {
    let adjusted = false
    for (const collider of layout.colliders) {
      if (pushOutOfCollider(state, collider, footprint)) adjusted = true
    }

    const x = clamp(state.x, -boundX, boundX)
    const z = clamp(state.z, -boundZ, boundZ)
    if (!adjusted && x === state.x && z === state.z) break
    state.x = x
    state.z = z
    collided = true
  }

  return collided
}

function detectBusStop(state: BusPhysicsState, layout: CityMapLayout): void {
  state.nearStopId = null
  state.parkingQuality = 'none'
  let nearestDistance = Infinity
  const qualityRank = { none: 0, approaching: 1, good: 2, perfect: 3 }

  for (const stop of layout.stops) {
    const dx = state.x - stop.x
    const dz = state.z - stop.z
    const distance = Math.hypot(dx, dz)
    const sin = Math.sin(stop.heading)
    const cos = Math.cos(stop.heading)
    const lateral = Math.abs(dx * cos - dz * sin)
    const longitudinal = Math.abs(dx * sin + dz * cos)
    const inside = lateral <= stop.width / 2 && longitudinal <= stop.length / 2
    if (distance > 18 && !inside) continue

    const angle = Math.abs(wrapAngle(state.heading - stop.heading))
    let quality: BusPhysicsState['parkingQuality'] = 'approaching'
    if (inside && state.speedKmh < DOOR_SPEED_KMH && angle <= 35 * DEGREE) quality = 'good'
    if (quality === 'good' && state.speedKmh < 1.5 && angle <= 14 * DEGREE
      && lateral <= stop.width * 0.22 && longitudinal <= stop.length * 0.23) {
      quality = 'perfect'
    }
    if (qualityRank[quality] < qualityRank[state.parkingQuality]
      || (quality === state.parkingQuality && distance >= nearestDistance)) continue

    state.nearStopId = stop.id
    state.parkingQuality = quality
    nearestDistance = distance
  }
}

function stepMotion(
  state: BusPhysicsState,
  input: DriveInput,
  bus: BusSpec,
  layout: CityMapLayout,
  dt: number,
): void {
  const oldX = state.x
  const oldZ = state.z
  const oldSpeed = state.speedMs
  const speed = Math.abs(oldSpeed)
  const speedFraction = clamp(speed * KMH_PER_MS / bus.maxSpeedKmh, 0, 1)
  const steeringResponse = input.steer === 0 ? 3.6 + speedFraction * 3.2 : 7.2
  state.steerNormalized = approach(state.steerNormalized, input.steer, steeringResponse, dt)
  state.wheelSteerRad = -state.steerNormalized * bus.maxSteerAngle

  if (state.gear === 'D') state.activeGear = getAutomaticGear(state.activeGear, speedFraction)
  const reverse = state.activeGear === -1
  const direction = Math.sign(state.activeGear)
  const band = reverse ? REVERSE_BAND : GEAR_SPEED_BANDS[state.activeGear - 1]
  const driveSpeedLimit = (reverse ? Math.min(15, bus.maxSpeedKmh * 0.23) : bus.maxSpeedKmh) / KMH_PER_MS
  const bandSpeed = band ? oldSpeed * direction / (driveSpeedLimit * band.redline) : 0
  const throttle = state.fuel > 0 && !state.doorsOpen ? input.throttle : 0
  const forcedBrake = state.gear === 'P' || state.doorsOpen || input.handbrake
  const brake = Math.max(input.brake, forcedBrake ? (state.doorsOpen && !input.handbrake ? 0.55 : 1) : 0)

  let power = 0
  if (band && !forcedBrake && brake === 0) {
    const loadRpm = IDLE_RPM + clamp(bandSpeed, 0, 1) * (REDLINE_RPM - IDLE_RPM)
    const lowRpmTorque = clamp(0.65 + (loadRpm - IDLE_RPM) / 1350, 0.65, 1)
    const limiter = clamp((1 - bandSpeed) / 0.09, 0, 1)
    power = direction * throttle * bus.acceleration * band.torque * lowRpmTorque * limiter
  }

  let nextSpeed = oldSpeed + power * dt
  const resistance = 0.14 + speed * 0.017 + speed * speed * 0.00065
  const deceleration = resistance + bus.brakeForce * brake
  nextSpeed = Math.sign(nextSpeed) * Math.max(0, Math.abs(nextSpeed) - deceleration * dt)
  nextSpeed = clamp(nextSpeed, -Math.min(15, bus.maxSpeedKmh * 0.23) / KMH_PER_MS, bus.maxSpeedKmh / KMH_PER_MS)

  const travel = (oldSpeed + nextSpeed) * 0.5 * dt
  const headingDelta = travel / bus.wheelbase * Math.tan(state.wheelSteerRad)
  const midHeading = state.heading + headingDelta / 2
  const newHeading = state.heading + headingDelta
  const rearAxleToCenter = bus.length / 2 - bus.rearOverhang
  // Integrate the rear axle and then translate to the visual center of the body.
  state.x += travel * Math.sin(midHeading) + rearAxleToCenter * (Math.sin(newHeading) - Math.sin(state.heading))
  state.z += travel * Math.cos(midHeading) + rearAxleToCenter * (Math.cos(newHeading) - Math.cos(state.heading))
  state.heading = wrapAngle(newHeading)

  let rollingTravel = travel
  if (resolveCollisions(state, bus, layout)) {
    state.colliding = true
    const forwardTravel = (state.x - oldX) * Math.sin(midHeading) + (state.z - oldZ) * Math.cos(midHeading)
    const fraction = travel === 0 ? 0 : clamp(forwardTravel / travel, 0, 1)
    nextSpeed *= fraction
    rollingTravel *= fraction
  }
  state.speedMs = nextSpeed
  state.speedKmh = Math.abs(nextSpeed) * KMH_PER_MS
  state.wheelSpinRad += rollingTravel / bus.wheelRadius
  state.distanceMeters += Math.abs(rollingTravel)

  if (state.gear === 'D') state.activeGear = getAutomaticGear(state.activeGear, state.speedKmh / bus.maxSpeedKmh)
  const engagedBand = reverse ? REVERSE_BAND : GEAR_SPEED_BANDS[state.activeGear - 1]
  const engagement = engagedBand ? state.speedKmh / KMH_PER_MS / (driveSpeedLimit * engagedBand.redline) : 0
  const revAtLowSpeed = engagedBand ? 525 * Math.max(0, 1 - engagement * 2) : 2100
  const targetRpm = IDLE_RPM + engagement * (REDLINE_RPM - IDLE_RPM) + throttle * revAtLowSpeed
  state.rpm = state.fuel > 0 ? approach(state.rpm, clamp(targetRpm, IDLE_RPM, REDLINE_RPM), 9, dt) : IDLE_RPM
  state.brakeLightOn = brake > 0
  state.reverseLightOn = reverse

  const overRev = clamp((state.rpm - 2300) / 850, 0, 1)
  const lugging = state.activeGear > 1 && state.speedKmh > 1.5 ? clamp((1100 - state.rpm) / 450, 0, 1) : 0
  const stationaryRev = engagement === 0 ? throttle * 0.025 : 0
  const fuelUsed = 0.012 * dt + Math.abs(rollingTravel) * 0.0095
    + throttle * (0.11 + 0.055 * overRev + 0.035 * lugging + stationaryRev) * dt
  state.fuel = Math.max(0, state.fuel - fuelUsed / bus.fuelEfficiency)

  const ecoPenalty = throttle * (overRev * 22 + lugging * 30) + brake * speedFraction * 15
  state.ecoScore = approach(state.ecoScore, 100 - ecoPenalty, 0.45, dt)
}

export function stepBusPhysics(
  state: BusPhysicsState,
  input: DriveInput,
  bus: BusSpec,
  layout: CityMapLayout,
  dt: number,
): BusPhysicsState {
  if (!Number.isFinite(dt) || dt < 0) return state

  const next = { ...state, colliding: false }
  const normalizedInput = {
    steer: clamp(input.steer, -1, 1),
    throttle: clamp(input.throttle, 0, 1),
    brake: clamp(input.brake, 0, 1),
    handbrake: input.handbrake,
  }
  const duration = Math.min(dt, 1)
  const substeps = Math.ceil(duration / MAX_SUBSTEP)
  for (let step = 0; step < substeps; step += 1) {
    stepMotion(next, normalizedInput, bus, layout, duration / substeps)
  }
  next.shiftAdvice = getShiftAdvice(next)
  detectBusStop(next, layout)
  return next
}

export function refuelBus(state: BusPhysicsState, amount: number, servedStopId?: string): BusPhysicsState {
  return {
    ...state,
    fuel: clamp(state.fuel + (Number.isFinite(amount) ? Math.max(0, amount) : 0), 0, 100),
    lastServedStopId: servedStopId ?? state.lastServedStopId,
  }
}

export function resetBusToSpawn(state: BusPhysicsState, spawn: Spawn): BusPhysicsState {
  return {
    ...createInitialPhysicsState(spawn, state.transmission),
    fuel: state.fuel,
    distanceMeters: state.distanceMeters,
    ecoScore: state.ecoScore,
    headlightsOn: state.headlightsOn,
    lastServedStopId: state.lastServedStopId,
  }
}
