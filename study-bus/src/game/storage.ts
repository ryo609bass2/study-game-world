import { BUS_CATALOG, getBusById } from './buses.ts'
import type { BusId, GameSettings, SaveData, SocialUnitId } from '../types/game.ts'

export const STORAGE_KEY = 'study-bus-save-v1'

const BUS_IDS = new Set<string>(BUS_CATALOG.map(bus => bus.id))
const SOCIAL_UNIT_IDS: SocialUnitId[] = ['S01', 'S02', 'S03', 'S04']

export function createDefaultSave(): SaveData {
  return {
    version: 1,
    coins: 0,
    totalCoinsEarned: 0,
    unlockedBuses: ['community'],
    selectedBusId: 'community',
    totalDistanceKm: 0,
    totalStopsServed: 0,
    questionsAnswered: 0,
    questionsCorrect: 0,
    wrongQuestionIds: [],
    masteredQuestionIds: [],
    unitCorrectCounts: { S01: 0, S02: 0, S03: 0, S04: 0 },
    settings: {
      controlStyle: 'wheel',
      defaultTransmission: 'AT',
      textScale: 1,
      reduceMotion: false,
      soundEnabled: true,
      volume: 0.65,
      guestMode: false,
    },
    updatedAt: new Date().toISOString(),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isBusId(value: unknown): value is BusId {
  return typeof value === 'string' && BUS_IDS.has(value)
}

function isIdList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(id => typeof id === 'string' && id.length > 0)
}

function isSettings(value: unknown): value is GameSettings {
  return isRecord(value)
    && (value.controlStyle === 'wheel' || value.controlStyle === 'buttons')
    && (value.defaultTransmission === 'AT' || value.defaultTransmission === 'MT')
    && (value.textScale === 1 || value.textScale === 1.15 || value.textScale === 1.3)
    && typeof value.reduceMotion === 'boolean'
    && typeof value.soundEnabled === 'boolean'
    && typeof value.volume === 'number' && value.volume >= 0 && value.volume <= 1
    && typeof value.guestMode === 'boolean'
}

function isSaveData(value: unknown): value is SaveData {
  if (!isRecord(value)) return false

  const unitCounts = value.unitCorrectCounts
  return value.version === 1
    && isCount(value.coins)
    && isCount(value.totalCoinsEarned)
    && Array.isArray(value.unlockedBuses) && value.unlockedBuses.every(isBusId)
    && new Set(value.unlockedBuses).size === value.unlockedBuses.length
    && value.unlockedBuses.includes('community')
    && isBusId(value.selectedBusId) && value.unlockedBuses.includes(value.selectedBusId)
    && typeof value.totalDistanceKm === 'number'
    && Number.isFinite(value.totalDistanceKm) && value.totalDistanceKm >= 0
    && isCount(value.totalStopsServed)
    && isCount(value.questionsAnswered) && isCount(value.questionsCorrect)
    && value.questionsCorrect <= value.questionsAnswered
    && isIdList(value.wrongQuestionIds)
    && isIdList(value.masteredQuestionIds)
    && isRecord(unitCounts) && SOCIAL_UNIT_IDS.every(id => isCount(unitCounts[id]))
    && isSettings(value.settings)
    && typeof value.updatedAt === 'string' && Number.isFinite(Date.parse(value.updatedAt))
}

export function exportSaveJson(save: SaveData): string {
  return JSON.stringify(save, null, 2)
}

export function importSaveJson(raw: string): { ok: true; data: SaveData } | { ok: false; error: string } {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return { ok: false, error: 'JSONの形式が正しくありません。' }
  }

  if (!isRecord(value) || value.version !== 1) {
    return { ok: false, error: '対応していないセーブデータ形式です。' }
  }
  if (!isSaveData(value)) {
    return { ok: false, error: 'セーブデータの項目または値が正しくありません。' }
  }
  return { ok: true, data: value }
}

export function loadSave(): SaveData {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY)
    if (raw !== null && raw !== undefined) {
      const result = importSaveJson(raw)
      if (result.ok) return result.data
    }
  } catch {
    // Browsers can block access to local storage.
  }
  return createDefaultSave()
}

export function persistSave(save: SaveData): void {
  if (save.settings.guestMode) return
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, exportSaveJson(save))
  } catch {
    // Live progress remains usable if storage is blocked or full.
  }
}

export function resetSave(): SaveData {
  try {
    globalThis.localStorage?.removeItem(STORAGE_KEY)
  } catch {
    // A fresh in-memory save is still available when storage is blocked.
  }
  return createDefaultSave()
}

export function purchaseBus(save: SaveData, busId: BusId): { save: SaveData; ok: boolean; reason?: string } {
  if (!isBusId(busId)) return { save, ok: false, reason: '車両が見つかりません。' }
  if (save.unlockedBuses.includes(busId)) return { save, ok: false, reason: 'すでに購入した車両です。' }

  const bus = getBusById(busId)
  if (save.coins < bus.price) return { save, ok: false, reason: 'コインが足りません。' }

  return {
    ok: true,
    save: {
      ...save,
      coins: save.coins - bus.price,
      unlockedBuses: [...save.unlockedBuses, busId],
      updatedAt: new Date().toISOString(),
    },
  }
}
