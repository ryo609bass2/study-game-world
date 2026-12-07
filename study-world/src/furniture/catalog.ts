import type { Building, BuildingId, Placement, Rotation } from '../building/catalog.ts';
import { overlaps, overlapsAvatar } from '../worlds/geometry.ts';
import type { Point, Rect } from '../worlds/geometry.ts';
import type { MapDef } from '../worlds/maps.ts';

export type FurnitureLayer = 'solid' | 'floor';
export type FurnitureInteraction = 'study' | 'records' | 'lamp' | 'bed' | 'sofa' | 'chest' | null;

export interface FurnitureDef {
  readonly name: string;
  readonly width: number;
  readonly depth: number;
  readonly price: number;
  readonly layer: FurnitureLayer;
  readonly walkable: boolean;
  readonly icon: string;
  readonly tag: string;
  readonly interaction: FurnitureInteraction;
}

export const furnitureCatalog = {
  plant:      { name: '観葉植物',     width: 1, depth: 1, price: 10, layer: 'solid', walkable: false, icon: '♣', tag: '部屋を明るくかざる',         interaction: null },
  chair:      { name: 'イス',         width: 1, depth: 1, price: 15, layer: 'solid', walkable: false, icon: '⑁', tag: '机やテーブルと相性ばっちり', interaction: null },
  lamp:       { name: 'フロアランプ', width: 1, depth: 1, price: 20, layer: 'solid', walkable: false, icon: '☀', tag: 'あかりをオン・オフできる',   interaction: 'lamp' },
  chest_box:  { name: 'チェスト',     width: 2, depth: 1, price: 25, layer: 'solid', walkable: false, icon: '▤', tag: 'すっきりしまえる収納箱',     interaction: 'chest' },
  table:      { name: 'テーブル',     width: 2, depth: 2, price: 30, layer: 'solid', walkable: false, icon: '⊓', tag: 'みんなで囲めるテーブル',     interaction: null },
  rug:        { name: 'ラグ',         width: 3, depth: 2, price: 30, layer: 'floor', walkable: true,  icon: '▭', tag: '歩ける・家具を重ね置きOK',   interaction: null },
  bookshelf:  { name: '本棚',         width: 2, depth: 1, price: 35, layer: 'solid', walkable: false, icon: '▥', tag: '学習記録をひらける',         interaction: 'records' },
  study_desk: { name: '学習机',       width: 2, depth: 1, price: 40, layer: 'solid', walkable: false, icon: '⊞', tag: 'ここから算数に挑戦できる',   interaction: 'study' },
  bed:        { name: 'ベッド',       width: 2, depth: 3, price: 45, layer: 'solid', walkable: false, icon: '⊟', tag: 'ふかふかでひと休みできる',   interaction: 'bed' },
  sofa:       { name: 'ソファ',       width: 3, depth: 1, price: 50, layer: 'solid', walkable: false, icon: '⊐', tag: 'ゆったりくつろげる',         interaction: 'sofa' },
} as const satisfies Record<string, FurnitureDef>;

export type FurnitureId = keyof typeof furnitureCatalog;
export const furnitureIds = Object.keys(furnitureCatalog) as FurnitureId[];

export interface FurniturePlacement {
  houseId: string;
  x: number;
  y: 0;
  z: number;
  rotation: Rotation;
}

export interface FurnitureItem {
  instanceId: string;
  furnitureId: FurnitureId;
  placement: FurniturePlacement | null;
}

export interface FurnitureUndo {
  instanceId: string;
  placement: FurniturePlacement | null;
}

export const enterableBuildingIds = ['house_small'] as const;
export const roomArea: Rect = { x: -4, z: -4, width: 8, depth: 8 };
export const roomSpawn: Point = { x: 0, z: 2.8 };
export const roomExitPoint: Point = { x: 0, z: 3.6 };
export const roomDoorClearZone: Rect = { x: -1, z: 2, width: 2, depth: 2 };
export const roomObstacles: Rect[] = [
  { x: -4.5, z: -4.5, width: 9, depth: 0.5 },
  { x: -4.5, z: 4.0, width: 9, depth: 0.5 },
  { x: -4.5, z: -4.0, width: 0.5, depth: 8 },
  { x: 4.0, z: -4.0, width: 0.5, depth: 8 },
];
export const maxFurniturePerHouse = 30;
export const maxTotalFurniture = 200;
export const houseEntranceRadius = 2.2;
export const roomExitRadius = 2.2;
export const furnitureReach = 1.35;

/** 家の中に入れる建物か。 */
export function isEnterableBuilding(id: BuildingId): boolean {
  return (enterableBuildingIds as readonly BuildingId[]).includes(id);
}

/** 小さな家（4×4）の正面方向へ reach だけ離れた点。rotation 0 で南（+Z）向き。 */
function houseFront(placement: Placement, reach: number): Point {
  const angle = placement.rotation * Math.PI / 180;
  const nx = Math.round(Math.sin(angle)) || 0;
  const nz = Math.round(Math.cos(angle)) || 0;
  return { x: placement.x + 2 + nx * reach, z: placement.z + 2 + nz * reach };
}

export function houseDoorPoint(placement: Placement): Point {
  return houseFront(placement, 2.6);
}

export function houseExitPoint(placement: Placement): Point {
  return houseFront(placement, 2.7);
}

/** 玄関アンカーから半径 2.2m 以内にいる、いちばん近い配置済みの家。 */
export function nearestHouseEntrance(buildings: Building[], at: Point): Building | undefined {
  let best: Building | undefined;
  let shortest = Infinity;
  for (const building of buildings) {
    if (!building.placement || !isEnterableBuilding(building.buildingId)) continue;
    const door = houseDoorPoint(building.placement);
    const distance = Math.hypot(at.x - door.x, at.z - door.z);
    if (distance <= houseEntranceRadius && distance < shortest) {
      best = building;
      shortest = distance;
    }
  }
  return best;
}

export function furnitureFootprint(id: FurnitureId, p: Pick<FurniturePlacement, 'x' | 'z' | 'rotation'>): Rect {
  const { width, depth } = furnitureCatalog[id];
  return p.rotation % 180 === 0
    ? { x: p.x, z: p.z, width, depth }
    : { x: p.x, z: p.z, width: depth, depth: width };
}

/** 室内の配置ルール。UIプレビュー・ドメイン更新・バックアップ検証で共通に使う。 */
export function furniturePlacementError(items: FurnitureItem[], target: FurnitureItem, p: FurniturePlacement): string | null {
  if (p.y !== 0 || !Number.isInteger(p.x) || !Number.isInteger(p.z) || ![0, 90, 180, 270].includes(p.rotation) ||
      typeof p.houseId !== 'string' || p.houseId.length === 0) return 'グリッドの位置または向きが無効です。';
  const box = furnitureFootprint(target.furnitureId, p);
  if (box.x < roomArea.x || box.z < roomArea.z ||
      box.x + box.width > roomArea.x + roomArea.width ||
      box.z + box.depth > roomArea.z + roomArea.depth) return '部屋の中に収まる場所を選んでください。';
  if (overlaps(box, roomDoorClearZone)) return '出入口の近くには置けません。';
  const layer = furnitureCatalog[target.furnitureId].layer;
  let others = 0;
  for (const other of items) {
    const placement = other.placement;
    if (other.instanceId === target.instanceId || !placement || placement.houseId !== p.houseId) continue;
    others++;
    if (furnitureCatalog[other.furnitureId].layer === layer && overlaps(box, furnitureFootprint(other.furnitureId, placement))) {
      return layer === 'floor' ? 'ほかのラグと重なっています。' : 'ほかの家具と重なっています。';
    }
  }
  if (others >= maxFurniturePerHouse) return '1つの部屋に置ける家具は30個までです。';
  return null;
}

/** 立っている場所に立体家具を重ねないためのチェック。ラグは足元にも置ける。 */
export function furniturePlayerError(id: FurnitureId, p: Pick<FurniturePlacement, 'x' | 'z' | 'rotation'>, player: Point): string | null {
  return !furnitureCatalog[id].walkable && overlapsAvatar(furnitureFootprint(id, p), player)
    ? '立っている場所を空けよう。' : null;
}

/** 中央北寄り (-1, -2) から近い順に、置ける最初のマスを探す。 */
export function defaultFurniturePlacement(items: FurnitureItem[], target: FurnitureItem, houseId: string, player: Point): FurniturePlacement {
  const cells: Point[] = [];
  for (let z = roomArea.z; z < roomArea.z + roomArea.depth; z++) {
    for (let x = roomArea.x; x < roomArea.x + roomArea.width; x++) cells.push({ x, z });
  }
  cells.sort((a, b) => Math.hypot(a.x + 1, a.z + 2) - Math.hypot(b.x + 1, b.z + 2));
  for (const rotation of [0, 90] as const) {
    for (const cell of cells) {
      const p: FurniturePlacement = { houseId, x: cell.x, y: 0, z: cell.z, rotation };
      if (!furniturePlacementError(items, target, p) && !furniturePlayerError(target.furnitureId, p, player)) return p;
    }
  }
  return { houseId, x: -1, y: 0, z: -2, rotation: 0 };
}

/** 矩形の外周から点までの最短距離（内側なら 0）。 */
export function rectDistance(box: Rect, point: Point): number {
  const dx = Math.max(box.x - point.x, 0, point.x - (box.x + box.width));
  const dz = Math.max(box.z - point.z, 0, point.z - (box.z + box.depth));
  return Math.hypot(dx, dz);
}

/** その部屋に置かれた、使える家具のうち手の届くいちばん近いもの。 */
export function nearestInteractiveFurniture(items: FurnitureItem[], houseId: string, at: Point): FurnitureItem | undefined {
  let best: FurnitureItem | undefined;
  let shortest = Infinity;
  for (const item of items) {
    const placement = item.placement;
    if (!placement || placement.houseId !== houseId || furnitureCatalog[item.furnitureId].interaction === null) continue;
    const distance = rectDistance(furnitureFootprint(item.furnitureId, placement), at);
    if (distance <= furnitureReach && distance < shortest) {
      best = item;
      shortest = distance;
    }
  }
  return best;
}

export function makeRoomMap(houseId: string, label = '小さな家'): MapDef {
  return {
    id: `house-${houseId}`,
    name: label,
    spawn: { ...roomSpawn },
    platforms: [{ ...roomArea, top: 0, color: 0xd9b382 }],
    obstacles: roomObstacles.map(box => ({ ...box })),
    markers: [{ id: 'house-exit', kind: 'door', label: '外に出る', x: roomExitPoint.x, z: roomExitPoint.z }],
    discoveries: [],
  };
}
