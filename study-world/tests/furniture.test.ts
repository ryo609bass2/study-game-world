import assert from 'node:assert/strict';
import { test } from 'node:test';
import { update } from '../src/app/domain.ts';
import { createSave } from '../src/app/state.ts';
import type { Save } from '../src/app/state.ts';
import type { Building, Placement } from '../src/building/catalog.ts';
import {
  defaultFurniturePlacement, furnitureCatalog, furnitureFootprint, furniturePlacementError, furniturePlayerError,
  houseDoorPoint, houseExitPoint, makeRoomMap, nearestHouseEntrance, nearestInteractiveFurniture, roomArea, roomDoorClearZone,
} from '../src/furniture/catalog.ts';
import type { FurnitureId, FurnitureItem, FurniturePlacement } from '../src/furniture/catalog.ts';
import { display } from '../src/learning/math.ts';
import type { Session, SessionOptions } from '../src/learning/session.ts';
import { parseBackup, serialize } from '../src/persistence/backup.ts';
import { avatarRadius, groundAt, overlaps, overlapsAvatar, stepAround } from '../src/worlds/geometry.ts';
import type { Point, Rect } from '../src/worlds/geometry.ts';

const tutorialOptions: SessionOptions = {
  mode: 'tutorial', unitIds: ['M01'], difficulty: 'basic', actionDifficulty: 'standard', count: 3,
  answerMode: 'number', rewardMaterial: 'wood', originScreen: 'world',
};
const housePlacement: Placement = { x: 0, y: 0, z: 0, rotation: 0 };
const key = (s: Session) => ({ sessionId: s.id, instanceId: s.questions[s.questionIndex].instanceId });

function introductorySave() {
  let s = createSave('p');
  s = update(s, { type: 'moved' });
  s = update(s, { type: 'open-home-chest' });
  s = update(s, { type: 'start', id: 'tutorial', options: tutorialOptions });
  for (let i = 0; i < 3; i++) {
    const session = s.learning.tutorialSession!;
    if (session.attempts[session.questionIndex].resolved) s = update(s, { type: 'next', ...key(session) });
    const current = s.learning.tutorialSession!;
    s = update(s, { type: 'answer', ...key(current), input: display(current.questions[current.questionIndex].answer), ms: 100 });
  }
  return s;
}

function homeWithHouse() {
  let s = introductorySave();
  s = update(s, { type: 'craft', buildingId: 'house_small', instanceId: 'h' });
  return update(s, { type: 'place', instanceId: 'h', placement: housePlacement });
}

/** テスト用に資源を増やした状態（正規の上限内）。 */
function rich(s: Save): Save {
  const next = structuredClone(s);
  next.economy = { coin: 5000, wood: 200, stone: 200 };
  return next;
}

function withSecondHouse(s: Save) {
  s = update(s, { type: 'craft', buildingId: 'house_small', instanceId: 'h2' });
  return update(s, { type: 'place', instanceId: 'h2', placement: { x: -8, y: 0, z: -8, rotation: 0 } });
}

const at = (houseId: string, x: number, z: number, rotation: FurniturePlacement['rotation'] = 0): FurniturePlacement =>
  ({ houseId, x, y: 0, z, rotation });
const item = (instanceId: string, furnitureId: FurnitureId, placement: FurniturePlacement | null = null): FurnitureItem =>
  ({ instanceId, furnitureId, placement });
const close = (actual: Point, expected: Point) =>
  assert.ok(Math.abs(actual.x - expected.x) < 1e-9 && Math.abs(actual.z - expected.z) < 1e-9,
    JSON.stringify(actual) + ' != ' + JSON.stringify(expected));

test('F01 家具購入とコイン経済', () => {
  let s = introductorySave();
  s = update(s, { type: 'craft', buildingId: 'house_small', instanceId: 'h' });
  assert.throws(() => update(s, { type: 'buy-furniture', furnitureId: 'plant', instanceId: 'f1' }), /まず最初の家/);
  s = update(s, { type: 'place', instanceId: 'h', placement: housePlacement });
  assert.equal(s.economy.coin, 10);
  s = update(s, { type: 'buy-furniture', furnitureId: 'plant', instanceId: 'f1' });
  assert.equal(s.economy.coin, 0);
  assert.deepEqual(s.furniture, [{ instanceId: 'f1', furnitureId: 'plant', placement: null }]);
  assert.ok(s.appliedEventIds.includes('buy-furniture:f1'));
  assert.throws(() => update(s, { type: 'buy-furniture', furnitureId: 'bed', instanceId: 'f2' }), /必要な資源/);
  const wealthy = rich(s);
  assert.throws(() => update(wealthy, { type: 'buy-furniture', furnitureId: 'plant', instanceId: 'f1' }), /取得済み/);
  assert.throws(() => update(wealthy, { type: 'buy-furniture', furnitureId: 'piano' as string as FurnitureId, instanceId: 'f3' }), /見つかりません/);
  const bought = update(wealthy, { type: 'buy-furniture', furnitureId: 'bed', instanceId: 'f2' });
  assert.equal(bought.economy.coin, 5000 - furnitureCatalog.bed.price);
  const full = structuredClone(wealthy);
  full.furniture = Array.from({ length: 200 }, (_, i) => item('x' + i, 'plant'));
  assert.throws(() => update(full, { type: 'buy-furniture', furnitureId: 'plant', instanceId: 'over' }), /200個/);
  assert.deepEqual(parseBackup(serialize(s)), s);
});

test('F02 家の玄関座標・回転・複数軒入室判定', () => {
  const base = { x: 0, y: 0, z: 0 } as const;
  close(houseDoorPoint({ ...base, rotation: 0 }), { x: 2, z: 4.6 });
  close(houseDoorPoint({ ...base, rotation: 90 }), { x: 4.6, z: 2 });
  close(houseDoorPoint({ ...base, rotation: 180 }), { x: 2, z: -0.6 });
  close(houseDoorPoint({ ...base, rotation: 270 }), { x: -0.6, z: 2 });
  close(houseExitPoint({ ...base, rotation: 0 }), { x: 2, z: 4.7 });
  close(houseExitPoint({ ...base, rotation: 90 }), { x: 4.7, z: 2 });
  close(houseExitPoint({ ...base, rotation: 180 }), { x: 2, z: -0.7 });
  close(houseExitPoint({ ...base, rotation: 270 }), { x: -0.7, z: 2 });

  const house: Building = { instanceId: 'h', buildingId: 'house_small', placement: { x: -2, y: 0, z: 4, rotation: 0 } };
  assert.equal(nearestHouseEntrance([house], { x: 0, z: 8 + avatarRadius })?.instanceId, 'h');
  assert.equal(nearestHouseEntrance([house], { x: 0, z: 4 - avatarRadius }), undefined);
  assert.equal(nearestHouseEntrance([{ ...house, placement: null }], { x: 0, z: 8.6 }), undefined);
  const warehouse: Building = { instanceId: 'w', buildingId: 'warehouse', placement: { x: -2, y: 0, z: 4, rotation: 0 } };
  assert.equal(nearestHouseEntrance([warehouse], { x: 0, z: 8.6 }), undefined);

  const second: Building = { instanceId: 'h2', buildingId: 'house_small', placement: { x: -6, y: 0, z: 4, rotation: 0 } };
  assert.equal(nearestHouseEntrance([second, house], { x: -1.8, z: 8.6 })?.instanceId, 'h');
  assert.equal(nearestHouseEntrance([house, second], { x: -2.4, z: 8.6 })?.instanceId, 'h2');
  const east: Building = { instanceId: 'e', buildingId: 'house_small', placement: { x: 4, y: 0, z: 4, rotation: 90 } };
  assert.equal(nearestHouseEntrance([east], { x: 8 + avatarRadius, z: 6 })?.instanceId, 'e');
  assert.equal(nearestHouseEntrance([east], { x: 4 - avatarRadius, z: 6 }), undefined);
});

test('F03 室内配置・回転・境界・出入口ブロック防止', () => {
  assert.deepEqual(furnitureFootprint('bed', at('h', 0, -4, 0)), { x: 0, z: -4, width: 2, depth: 3 });
  assert.deepEqual(furnitureFootprint('bed', at('h', 0, -4, 90)), { x: 0, z: -4, width: 3, depth: 2 });
  const bed = item('b', 'bed');
  assert.equal(furniturePlacementError([], bed, at('h', 2, -4)), null);
  assert.match(furniturePlacementError([], bed, at('h', 3, -4))!, /部屋の中に収まる/);
  assert.match(furniturePlacementError([], bed, at('h', -5, -4))!, /部屋の中に収まる/);
  assert.match(furniturePlacementError([], bed, at('h', 2, 2, 90))!, /部屋の中に収まる/);
  assert.match(furniturePlacementError([], bed, at('h', 0.5, 0))!, /グリッド/);
  assert.match(furniturePlacementError([], bed, at('', 0, 0))!, /グリッド/);
  const plant = item('p', 'plant');
  assert.match(furniturePlacementError([], plant, at('h', 0, 2))!, /出入口/);
  assert.match(furniturePlacementError([], plant, at('h', -1, 3))!, /出入口/);
  assert.equal(furniturePlacementError([], plant, at('h', 1, 2)), null);
  assert.equal(furniturePlacementError([], plant, at('h', -2, 3)), null);
  assert.match(furniturePlacementError([], item('t', 'table'), at('h', -2, 1))!, /出入口/);

  const player = { x: 0, z: 2.8 };
  for (const id of Object.keys(furnitureCatalog) as FurnitureId[]) {
    const target = item('d-' + id, id);
    const p = defaultFurniturePlacement([], target, 'h', player);
    assert.equal(furniturePlacementError([], target, p), null, id);
    assert.equal(furniturePlayerError(id, p, player), null, id);
  }
  assert.match(furniturePlayerError('plant', at('h', 2, 2), { x: 2.5, z: 2.5 })!, /立っている場所/);
  assert.equal(furniturePlayerError('rug', at('h', 2, 2), { x: 2.5, z: 2.5 }), null);

  let s = rich(homeWithHouse());
  s = update(s, { type: 'buy-furniture', furnitureId: 'plant', instanceId: 'f1' });
  assert.throws(() => update(s, { type: 'place-furniture', instanceId: 'f1', placement: at('nope', -3, -3) }), /配置先の家/);
  assert.throws(() => update(s, { type: 'place-furniture', instanceId: 'f1', placement: at('h', 0, 3) }), /出入口/);
  assert.throws(() => update(s, { type: 'place-furniture', instanceId: 'missing', placement: at('h', -3, -3) }), /持ち物から家具/);
  const stored = update(s, { type: 'place', instanceId: 'h', placement: null });
  assert.throws(() => update(stored, { type: 'place-furniture', instanceId: 'f1', placement: at('h', -3, -3) }), /配置先の家/);
  const away = update(s, { type: 'travel', world: 'hub' });
  assert.throws(() => update(away, { type: 'place-furniture', instanceId: 'f1', placement: at('h', -3, -3) }), /マイアイランド/);
  s = update(s, { type: 'place-furniture', instanceId: 'f1', placement: at('h', -3, -3, 90) });
  assert.deepEqual(s.furniture[0].placement, at('h', -3, -3, 90));
  assert.deepEqual(s.furnitureUndo, { instanceId: 'f1', placement: null });
});

test('F04 家具同士の重複判定・ラグ重ね置き・複数軒独立・30個上限', () => {
  const tableA = item('a', 'table', at('h', -3, -3));
  assert.match(furniturePlacementError([tableA], item('b', 'table'), at('h', -2, -2))!, /ほかの家具と重なって/);
  assert.equal(furniturePlacementError([tableA], item('b', 'table'), at('h', -1, -3)), null);
  const rugA = item('r1', 'rug', at('h', -3, -3));
  assert.equal(furniturePlacementError([tableA], rugA, rugA.placement!), null);
  assert.match(furniturePlacementError([tableA, rugA], item('r2', 'rug'), at('h', -2, -2))!, /ほかのラグと重なって/);
  const rugB = item('r3', 'rug', at('h', 0, -4));
  assert.equal(furniturePlacementError([rugB], item('bed', 'bed'), at('h', 0, -4)), null);
  assert.equal(furniturePlacementError([rugB], item('t2', 'table'), at('h', 1, -4)), null);
  assert.equal(furniturePlacementError([tableA], item('b', 'table'), at('h2', -3, -3)), null);
  assert.equal(furniturePlacementError([tableA], tableA, at('h', -3, -2)), null);

  const cells: Rect[] = [];
  for (let z = roomArea.z; z < roomArea.z + roomArea.depth; z++) {
    for (let x = roomArea.x; x < roomArea.x + roomArea.width; x++) {
      const cell = { x, z, width: 1, depth: 1 };
      if (!overlaps(cell, roomDoorClearZone)) cells.push(cell);
    }
  }
  const many = cells.slice(0, 30).map((cell, i) => item('m' + i, 'plant', at('h', cell.x, cell.z)));
  const free = cells[30];
  assert.match(furniturePlacementError(many, item('extra', 'plant'), at('h', free.x, free.z))!, /30個/);
  assert.equal(furniturePlacementError(many.slice(1), item('extra', 'plant'), at('h', free.x, free.z)), null);
  assert.equal(furniturePlacementError(many, many[0], at('h', free.x, free.z)), null);
  assert.equal(furniturePlacementError(many, item('extra', 'plant'), at('h2', free.x, free.z)), null);
});

test('F05 室内家具の移動・収納・Undo', () => {
  let s = withSecondHouse(rich(homeWithHouse()));
  s = update(s, { type: 'buy-furniture', furnitureId: 'table', instanceId: 't1' });
  assert.throws(() => update(s, { type: 'undo-furniture', houseId: 'h' }), /取り消せる模様替え/);
  s = update(s, { type: 'place-furniture', instanceId: 't1', placement: at('h', -3, -3) });
  s = update(s, { type: 'place-furniture', instanceId: 't1', placement: at('h', 1, -3) });
  assert.throws(() => update(s, { type: 'undo-furniture', houseId: 'h2' }), /この家では取り消せません/);
  assert.throws(() => update(s, { type: 'undo-furniture', houseId: 'ghost' }), /この家では取り消せません/);
  s = update(s, { type: 'undo-furniture', houseId: 'h' });
  assert.deepEqual(s.furniture[0].placement, at('h', -3, -3));
  assert.equal(s.furnitureUndo, null);
  s = update(s, { type: 'place-furniture', instanceId: 't1', placement: null });
  assert.equal(s.furniture[0].placement, null);
  assert.deepEqual(s.furnitureUndo, { instanceId: 't1', placement: at('h', -3, -3) });
  assert.deepEqual(parseBackup(serialize(s)), s);
  s = update(s, { type: 'undo-furniture', houseId: 'h' });
  assert.deepEqual(s.furniture[0].placement, at('h', -3, -3));
  assert.deepEqual(parseBackup(serialize(s)), s);
});

test('F06 家の移動時保持・家収納時の家具安全回収', () => {
  let s = withSecondHouse(rich(homeWithHouse()));
  s = update(s, { type: 'buy-furniture', furnitureId: 'table', instanceId: 'f1' });
  s = update(s, { type: 'buy-furniture', furnitureId: 'plant', instanceId: 'f2' });
  s = update(s, { type: 'place-furniture', instanceId: 'f1', placement: at('h', -3, -3) });
  s = update(s, { type: 'place-furniture', instanceId: 'f2', placement: at('h2', -3, -3) });
  assert.deepEqual(s.undo, { instanceId: 'h2', placement: null });

  const undone = update(s, { type: 'undo' });
  assert.equal(undone.buildings.find(b => b.instanceId === 'h2')?.placement, null);
  assert.equal(undone.furniture.find(f => f.instanceId === 'f2')?.placement, null);
  assert.deepEqual(undone.furniture.find(f => f.instanceId === 'f1')?.placement, at('h', -3, -3));
  assert.equal(undone.furnitureUndo, null);
  assert.deepEqual(parseBackup(serialize(undone)), undone);

  const moved = update(s, { type: 'place', instanceId: 'h', placement: { x: 4, y: 0, z: 4, rotation: 90 } });
  assert.deepEqual(moved.furniture.find(f => f.instanceId === 'f1')?.placement, at('h', -3, -3));
  assert.deepEqual(moved.furniture.find(f => f.instanceId === 'f2')?.placement, at('h2', -3, -3));

  const stored = update(moved, { type: 'place', instanceId: 'h', placement: null });
  assert.equal(stored.furniture.find(f => f.instanceId === 'f1')?.placement, null);
  assert.deepEqual(stored.furniture.find(f => f.instanceId === 'f2')?.placement, at('h2', -3, -3));
  assert.deepEqual(stored.furnitureUndo, { instanceId: 'f2', placement: null });
  assert.deepEqual(parseBackup(serialize(stored)), stored);

  const lastInH = update(moved, { type: 'place-furniture', instanceId: 'f1', placement: at('h', 2, -4) });
  const storedAgain = update(lastInH, { type: 'place', instanceId: 'h', placement: null });
  assert.equal(storedAgain.furnitureUndo, null);
  const restored = update(storedAgain, { type: 'undo' });
  assert.deepEqual(restored.buildings.find(b => b.instanceId === 'h')?.placement, { x: 4, y: 0, z: 4, rotation: 90 });
  assert.equal(restored.furniture.find(f => f.instanceId === 'f1')?.placement, null);
});

test('F07 セーブ互換性・旧Ver.1.0マイグレーション・不正データ拒否', () => {
  const plain = homeWithHouse();
  const legacy = JSON.parse(serialize(plain));
  delete legacy.furniture;
  delete legacy.furnitureUndo;
  const migrated = parseBackup(JSON.stringify(legacy));
  assert.deepEqual(migrated.furniture, []);
  assert.equal(migrated.furnitureUndo, null);
  assert.deepEqual(migrated, plain);

  let s = rich(homeWithHouse());
  s = update(s, { type: 'buy-furniture', furnitureId: 'table', instanceId: 'f1' });
  s = update(s, { type: 'buy-furniture', furnitureId: 'rug', instanceId: 'f2' });
  s = update(s, { type: 'buy-furniture', furnitureId: 'plant', instanceId: 'f3' });
  s = update(s, { type: 'place-furniture', instanceId: 'f1', placement: at('h', -3, -3) });
  s = update(s, { type: 'place-furniture', instanceId: 'f2', placement: at('h', -3, -3) });
  assert.deepEqual(parseBackup(serialize(s)), s);

  const reject = (change: (raw: any) => void) => {
    const raw = JSON.parse(serialize(s));
    change(raw);
    assert.throws(() => parseBackup(JSON.stringify(raw)), /家具/);
  };
  reject(raw => { raw.furniture = null; });
  reject(raw => { raw.furniture = {}; });
  reject(raw => { raw.buildings[0].placement = null; });
  reject(raw => { raw.furniture[0].placement.houseId = 'ghost'; });
  reject(raw => { raw.furniture[0].placement.x = 4; });
  reject(raw => { raw.furniture[0].placement.x = 3; });
  reject(raw => { raw.furniture[2].placement = { houseId: 'h', x: 0, y: 0, z: 2, rotation: 0 }; });
  reject(raw => { raw.furniture[2].placement = { houseId: 'h', x: -3, y: 0, z: -3, rotation: 0 }; });
  reject(raw => { raw.furniture[2].placement = { houseId: 'h', x: 1, y: 0, z: 1, rotation: 45 }; });
  reject(raw => { raw.furniture[2].furnitureId = 'piano'; });
  reject(raw => { raw.furniture[2].instanceId = 'f1'; });
  reject(raw => { raw.furnitureUndo = { instanceId: 'missing', placement: null }; });
  reject(raw => { raw.furnitureUndo = { instanceId: 'f2', placement: { houseId: 'ghost', x: 0, y: 0, z: 0, rotation: 0 } }; });
  reject(raw => { raw.furnitureUndo = 'f2'; });
});

test('F08 室内マップ歩行・衝突・インタラクション検出', () => {
  const room = makeRoomMap('h');
  assert.equal(room.id, 'house-h');
  assert.equal(groundAt(room.spawn, room.platforms, 0), 0);
  assert.ok(room.obstacles.every(box => !overlapsAvatar(box, room.spawn)));
  assert.ok(room.markers.some(m => m.id === 'house-exit' && m.kind === 'door'));
  const walk = (start: Point, delta: Point, obstacles: Rect[]) => {
    let p = start;
    for (let i = 0; i < 80; i++) p = stepAround(p, delta, obstacles, avatarRadius);
    return p;
  };
  const edge = 4 - avatarRadius;
  close(walk(room.spawn, { x: 0, z: -.2 }, room.obstacles), { x: 0, z: -edge });
  close(walk(room.spawn, { x: 0, z: .2 }, room.obstacles), { x: 0, z: edge });
  close(walk(room.spawn, { x: .2, z: 0 }, room.obstacles), { x: edge, z: 2.8 });
  close(walk(room.spawn, { x: -.2, z: 0 }, room.obstacles), { x: -edge, z: 2.8 });
  for (const delta of [{ x: .17, z: -.23 }, { x: -.21, z: .19 }]) {
    const end = walk(room.spawn, delta, room.obstacles);
    assert.ok(Math.abs(end.x) <= edge + 1e-9 && Math.abs(end.z) <= edge + 1e-9);
    assert.equal(groundAt(end, room.platforms, 0), 0);
  }

  const items = [
    item('rug', 'rug', at('h', -1, -2)),
    item('desk', 'study_desk', at('h', -3, -4)),
    item('plant', 'plant', at('h', 3, -4)),
    item('far', 'bed', at('h2', -1, -2)),
  ];
  const solids = items
    .filter(f => f.placement?.houseId === 'h' && !furnitureCatalog[f.furnitureId].walkable)
    .map(f => furnitureFootprint(f.furnitureId, f.placement!));
  const across = walk({ x: 0.5, z: 1 }, { x: 0, z: -.2 }, [...room.obstacles, ...solids]);
  close(across, { x: 0.5, z: -edge });
  assert.equal(nearestInteractiveFurniture(items, 'h', { x: -2, z: -2.5 })?.instanceId, 'desk');
  assert.equal(nearestInteractiveFurniture(items, 'h', { x: 2, z: 2 }), undefined);
  assert.equal(nearestInteractiveFurniture(items, 'h', { x: 3.4, z: -3.4 }), undefined);
  assert.equal(nearestInteractiveFurniture(items, 'h2', { x: 0, z: 0 })?.instanceId, 'far');
});
