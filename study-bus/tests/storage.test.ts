import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createDefaultSave,
  exportSaveJson,
  importSaveJson,
  loadSave,
  persistSave,
  purchaseBus,
  resetSave,
  STORAGE_KEY,
} from '../src/game/storage.ts'
import type { BusId } from '../src/types/game.ts'

function replaceLocalStorage(descriptor: PropertyDescriptor): () => void {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, ...descriptor })
  return () => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
}

test('a fresh save starts with the community bus and empty progress', () => {
  const defaults = createDefaultSave()
  assert.equal(defaults.version, 1)
  assert.equal(defaults.coins, 0)
  assert.equal(defaults.totalCoinsEarned, 0)
  assert.deepEqual(defaults.unlockedBuses, ['community'])
  assert.equal(defaults.selectedBusId, 'community')
  assert.equal(defaults.totalDistanceKm, 0)
  assert.equal(defaults.totalStopsServed, 0)
  assert.equal(defaults.questionsAnswered, 0)
  assert.equal(defaults.questionsCorrect, 0)
  assert.deepEqual(defaults.wrongQuestionIds, [])
  assert.deepEqual(defaults.masteredQuestionIds, [])
  assert.deepEqual(defaults.unitCorrectCounts, { S01: 0, S02: 0, S03: 0, S04: 0 })
  assert.equal(defaults.settings.defaultTransmission, 'AT')
  assert.equal(defaults.settings.guestMode, false)
  assert.ok(Number.isFinite(Date.parse(defaults.updatedAt)))

  defaults.settings.guestMode = true
  defaults.unlockedBuses.push('mid-route')
  const next = createDefaultSave()
  assert.equal(next.settings.guestMode, false)
  assert.deepEqual(next.unlockedBuses, ['community'])
})

test('buying a bus deducts its price once and preserves cumulative earnings', () => {
  const save = { ...createDefaultSave(), coins: 120, totalCoinsEarned: 180 }
  const purchase = purchaseBus(save, 'mid-route')
  assert.equal(purchase.ok, true)
  assert.equal(purchase.save.coins, 0)
  assert.equal(purchase.save.totalCoinsEarned, 180)
  assert.deepEqual(purchase.save.unlockedBuses, ['community', 'mid-route'])
  assert.equal(purchase.save.selectedBusId, 'community')
  assert.equal(save.coins, 120)
  assert.deepEqual(save.unlockedBuses, ['community'])

  const duplicate = purchaseBus({ ...purchase.save, coins: 120 }, 'mid-route')
  assert.equal(duplicate.ok, false)
  assert.equal(duplicate.save.coins, 120)
  assert.ok(duplicate.reason)

  const budget = { ...save, coins: 119 }
  const insufficient = purchaseBus(budget, 'mid-route')
  assert.equal(insufficient.ok, false)
  assert.equal(insufficient.save, budget)
  assert.ok(insufficient.reason)
  assert.equal(purchaseBus(budget, 'unknown' as BusId).ok, false)
})

test('exported JSON restores all progress and settings', () => {
  const defaults = createDefaultSave()
  const save = {
    ...defaults,
    coins: 180,
    totalCoinsEarned: 300,
    unlockedBuses: [...defaults.unlockedBuses, 'mid-route' as const],
    selectedBusId: 'mid-route' as const,
    totalDistanceKm: 1.7,
    totalStopsServed: 2,
    questionsAnswered: 4,
    questionsCorrect: 3,
    wrongQuestionIds: ['S01-004'],
    masteredQuestionIds: ['S01-001'],
    unitCorrectCounts: { ...defaults.unitCorrectCounts, S01: 3 },
    settings: { ...defaults.settings, defaultTransmission: 'MT' as const, textScale: 1.3 as const, volume: 0.2 },
  }
  assert.deepEqual(importSaveJson(exportSaveJson(save)), { ok: true, data: save })
})

test('import rejects malformed JSON, unsupported versions, and invalid progress fields', () => {
  const defaults = createDefaultSave()
  const invalidInputs = [
    '{',
    'null',
    '{}',
    JSON.stringify({ ...defaults, version: 2 }),
    JSON.stringify({ ...defaults, coins: -1 }),
    JSON.stringify({ ...defaults, coins: 0.5 }),
    JSON.stringify({ ...defaults, unlockedBuses: ['community', 'unknown'] }),
    JSON.stringify({ ...defaults, unlockedBuses: ['community', 'community'] }),
    JSON.stringify({ ...defaults, selectedBusId: 'highway' }),
    JSON.stringify({ ...defaults, questionsCorrect: 2, questionsAnswered: 1 }),
    JSON.stringify({ ...defaults, wrongQuestionIds: [8] }),
    JSON.stringify({ ...defaults, unitCorrectCounts: { S01: 0 } }),
    JSON.stringify({ ...defaults, settings: { ...defaults.settings, volume: 2 } }),
    JSON.stringify({ ...defaults, settings: { ...defaults.settings, guestMode: 'true' } }),
    JSON.stringify({ ...defaults, updatedAt: 'yesterday' }),
  ]
  for (const raw of invalidInputs) {
    const result = importSaveJson(raw)
    assert.equal(result.ok, false, raw)
    if (!result.ok) assert.ok(result.error)
  }
})

test('persistence uses the versioned key, preserves existing progress in guest mode, and resets', t => {
  const items = new Map<string, string>()
  t.after(replaceLocalStorage({
    value: {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, value),
      removeItem: (key: string) => items.delete(key),
    },
  }))
  assert.equal(STORAGE_KEY, 'study-bus-save-v1')
  assert.equal(loadSave().coins, 0)
  const save = { ...createDefaultSave(), coins: 14 }
  persistSave(save)
  assert.ok(items.has(STORAGE_KEY))
  assert.deepEqual(loadSave(), save)

  const guest = { ...save, coins: 75, settings: { ...save.settings, guestMode: true } }
  persistSave(guest)
  assert.deepEqual(loadSave(), save)
  assert.equal(resetSave().coins, 0)
  assert.equal(items.has(STORAGE_KEY), false)
  items.set(STORAGE_KEY, 'bad JSON')
  assert.equal(loadSave().coins, 0)
})

test('persistence works without browser storage and tolerates blocked storage', t => {
  t.after(replaceLocalStorage({ value: undefined }))
  const save = createDefaultSave()
  assert.equal(loadSave().selectedBusId, 'community')
  assert.doesNotThrow(() => persistSave(save))

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new Error('Storage blocked') },
  })
  assert.equal(loadSave().coins, 0)
  assert.doesNotThrow(() => persistSave(save))
  assert.equal(resetSave().coins, 0)
})
