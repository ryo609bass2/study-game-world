import type { Save } from '../app/state.ts';
import { furnitureCatalog, furnitureFootprint, furnitureIds, maxTotalFurniture } from '../furniture/catalog.ts';
import type { FurnitureId, FurnitureItem, FurniturePlacement } from '../furniture/catalog.ts';
import { GridMoveButtons } from './Building.tsx';
import { ResourceBar } from './components.tsx';

export function FurnitureShopPanel({ save, busy, buy, decorate }: {
  save: Save; busy: boolean; buy: (id: FurnitureId) => void; decorate?: () => void;
}) {
  const unlocked = save.progress.firstPlacedBuildingIds.includes('house_small');
  const full = save.furniture.length >= maxTotalFurniture;
  return <div className="form-stack furniture-panel">
    <div className="button-row">
      <ResourceBar value={{ coin: save.economy.coin }} />
      {decorate && <button disabled={busy} onClick={decorate}>模様替えへ</button>}
    </div>
    {!unlocked && <p>まず最初の家を置こう。</p>}
    {full && <p>持てる家具の上限（{maxTotalFurniture}個）に達しています。</p>}
    <ul className="catalog furniture-list">{furnitureIds.map(id => {
      const def = furnitureCatalog[id];
      const owned = save.furniture.filter(item => item.furnitureId === id);
      const placed = owned.filter(item => item.placement).length;
      const shortage = def.price - save.economy.coin;
      return <li key={id}>
        <span className="furniture-icon" aria-hidden="true">{def.icon}</span>
        <div className="furniture-details">
          <b>{def.name}</b>
          <p>{def.width} × {def.depth} m</p>
          <small className="furniture-tag">{def.tag}</small>
          <small className="furniture-badge">所持 {owned.length}{placed > 0 && `（配置中 ${placed}）`}</small>
          <ResourceBar value={{ coin: def.price }} />
          {shortage > 0 && <small>不足 コイン{shortage}</small>}
        </div>
        <button disabled={busy || !unlocked || full || shortage > 0} onClick={() => buy(id)}>
          買う<span className="sr-only"> {def.name}</span>
        </button>
      </li>;
    })}</ul>
  </div>;
}

export function FurnitureInventory({ items, houseId, busy, canUndo, edit, store, undo, shop }: {
  items: FurnitureItem[]; houseId: string; busy: boolean; canUndo: boolean;
  edit: (item: FurnitureItem) => void; store: (id: string) => void; undo: () => void; shop: () => void;
}) {
  return <div className="form-stack furniture-panel">
    {!items.length && <p>まだ家具を持っていないよ。家具ショップで買ってみよう！</p>}
    <div className="button-row">
      <button disabled={busy} onClick={shop}>{items.length ? '家具ショップを見る' : '家具ショップを開く'}</button>
      <button disabled={busy || !canUndo} onClick={undo}>直前の模様替えを取り消す</button>
    </div>
    {items.length > 0 && <ul className="inventory-list furniture-list">{items.map(item => {
      const def = furnitureCatalog[item.furnitureId];
      const inRoom = item.placement?.houseId === houseId;
      return <li key={item.instanceId}>
        <span className="furniture-icon" aria-hidden="true">{def.icon}</span>
        <div className="furniture-details">
          <b>{def.name}</b>
          <small className="furniture-badge">{inRoom ? 'この部屋に配置済み' : item.placement ? '別の家に配置中' : '収納中'}</small>
        </div>
        <div className="button-row furniture-actions">
          {(!item.placement || inRoom) && <button disabled={busy} onClick={() => edit(item)}>
            {inRoom ? '移動する' : '配置する'}<span className="sr-only"> {def.name}</span>
          </button>}
          {item.placement && <button disabled={busy} onClick={() => store(item.instanceId)}>
            収納する<span className="sr-only"> {def.name}</span>
          </button>}
        </div>
      </li>;
    })}</ul>}
  </div>;
}

export function FurnitureControls({ item, placement, error, busy, rotate, move, apply, close }: {
  item: FurnitureItem; placement: FurniturePlacement; error: string | null; busy: boolean;
  rotate: () => void; move: (x: number, z: number) => void; apply: () => void; close: () => void;
}) {
  const { width, depth } = furnitureFootprint(item.furnitureId, placement);
  return <aside className="build-controls furniture-controls" aria-label="模様替え操作">
    <h2>{furnitureCatalog[item.furnitureId].name} <small>{width} × {depth} m</small></h2>
    <p>床を選ぶか、ボタンで1マスずつ動かそう。</p>
    <GridMoveButtons move={move} disabled={busy} />
    <p className="build-position" role="status">X {placement.x}　Z {placement.z}　{placement.rotation}°<br />{error ?? '配置できます'}</p>
    <div className="button-row">
      <button disabled={busy} onClick={rotate}>回転</button>
      <button className="primary" disabled={busy || !!error} onClick={apply}>ここに配置</button>
      <button disabled={busy} onClick={close}>戻る</button>
    </div>
  </aside>;
}
