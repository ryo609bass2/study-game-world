import assert from 'node:assert/strict'
import { test } from 'node:test'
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
} from '../src/engine/physics.ts'
import { CITY_MAP_LAYOUT } from '../src/engine/cityScene.ts'
import { BUS_CATALOG, getBusById, getNextLockedBus } from '../src/game/buses.ts'
import { BusAudioEngine } from '../src/game/sound.ts'
import type { BusPhysicsState, BusSpec, CityMapLayout, DriveInput } from '../src/types/game.ts'

const spawn = { x: 0, z: 0, heading: 0 }
const openMap: CityMapLayout = { worldHalfSize: 20_000, spawn, stops: [], colliders: [] }
const idle: DriveInput = { throttle: 0, brake: 0, steer: 0, handbrake: false }
const drive = { ...idle, throttle: 1 }
const community = getBusById('community')
const doubleDecker = getBusById('double-decker')

function atSpeed(state: BusPhysicsState, kmh: number): BusPhysicsState {
  return { ...state, speedMs: kmh / 3.6, speedKmh: Math.abs(kmh) }
}

function simulate(state: BusPhysicsState, input: DriveInput, seconds: number, bus = community): BusPhysicsState {
  for (let frame = 0; frame < seconds * 60; frame += 1) {
    state = stepBusPhysics(state, input, bus, openMap, 1 / 60)
  }
  return state
}

test('the six bus tiers match their catalog values and scale up in size and turning radius', () => {
  const values = BUS_CATALOG.map(bus => [
    bus.id, bus.tier, bus.price, bus.length, bus.width, bus.height, bus.wheelbase,
    bus.maxSpeedKmh, bus.capacity, bus.fareMultiplier, bus.turnRadiusMeters,
  ])
  assert.deepEqual(values, [
    ['community', 1, 0, 6.9, 2.08, 2.75, 3.8, 58, 28, 1, 5.6],
    ['mid-route', 2, 120, 9, 2.35, 3.05, 4.6, 64, 55, 1.35, 7.2],
    ['large-route', 3, 300, 10.8, 2.5, 3.15, 5.5, 68, 78, 1.75, 8.9],
    ['highway', 4, 550, 11.6, 2.5, 3.5, 6, 85, 44, 2.2, 9.6],
    ['deluxe-tour', 5, 850, 12, 2.5, 3.75, 6.2, 88, 52, 2.8, 10.2],
    ['double-decker', 6, 1300, 12, 2.5, 4.15, 6.4, 82, 68, 3.6, 10.8],
  ])

  for (const [index, bus] of BUS_CATALOG.entries()) {
    assert.equal(getBusById(bus.id), bus)
    assert.ok(Math.abs(bus.frontOverhang + bus.wheelbase + bus.rearOverhang - bus.length) < 1e-9)
    assert.ok(bus.cockpitEyeX < 0 && Math.abs(bus.cockpitEyeX) < bus.width / 2)
    assert.ok(bus.cockpitEyeZ > 0 && bus.cockpitEyeZ < bus.length / 2)
    assert.ok(bus.cockpitEyeHeight > 0 && bus.cockpitEyeHeight < bus.height)
    const previous = BUS_CATALOG[index - 1]
    if (previous) {
      assert.ok(bus.length >= previous.length && bus.width >= previous.width)
      assert.ok(bus.height > previous.height && bus.wheelbase > previous.wheelbase)
      assert.ok(bus.turnRadiusMeters > previous.turnRadiusMeters)
    }
  }

  assert.equal(getNextLockedBus(['community', 'large-route'])?.id, 'mid-route')
  assert.equal(getNextLockedBus(BUS_CATALOG.map(bus => bus.id)), null)
})

test('AT starts in D, engages all five gears, then returns to first under braking', () => {
  let state = createInitialPhysicsState(spawn, 'AT')
  assert.equal(state.gear, 'D')
  assert.equal(state.activeGear, 1)
  const gears = new Set<number>([state.activeGear])
  for (let frame = 0; frame < 20 * 60; frame += 1) {
    state = stepBusPhysics(state, drive, community, openMap, 1 / 60)
    gears.add(state.activeGear)
    assert.equal(state.gear, 'D')
    assert.ok(state.rpm >= 650 && state.rpm <= 3150)
  }
  assert.deepEqual([...gears], [1, 2, 3, 4, 5])
  assert.ok(state.speedKmh <= community.maxSpeedKmh)
  state = simulate(state, { ...idle, brake: 1 }, 4)
  assert.equal(state.speedKmh, 0)
  assert.equal(state.activeGear, 1)
})

test('AT has separate automatic gates and held manual gears', () => {
  let state = createInitialPhysicsState(spawn, 'AT')
  for (const gear of ['N', 'R', 'P'] as const) {
    const result = shiftDown(state)
    assert.equal(result.changed, true)
    assert.equal(result.state.gear, gear)
    state = result.state
  }
  assert.equal(shiftDown(state).changed, false)
  for (const gear of ['R', 'N', 'D'] as const) {
    state = shiftUp(state).state
    assert.equal(state.gear, gear)
  }
  assert.equal(shiftUp(state).changed, false)

  state = simulate(setGear(state, '2').state, drive, 12)
  assert.equal(state.gear, '2')
  assert.equal(state.activeGear, 2)
  assert.equal(shiftUp(state).state.gear, '3')
  assert.equal(shiftDown(state).state.gear, '1')
  assert.equal(setGear(state, 'D').state.gear, 'D')
})

test('MT shifts through all gate positions in both directions and gives RPM advice', () => {
  let state = createInitialPhysicsState(spawn, 'MT')
  assert.equal(state.gear, '1')
  assert.equal(setGear(state, 'D').changed, false)
  state = setGear(state, 'P').state
  for (const [gear, active] of [['R', -1], ['N', 0], ['1', 1], ['2', 2], ['3', 3], ['4', 4], ['5', 5]] as const) {
    const result = shiftUp(state)
    assert.equal(result.changed, true)
    assert.equal(result.state.gear, gear)
    assert.equal(result.state.activeGear, active)
    state = result.state
  }
  assert.equal(shiftUp(state).changed, false)
  for (const gear of ['4', '3', '2', '1', 'N', 'R', 'P'] as const) {
    state = shiftDown(state).state
    assert.equal(state.gear, gear)
  }

  const first = setGear(state, '1').state
  const atRedline = simulate(first, drive, 8)
  assert.equal(atRedline.shiftAdvice, 'shift-up')
  assert.ok(atRedline.rpm <= 3150)
  const highGear = setGear(atSpeed(first, 3), '5').state
  assert.equal(simulate(highGear, idle, 0.5).shiftAdvice, 'shift-down')
})

test('switching transmission at speed carries over the engaged ratio', () => {
  const automatic = simulate(createInitialPhysicsState(spawn, 'AT'), drive, 15)
  const manual = setTransmissionMode(automatic, 'MT')
  assert.equal(manual.transmission, 'MT')
  assert.equal(manual.gear, String(automatic.activeGear))
  assert.equal(manual.speedMs, automatic.speedMs)
  const switchedBack = setTransmissionMode(manual, 'AT')
  assert.equal(switchedBack.gear, 'D')
  assert.equal(switchedBack.activeGear, manual.activeGear)
  assert.equal(switchedBack.rpm, manual.rpm)
})

test('park and reversing interlocks respect speed and block unsafe direction changes through neutral', () => {
  const stopped = createInitialPhysicsState(spawn, 'AT')
  const forward = atSpeed(stopped, 18)
  for (const gear of ['P', 'R'] as const) {
    const result = setGear(forward, gear)
    assert.equal(result.changed, false)
    assert.equal(result.state, forward)
    assert.ok(result.reason)
  }
  const neutral = setGear(forward, 'N').state
  assert.equal(setGear(neutral, 'R').changed, false)
  assert.equal(setGear(atSpeed(stopped, 3), 'P').changed, true)
  assert.equal(setGear(atSpeed(stopped, 4), 'R').changed, true)

  const reverse = simulate(setGear(stopped, 'R').state, drive, 2)
  assert.ok(reverse.speedMs < 0)
  assert.ok(reverse.z < 0)
  assert.ok(reverse.reverseLightOn)
  assert.equal(setGear(reverse, 'D').changed, false)
  assert.equal(setGear(setGear(reverse, 'N').state, '1').changed, false)
})

test('doors open below 2.5 km/h, inhibit throttle when open, and allow driving after closing', () => {
  const stopped = createInitialPhysicsState(spawn, 'AT')
  assert.equal(toggleDoors(atSpeed(stopped, 2.5)).toggled, false)
  assert.equal(toggleDoors(atSpeed(stopped, 2.49)).toggled, true)
  const opened = toggleDoors(stopped)
  assert.equal(opened.toggled, true)
  assert.equal(opened.state.shiftAdvice, 'door-open')
  const interlocked = simulate(opened.state, drive, 2)
  assert.equal(interlocked.speedKmh, 0)
  assert.equal(interlocked.distanceMeters, 0)
  assert.equal(interlocked.shiftAdvice, 'door-open')
  const closed = toggleDoors(interlocked)
  assert.equal(closed.toggled, true)
  assert.ok(simulate(closed.state, drive, 1).speedKmh > 0)
})

test('left steering increases heading and moves toward +X while right steering does the reverse', () => {
  const start = atSpeed(createInitialPhysicsState(spawn, 'AT'), 18)
  const left = simulate(start, { ...idle, steer: -1 }, 0.5)
  const right = simulate(start, { ...idle, steer: 1 }, 0.5)
  assert.ok(left.wheelSteerRad > 0 && left.heading > 0 && left.x > 0 && left.z > 0)
  assert.ok(right.wheelSteerRad < 0 && right.heading < 0 && right.x < 0 && right.z > 0)
  assert.ok(Math.abs(simulate(left, idle, 0.5).wheelSteerRad) < Math.abs(left.wheelSteerRad))
})

test('the double decker needs more distance to achieve the same heading change', () => {
  const start = { ...atSpeed(createInitialPhysicsState(spawn, 'AT'), 18), steerNormalized: -1 }
  function measuredRadius(bus: BusSpec): number {
    const turned = simulate(start, { ...idle, steer: -1 }, 1, bus)
    return turned.distanceMeters / turned.heading
  }
  assert.ok(Math.abs(measuredRadius(community) - community.turnRadiusMeters) < 0.001)
  assert.ok(Math.abs(measuredRadius(doubleDecker) - doubleDecker.turnRadiusMeters) < 0.001)
  assert.ok(measuredRadius(doubleDecker) > measuredRadius(community))
})

test('the bus consumes fuel, stalls at empty, and drives again after refueling', () => {
  const start = createInitialPhysicsState(spawn, 'AT')
  let running = simulate(start, drive, 30)
  assert.ok(running.fuel < 100 && running.fuel > 0)
  assert.ok(running.distanceMeters > 100)
  let seconds = 30
  while (running.fuel > 0 && seconds < 380) {
    running = stepBusPhysics(running, drive, community, openMap, 1)
    seconds += 1
  }
  assert.ok(seconds >= 240 && seconds <= 360, `full-power range was ${seconds} seconds`)
  assert.equal(running.fuel, 0)
  assert.ok(simulate(running, drive, 3).speedKmh < running.speedKmh)
  const stopped = simulate({ ...start, fuel: 0 }, drive, 3)
  assert.equal(stopped.distanceMeters, 0)
  const rescued = refuelBus(stopped, 35, 'study-stop')
  assert.equal(rescued.fuel, 35)
  assert.equal(rescued.lastServedStopId, 'study-stop')
  assert.ok(simulate(rescued, drive, 2).speedKmh > 0)
  assert.equal(refuelBus(rescued, 200).fuel, 100)
})

test('stop detection uses proximity, zone alignment, center offset, and speed', () => {
  const layout: CityMapLayout = {
    ...openMap,
    stops: [{
      id: 'study-stop', name: 'バス停', landmark: '市役所', themeUnitId: 'S01',
      x: 20, z: 0, heading: Math.PI / 2, length: 14, width: 4.5, order: 1,
    }],
  }
  const start = createInitialPhysicsState(spawn, 'AT')
  const park = (state: BusPhysicsState) => stepBusPhysics(state, idle, community, layout, 0)
  assert.equal(park(start).nearStopId, null)
  assert.equal(park({ ...start, x: 5 }).parkingQuality, 'approaching')
  assert.equal(park({ ...start, x: 5 }).nearStopId, 'study-stop')
  const centered = { ...start, x: 20, heading: Math.PI / 2 }
  assert.equal(park(centered).parkingQuality, 'perfect')
  assert.equal(park({ ...centered, z: 1.5 }).parkingQuality, 'good')
  assert.equal(park({ ...centered, heading: centered.heading + Math.PI / 9 }).parkingQuality, 'good')
  assert.equal(park({ ...centered, heading: centered.heading + 2 * Math.PI / 9 }).parkingQuality, 'approaching')
  assert.equal(park(atSpeed(centered, 1.8)).parkingQuality, 'good')
  assert.equal(park(atSpeed(centered, 3)).parkingQuality, 'approaching')
})

test('the bus cannot cross a collider or the city boundary and can back away', () => {
  const wallMap: CityMapLayout = {
    ...openMap,
    worldHalfSize: 20,
    colliders: [{ id: 'wall', x: 0, z: 9, halfWidth: 5, halfDepth: 1, kind: 'building' }],
  }
  const start = createInitialPhysicsState(spawn, 'AT')
  let state = atSpeed(start, 18)
  let hitWall = false
  for (let frame = 0; frame < 120; frame += 1) {
    state = stepBusPhysics(state, drive, community, wallMap, 1 / 60)
    hitWall ||= state.colliding
  }
  assert.ok(hitWall)
  assert.ok(state.z + community.length / 2 <= 8)
  assert.ok(state.speedKmh < 4)
  const backedAway = stepBusPhysics(setGear(state, 'R').state, drive, community, wallMap, 1)
  assert.ok(backedAway.z < state.z - 0.4)

  const edge = { ...atSpeed(start, 18), x: 12, z: 15 }
  const bounded = stepBusPhysics(edge, drive, community, wallMap, 1)
  assert.ok(bounded.colliding)
  assert.ok(bounded.z + community.length / 2 <= wallMap.worldHalfSize)
})

test('resetting to spawn clears motion and preserves run progress and transmission', () => {
  const moving = simulate(createInitialPhysicsState(spawn, 'MT'), drive, 2)
  const served = refuelBus(moving, 0, 'study-stop')
  const newSpawn = { x: 8, z: 14, heading: Math.PI / 2 }
  const reset = resetBusToSpawn(served, newSpawn)
  assert.deepEqual({ x: reset.x, z: reset.z, heading: reset.heading }, newSpawn)
  assert.equal(reset.speedKmh, 0)
  assert.equal(reset.gear, '1')
  assert.equal(reset.fuel, served.fuel)
  assert.equal(reset.distanceMeters, served.distanceMeters)
  assert.equal(reset.lastServedStopId, 'study-stop')
})

test('20m widened city map has full clearance for the largest double-decker at spawn and all 6 stops', () => {
  const spawnState = createInitialPhysicsState(CITY_MAP_LAYOUT.spawn, 'AT')
  const checkedSpawn = stepBusPhysics(spawnState, idle, doubleDecker, CITY_MAP_LAYOUT, 1 / 60)
  assert.equal(checkedSpawn.colliding, false)

  assert.equal(CITY_MAP_LAYOUT.stops.length, 6)
  for (const stop of CITY_MAP_LAYOUT.stops) {
    const parked = stepBusPhysics(
      createInitialPhysicsState({ x: stop.x, z: stop.z, heading: stop.heading }, 'AT'),
      idle,
      doubleDecker,
      CITY_MAP_LAYOUT,
      1 / 60,
    )
    assert.equal(parked.colliding, false, `stop ${stop.id} should not overlap any collider`)
    assert.equal(parked.nearStopId, stop.id)
    assert.equal(parked.parkingQuality, 'perfect', `stop ${stop.id} should allow perfect parking`)
  }
})

test('audio engine driving, air brake, and reverse beep methods safely run without Web Audio', () => {
  const audio = new BusAudioEngine()
  assert.equal(audio.isRunning(), false)
  assert.equal(audio.getState(), 'unavailable')
  audio.unlockFromGesture()
  audio.init()
  audio.setEnabled(true, 0.7)
  audio.updateEngine(1850, 48, 0.8, 3, false)
  audio.playTestChime()
  audio.playShift()
  audio.playAirBrake()
  audio.playReverseBeep()
  audio.playDoor(true)
  audio.playHorn(true)
  audio.dispose()
})
