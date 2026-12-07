# STUDY WORLD ハウジング＆家具アップグレード詳細設計書

- **対象プロジェクト**: STUDY WORLD（Ver.1.0 ベースライン / `study-world/`）
- **対象読者**: 小学5年生向け学習×島づくり3Dウェブゲームの実装担当エンジニア
- **スコープ**:
  1. 家の中に入ることができる（マイアイランドに配置した「小さな家」の入室・室内歩行・退室）
  2. 家具が置ける（室内のグリッド配置・回転・移動・収納・元に戻す）
  3. 家具を購入することができる（コインで家具を購入し、持ち物として管理・配置）
- **非破壊方針**: Ver.1.0 の全既存機能・セーブデータ・既存テスト（`domain.test.ts`, `geometry.test.ts`, `math.test.ts`, `native-storage.mjs`, `e2e/game.spec.ts`）を一切壊さず、加法的に統合する。

---

## 1. コンセプトとユーザー体験フロー

### 1.1 コンセプト：「算数を解いて、じぶんだけの部屋をつくろう！」
Ver.1.0 では「算数を解く → 素材とコインを集める → マイアイランドに小さな家を建てる」までが体験の軸だった。本アップグレードでは、**建てた家の中に入って家具をそろえ、自分好みの部屋に模様替えできる体験**を加えることで、算数学習（コイン獲得）の動機づけと継続意欲を大きく高める。

- **小学5年生が迷わない設計原則**:
  - チュートリアル（移動 → 宝箱 → 最初の3問 → 家を作る → 家を置く）の動線は一切変更せず、**最初の「小さな家」を置いた直後から**自然にハウジング体験へつなげる。
  - 最初の家を作った直後の所持金は **10コイン**（チュートリアル報酬40C − 家のクラフト費30C）。**最安家具を10コイン**に設定し、「家に入った瞬間にすぐ1個買って置ける」成功体験を提供する。
  - 難しい専門用語（インベントリ・レイヤー等）はUIに使わず、「模様替え」「家具ショップ」「家に入る」「外に出る」など平易な日本語で統一する。

### 1.2 ユーザー体験フロー（E2E ゴールデンパス）

```mermaid
flowchart LR
    A["マイアイランドで<br>「小さな家」を配置"] --> B["家の玄関へ近づく<br>『E / タップ 家に入る』"]
    B --> C["室内シーンへ切替<br>（8×8m の暖かい部屋）"]
    C --> D["下部ナビまたはメニューから<br>『家具ショップ』を開く"]
    D --> E["コインで家具を購入<br>（例：観葉植物10C・ベッド45C）"]
    E --> F["『模様替え』で配置モードへ<br>タップ/矢印で移動・回転・確定"]
    F --> G["室内を歩いて鑑賞<br>（学習机で勉強・ランプ切替など）"]
    G --> H["玄関マットへ近づく<br>『E / タップ 外に出る』"]
    H --> I["マイアイランドの<br>その家の玄関前へ復帰"]
```

**補助導線（迷子防止）**:
- 中央広場の「ショップ」NPC（`hub-shop`）からも、タブ切替でそのまま「家具」を購入できる。
- 室内で「模様替え」を開いたとき家具を1つも持っていない場合は、モーダル内に**「まだ家具を持っていないよ。家具ショップで買ってみよう！」**の案内と**「家具ショップを開く」**ボタンを表示する。
- 家具購入完了トースト／画面から1アクションで「模様替え」へ移動できる。

---

## 2. 機能仕様の詳細

### 2.1 家の中への入室・退室仕様

#### 2.1.1 入室可能な建物と複数軒対応
- **入室対象**: `enterableBuildingIds = ['house_small'] as const`（「小さな家」のみ入室可能。「倉庫」`warehouse` などは外観建築のまま）。
- **複数軒対応**:
  - マイアイランドに複数軒の `house_small` が配置されている場合、各家の `building.instanceId` をキーとして**軒ごとに独立した室内空間**を持つ。
  - 各家具の配置情報 `FurniturePlacement` が `houseId: string`（＝配置先の `building.instanceId`）を保持する。
  - プレイヤーが接近した家の玄関を距離ベースで判定し、最も近い家へ入室する。
  - 2軒以上の `house_small` が配置されている場合、室内HUDタイトルおよび接近ボタンには軒番号を添えて区別しやすくする（例: 配置済み `house_small` 配列のインデックス順に `小さな家`（1軒のみのとき） / `小さな家 #1`, `小さな家 #2`（2軒以上のとき））。

#### 2.1.2 屋外「小さな家」の玄関座標と接近インタラクション
現行 `src/engine/models.ts` の `ModelKit.prefab('house_small', box, rotation)` における向き定義に厳密に一致させる。

- `house_small` のフットプリント: `width = 4, depth = 4`（回転しても `4 × 4`）。
- グループ中心: `(cx, cz) = (placement.x + 2, placement.z + 2)`。
- ドアのローカル座標: `(0, 0.94, +1.75)`（ローカル `+Z` 方向が正面）。
- Three.js の `rotation.y = rotation * Math.PI / 180` による正面単位法線ベクトル `(nx, nz) = (sin θ, cos θ)`:

| `placement.rotation` | 正面方角 | 法線 `(nx, nz)` | 玄関アンカー `houseDoorPoint(p)`（中心から `2.6m`） | 退室復帰点 `houseExitPoint(p)`（中心から `2.7m`） |
|---:|---|---|---|----|
| `0` | 南 (`+Z`) | `(0, +1)` | `(p.x + 2, p.z + 4.6)` | `(p.x + 2, p.z + 4.7)` |
| `90` | 東 (`+X`) | `(+1, 0)` | `(p.x + 4.6, p.z + 2)` | `(p.x + 4.7, p.z + 2)` |
| `180` | 北 (`-Z`) | `(0, -1)` | `(p.x + 2, p.z - 0.6)` | `(p.x + 2, p.z - 0.7)` |
| `270` | 西 (`-X`) | `(-1, 0)` | `(p.x - 0.6, p.z + 2)` | `(p.x - 0.7, p.z + 2)` |

- **接近判定 (`nearestHouseEntrance`)**:
  - 対象: `worldId === 'home'` かつ `!activeHouseId` かつ `!course`。
  - 条件: 配置済み `house_small` の `door = houseDoorPoint(b.placement)` に対して `Math.hypot(at.x - door.x, at.z - door.z) <= 2.2`（`avatarRadius = 0.48` なので、家の南壁面 `z = p.z + 4` に密着したとき `z = p.z + 4.48` → アンカーとの距離は `0.12m` で確実に反応。裏側の壁 `z = p.z - 0.48` からは `5.08m > 2.2m` のため誤反応しない）。
  - **既存マーカーとの優先順位**: `nearestMarker('home', position, repaired)` と `nearestHouseEntrance(save.buildings, position)` の両方が範囲内にある場合、**プレイヤーからの直線距離がより近い方**をコンテキストボタンに表示する（`home` の既存マーカーは `z = 17..21`、建築エリアは `z = -12..12` のため通常は競合しない）。
- **退室時の安全復帰**:
  - 退室時は `houseExitPoint(house.placement)` を希望座標とし、`recoverPosition(desired, maps.home.spawn, outdoorSolids, maps.home.platforms)` を通してから配置する。これにより、家の正面に別の建物が置かれていても絶対にめり込まず最も近い空き地へ復帰する。

#### 2.1.3 室内サイズ・グリッド座標系・出入口通行確保ゾーン
屋外の `buildingArea`（中心 `(0, 0)` の正方形）と揃えた、扱いやすい **8 × 8 m（64マス）** のグリッドとする。

```
          北壁（フル高 3.0m・窓2つ）  z = -4
        ┌───┬───┬───┬───┬───┬───┬───┬───┐
        │-4 │-3 │-2 │-1 │ 0 │ 1 │ 2 │ 3 │  z = -4
        ├───┼───┼───┼───┼───┼───┼───┼───┤
西壁    │   │   │   │   │   │   │   │   │  z = -3  東壁
フル高  ├───┼───┼───┼───┼───┼───┼───┼───┤          カットアウェイ
3.0m    │   │   │   │   │   │   │   │   │  z = -2  (低壁 0.45m)
窓1つ   ├───┼───┼───┼───┼───┼───┼───┼───┤
x = -4  │   │   │   │   │   │   │   │   │  z = -1  x = +4
        ├───┼───┼───┼───┼───┼───┼───┼───┤
        │   │   │   │   │   │   │   │   │  z = 0
        ├───┼───┼───┼───┼───┼───┼───┼───┤
        │   │   │   │   │   │   │   │   │  z = 1
        ├───┼───┼───╔═══╦═══╗───┼───┼───┤
        │   │   │   ║禁 ║禁 ║   │   │   │  z = 2  ← roomSpawn (0, 2.8)
        ├───┼───┼───╠═══╬═══╣───┼───┼───┤
        │   │   │   ║出入口 ║   │   │   │  z = 3  ← house-exit (0, 3.6)
        └───┴───┴───╚═══╩═══╝───┴───┴───┘
          南壁（カットアウェイ低壁 0.35m）  z = +4
```

- **定数定義**（`src/furniture/catalog.ts`）:
  - `roomArea: Rect = { x: -4, z: -4, width: 8, depth: 8 }`
  - `roomSpawn: Point = { x: 0, z: 2.8 }`（入室時、北向き `orientation = 0` で部屋の中央方向を向く）
  - `roomDoorClearZone: Rect = { x: -1, z: 2, width: 2, depth: 2 }`（`x ∈ [-1, 1), z ∈ [2, 4)` の 2×2 マス。すべての家具を配置禁止とし、常に入室スポーンと退室マーカーの通行を保証する）
  - `roomExitPoint: Point = { x: 0, z: 3.6 }`（マーカー `id: 'house-exit', kind: 'door', label: '外に出る'`、反応半径 `2.2m`）
  - `roomObstacles: Rect[]`（壁の当たり判定4辺）:
    - 北壁: `{ x: -4.5, z: -4.5, width: 9, depth: 0.5 }`
    - 南壁: `{ x: -4.5, z: 4.0, width: 9, depth: 0.5 }`
    - 西壁: `{ x: -4.5, z: -4.0, width: 0.5, depth: 8 }`
    - 東壁: `{ x: 4.0, z: -4.0, width: 0.5, depth: 8 }`
  - アバター歩行可能範囲: `avatarRadius = 0.48` により `x ∈ [-3.52, 3.52]`, `z ∈ [-3.52, 3.52]` に自動制限され、床外への落下は発生しない。

#### 2.1.4 家の移動・収納時およびリロード時の安全仕様
1. **家をマイアイランド内で移動した場合**（`place` コマンドで `placement !== null` → `placement !== null`）:
   - `building.instanceId` は維持されるため、その家の中に置かれていた家具は**すべて配置されたまま保持**される。
2. **家を収納した場合**（`place` コマンドまたは `undo` コマンドで `building.placement` が `null` になった場合）:
   - **ドメイン層 (`domain.ts`) の原子処理**: 該当 `building.instanceId` を `placement.houseId` に持つすべての家具の `placement` を `null`（持ち物へ戻す）に更新する。また、`s.furnitureUndo` がその家または回収された家具を参照している場合は `s.furnitureUndo = null` にクリアする。
   - **UI確認 (`App.tsx`)**: 「建築・持ち物」で家具が `N >= 1` 個配置されている `house_small` の「収納する」を押したときは、確認モーダルを表示する:
     `「この家の中に家具が${N}個置かれています。家を収納すると、中の家具はすべて持ち物に戻ります。収納しますか？」`
     （`N === 0` のときは従来どおり即座に収納する）。
3. **リロード時の安全復帰仕様**:
   - 「今どの家の中にいるか（`activeHouseId: string | null`）」は `Save` に永続化せず、オビーコースの `obby` と同様に `App.tsx` のセッション状態として保持する。
   - 一方、**家具の購入・配置・移動・収納・取り消しはすべて即座に `Store.dispatch()` で IndexedDB へ永続化**される。
   - したがって、室内編集中や入室中にリロード・タブ閉じが発生しても、`lastSafeWorldId`（`'home'`）の安全スポーン（`{ x: 0, z: 18 }`）から確実に復帰し、家に入り直せば配置済みの家具がすべて復元される。収納済みの家の中に閉じ込められる不整合は構造上発生しない。

---

### 2.2 家具カタログ仕様（全10種）

コイン経済とのバランス（チュートリアル後の残金 10C、3問クリア +40C、5問クリア +70C〜90C、既存建築ショップ 8C〜180C）に合わせ、**10C〜50C** のワクワクする10種類を定義する。

| `FurnitureId` | 日本語名 (`name`) | カテゴリ | 幅 (`width`) | 奥行 (`depth`) | レイヤー (`layer`) | 歩行可能 (`walkable`) | 価格 (`price`) | アイコン | 室内インタラクション (`interaction`) |
|---|---|---|---:|---:|---|---|---:|---|---|
| `plant` | 観葉植物 | かざり | 1 | 1 | `'solid'` | `false` | 10 | `♣` | `null` |
| `chair` | イス | すわる | 1 | 1 | `'solid'` | `false` | 15 | `⑁` | `null` |
| `lamp` | フロアランプ | あかり | 1 | 1 | `'solid'` | `false` | 20 | `☀` | `'lamp'`（あかりのオン/オフ切替） |
| `chest_box` | チェスト | しゅうのう | 2 | 1 | `'solid'` | `false` | 25 | `▤` | `'rest'` 相当のひとこと（`「チェストの中はきれいに片づいているよ！」`） |
| `table` | テーブル | つくえ | 2 | 2 | `'solid'` | `false` | 30 | `⊓` | `null` |
| `rug` | ラグ | ゆか | 3 | 2 | `'floor'` | `true` | 30 | `▭` | `null`（歩行可能・上に家具を重ね置き可） |
| `bookshelf` | 本棚 | しゅうのう | 2 | 1 | `'solid'` | `false` | 35 | `▥` | `'records'`（学習記録を開く） |
| `study_desk` | 学習机 | つくえ | 2 | 1 | `'solid'` | `false` | 40 | `⊞` | `'study'`（学習ミッションを開く） |
| `bed` | ベッド | ねる | 2 | 3 | `'solid'` | `false` | 45 | `⊟` | `'bed'`（ひと休みトースト演出） |
| `sofa` | ソファ | すわる | 3 | 1 | `'solid'` | `false` | 50 | `⊐` | `'sofa'`（くつろぎトースト演出） |

#### 2.2.1 Three.js プロシージャル3D造形仕様（`ModelKit.furniturePrefab`）
既存の `ModelKit.box(parent, color, w, h, d, x, y, z, opacity)` のみで構成し、外部アセット不要・共有 `BoxGeometry` と共有マテリアルキャッシュによる省メモリ描画を維持する。各家具の原点はフットプリント中心 `(box.x + box.width / 2, baseY, box.z + box.depth / 2)`、回転は `g.rotation.y = rotation * Math.PI / 180`（`rotation = 0` でローカル `+Z` が正面）。

1. **`plant`（観葉植物・1×1）**:
   - テラコッタ鉢 (`0xc06b49`, `0.48×0.42×0.48`, `y=0.21`) + 土 (`0x5c4033`, `0.42×0.06×0.42`, `y=0.43`)
   - 幹 (`0x7c5439`, `0.12×0.48×0.12`, `y=0.68`)
   - 葉の塊3段（下段 `0x468857`, `0.68×0.34×0.68`, `y=0.98` / 中段 `0x59a062`, `0.52×0.30×0.52`, `y=1.22` / 頂点 `0x72b66d`, `0.30×0.22×0.30`, `y=1.42`）
2. **`chair`（イス・1×1）**:
   - 木脚4本 (`0x7d573d`, `0.10×0.44×0.10`, `x=±0.27, z=±0.27, y=0.22`)
   - 座面 (`0xc89557`, `0.68×0.10×0.68`, `y=0.46`) + クッション (`0x5b968e`, `0.58×0.06×0.58`, `y=0.53`)
   - 背もたれ (`0xc89557`, `0.68×0.52×0.10`, `y=0.76, z=-0.29`)
3. **`lamp`（フロアランプ・1×1）**:
   - 台座 (`0x6b5344`, `0.46×0.08×0.46`, `y=0.04`) + 支柱 (`0x8e725c`, `0.09×1.28×0.09`, `y=0.70`)
   - シェード（`lit !== false` なら暖かい灯り色 `0xffea96`、消灯時 `0xc8bfa8`、`0.52×0.38×0.52`, `y=1.45`）
   - 点灯時は内側に小さな発光コア (`0xfff9d6`, `0.26×0.18×0.26`, `y=1.34`) を添える
4. **`chest_box`（チェスト・2×1）**:
   - 本体 (`0x9e6c47`, `1.76×0.86×0.76`, `y=0.43`) + 天板 (`0xbe8b5e`, `1.84×0.10×0.84`, `y=0.90`)
   - 引き出し前板2段 (`0xd8ad79`, `1.56×0.28×0.06`, `y=0.26` と `y=0.62`, `z=+0.39`) + 金具取っ手 (`0xf0cc74`, `0.24×0.07×0.07`, `z=+0.43`)
5. **`table`（テーブル・2×2）**:
   - 天板 (`0xd4a36a`, `1.82×0.12×1.82`, `y=0.74`) + 幕板 (`0xb5834d`, `1.56×0.12×1.56`, `y=0.63`)
   - 脚4本 (`0x8a5f3c`, `0.14×0.68×0.14`, `x=±0.74, z=±0.74, y=0.34`)
   - テーブル中央に小さなアクセント小物（コースター/カップ `0x5fa4a8`, `0.24×0.18×0.24`, `x=0.32, y=0.89, z=-0.18`）
6. **`rug`（ラグ・3×2・`walkable: true`）**:
   - 外枠ベース (`0xd98a6c`, `2.86×0.03×1.86`, `y=0.015`)
   - 内側模様 (`0xf4e3c1`, `2.34×0.034×1.34`, `y=0.017`) + 中央アクセント (`0x6aa39b`, `1.50×0.038×0.76`, `y=0.019`)
7. **`bookshelf`（本棚・2×1）**:
   - 外枠背板・側板・棚板 (`0x8d5e3c`, 幅 `1.80`, 高さ `1.76`, 奥行 `0.68`)
   - 3段のカラフルな本の並び（`0xc95b58`, `0x4d7fa8`, `0x59966a`, `0xe3b44c`, `0x8c6bb1` のボックスを各段に高さ・幅を変えて4〜5冊配置、`z=+0.05`）
8. **`study_desk`（学習机・2×1）**:
   - 天板 (`0xd7a86e`, `1.82×0.11×0.84`, `y=0.74`) + 左右袖/脚（左脚 `0x8d6240`, `0.12×0.68×0.76`, `x=-0.80, y=0.34` / 右側引き出しユニット `0xb88652`, `0.52×0.68×0.76`, `x=+0.60, y=0.34` + 取っ手2つ）
   - 上棚バックパネル (`0xc7955d`, `1.82×0.44×0.18`, `y=1.01, z=-0.32`)
   - 机上の開いたノート (`0xfffdf5`, `0.48×0.03×0.34`, `x=-0.22, y=0.81, z=0.06`) + 鉛筆立て (`0x4e898c`, `0.14×0.18×0.14`, `x=0.45, y=0.88, z=-0.12`)
9. **`bed`（ベッド・2×3）**:
   - フレーム土台 (`0x8e5f3d`, `1.82×0.34×2.76`, `y=0.17`) + ヘッドボード (`0x764c2e`, `1.86×1.02×0.16`, `y=0.51, z=-1.30`) + フットボード (`0x764c2e`, `1.86×0.54×0.12`, `y=0.27, z=+1.32`)
   - マットレス (`0xf7f2e4`, `1.68×0.26×2.54`, `y=0.46`)
   - 枕 (`0xfffcf5`, `1.04×0.16×0.46`, `y=0.65, z=-0.86`)
   - 掛け布団 (`0x578ea8`, `1.72×0.14×1.74`, `y=0.62, z=+0.38`) + 折り返しライン (`0x82b4c9`, `1.73×0.15×0.28`, `y=0.63, z=-0.42`)
10. **`sofa`（ソファ・3×1）**:
    - 脚4本 (`0x5b4031`, `0.12×0.14×0.12`, `y=0.07`)
    - 座面ベース (`0x4e827a`, `2.76×0.34×0.84`, `y=0.31`) + クッション3分割 (`0x639b92`, 各 `0.80×0.12×0.70`, `y=0.52`)
    - 背もたれ (`0x43726b`, `2.76×0.54×0.20`, `y=0.72, z=-0.32`) + 左右ひじ掛け (`0x43726b`, `0.22×0.38×0.84`, `x=±1.27, y=0.56`)

#### 2.2.2 室内インタラクション仕様
- **対象判定**: 室内かつ `!furnitureBuild` かつ `!panel`。
- **優先順位**:
  1. `house-exit`（`{ x: 0, z: 3.6 }` との距離 `<= 2.2m`）→ **`E ／ タップ  外に出る`**（退室が家具に遮られないよう最優先）。
  2. そうでなければ、現在室内に配置済みの家具のうち `interaction !== null` かつ、アバター位置 `position` から家具フットプリントまでの最短距離が `<= 1.35m`（中心ではなく矩形外周からの距離 `rectDistance(box, position) <= 1.35`）の中で最も近い1つを表示。
- **アクション内容**:
  - `study`: ラベル `「学習机で勉強する」` → `mission('mining')` を開く（完了後または閉じた後は同じ室内に戻る）。
  - `records`: ラベル `「本棚を見る」` → `setPanel('records')`（学習記録モーダルを開く）。
  - `lamp`: ラベル `「ランプを消す」` / `「ランプをつける」` → `App.tsx` のローカル状態 `litLamps[instanceId]` をトグルし、効果音 `'gather'` とトーストを表示。
  - `bed`: ラベル `「ベッドで休む」` → 効果音 `'learn'` + トースト `「ふかふかのベッドでひと休みしたよ！」`。
  - `sofa`: ラベル `「ソファで休む」` → 効果音 `'gather'` + トースト `「ソファでくつろいだ！」`。
  - `chest_box`: ラベル `「チェストを見る」` → トースト `「チェストの中はきれいに片づいているよ！」`。

---

### 2.3 家具配置・模様替え仕様

#### 2.3.1 配置ルールとバリデーション（`furniturePlacementError`）
`src/furniture/catalog.ts` に純粋関数として実装し、UI プレビュー・ドメイン更新・バックアップ検証の3か所で共通利用する。

1. **座標・向きチェック**:
   - `p.y === 0`、`Number.isInteger(p.x)`、`Number.isInteger(p.z)`、`[0, 90, 180, 270].includes(p.rotation)`、`p.houseId.length > 0`。
   - 違反時: `'グリッドの位置または向きが無効です。'`
2. **回転後の占有矩形 (`furnitureFootprint`)**:
   ```ts
   export function furnitureFootprint(id: FurnitureId, p: Pick<FurniturePlacement, 'x' | 'z' | 'rotation'>): Rect {
     const { width, depth } = furnitureCatalog[id];
     return p.rotation % 180 === 0
       ? { x: p.x, z: p.z, width, depth }
       : { x: p.x, z: p.z, width: depth, depth: width };
   }
   ```
3. **部屋境界チェック**:
   - `box` が `roomArea`（`x: -4, z: -4, width: 8, depth: 8`）に完全に収まること。
   - 違反時: `'部屋の中に収まる場所を選んでください。'`
4. **出入口ブロック防止チェック**:
   - `!overlaps(box, roomDoorClearZone)`（`{ x: -1, z: 2, width: 2, depth: 2 }` と重ならないこと）。
   - 違反時: `'出入口の近くには置けません。'`
5. **同レイヤーの家具同士の重複チェック（ラグ重ね置きルール）**:
   - 同じ `houseId` に配置された自分以外の家具 `other` について、**`furnitureCatalog[other.furnitureId].layer === furnitureCatalog[item.furnitureId].layer`** のときのみ `overlaps(box, furnitureFootprint(other.furnitureId, other.placement))` を禁止する。
   - つまり:
     - `solid` × `solid` の重なり → **禁止**（`'ほかの家具と重なっています。'`）
     - `floor` (`rug`) × `floor` (`rug`) の重なり → **禁止**（`'ほかのラグと重なっています。'`）
     - `solid` × `floor` (`rug`) の重なり → **許可**（ラグの上にベッド・テーブル・イス・ソファなどを自由に置ける。また既に置いてあるテーブルの下にラグを敷くことも可能！）
6. **1軒あたりの設置上限**:
   - 同じ `houseId` に配置済みの自分以外の家具数が `maxFurniturePerHouse`（`30`）未満であること。
   - 違反時: `'1つの部屋に置ける家具は30個までです。'`
7. **アバター位置との干渉チェック（UI側リアルタイム＋確定時チェック `furniturePlayerError`）**:
   - `!furnitureCatalog[item.furnitureId].walkable && overlapsAvatar(furnitureFootprint(item.furnitureId, p), player)`
   - 違反時: `'立っている場所を空けよう。'`
   - `rug`（`walkable: true`）は足元にもそのまま置ける。

#### 2.3.2 初期配置位置の自動探索 (`defaultFurniturePlacement`)
持ち物から未配置の家具を選んで「配置する」を押したとき、いきなり赤エラーで出ないよう、`x ∈ [-4, 3], z ∈ [-4, 3]` を中央北寄り `(-1, -2)` からの距離順に探索し、`furniturePlacementError === null && !furniturePlayerError` を満たす最初の座標を初期カーソル位置にする（全マス埋まっている場合のみ `{ houseId, x: -1, y: 0, z: -2, rotation: 0 }` を返す）。

#### 2.3.3 室内配置モードの操作体系（PC / タッチ両対応）
屋外の `BuildingControls` と完全に統一された操作感とする。

- **3D床面のクリック / タップ**: レイキャストで `y = 0` 平面との交点 `(Math.floor(hit.x), Math.floor(hit.z))` を取得し、家具の配置座標を即時移動（部屋外のクリック時は部屋範囲にクランプして迷子を防ぐ: `clamp(Math.floor(hit.x), -4, 4 - box.width)`）。
- **1マス微調整ボタン**: `FurnitureControls` に `↑` (`0, -1`), `←` (`-1, 0`), `↓` (`0, +1`), `→` (`+1, 0`) ボタンを配置。
- **回転**: `回転` ボタンまたはキーボード `R` で `0° → 90° → 180° → 270°` と90度ずつ回転。
- **確定**: `ここに配置` ボタンまたは `Enter` キー（ボタンにフォーカスがないとき）。
- **キャンセル**: `戻る` ボタンまたは `Esc` キーで配置モードを終了し、「模様替え（家具一覧）」モーダルへ戻る。
- **キーボード微調整（追加配慮）**: 配置モード中は `ArrowUp / ArrowDown / ArrowLeft / ArrowRight`（および `W/A/S/D`）でも1マス移動可能にする（`WorldView` 側は `building: true` の間キーを消費しないため競合しない）。
- **移動・収納・取り消し（Undo）**:
  - 室内「模様替え」モーダルから、この部屋に配置済みの家具ごとに「移動する」「収納する」、収納中の家具に「配置する」ボタンを表示。
  - 別の家に配置済みの家具は「別の家に配置中」ラベルを表示（混乱防止のため、他家の家具を直接奪わず「収納する」で持ち物に戻してから配置可能にする）。
  - 「直前の模様替えを取り消す」ボタンで `undo-furniture` を実行し、直前の配置・移動・収納を1手戻せる（`furniturePlayerError` に該当する場合はトースト通知して安全にブロック）。

---

### 2.4 家具ショップ仕様

#### 2.4.1 導線設計（3か所から迷わずアクセス）
| 場所 | 開き方 | 表示されるタブ・内容 |
|---|---|---|
| 中央広場 (`hub`) | ショップNPC (`hub-shop`) に話しかける | モーダルタイトル `「ショップ」`。タブ切替：`[建物・素材]`（デフォルト・既存互換） / `[家具]` |
| 家の室内 (`activeHouseId !== null`) | ① 下部ナビ `「家具ショップ」` ボタン<br>② 「模様替え」モーダル内の `「家具ショップを見る」` ボタン<br>③ メニュー内の `「家具ショップ」` | モーダルタイトル `「家具ショップ」`。`FurnitureShopPanel` を直接表示。購入後そのまま `「模様替えへ」` ボタンで配置画面へ遷移可能 |
| マイアイランド (`home`) / その他ワールド | メニュー内の `「家具ショップ」`（最初の家を置いた後に有効） | `FurnitureShopPanel` を表示 |

> **既存 E2E / UI 互換性の保証**:
> 中央広場の `hub-shop` で開いた際のデフォルトタブを `'buildings'`（建物・素材）にすることで、既存のショップUI・ボタン名（`木材を1個買う · 5C` 等）を100%維持する。

#### 2.4.2 表示情報と購入フィードバック
- 上部に `ResourceBar value={{ coin: save.economy.coin }}` を表示。
- 各家具行に表示する項目:
  - アイコン、名前、サイズ（例: `2 × 3 m`）、特性タグ（ラグには `上を歩ける・重ね置きOK`、学習机には `勉強できる`、ランプには `あかり切替` など短い一言）
  - **所持数／配置数バッジ**: 例 `所持 2（配置中 1）`（未所持なら `所持 0`）
  - 価格（`ResourceBar value={{ coin: def.price }}`）とコイン不足時の不足額表示（`不足 コイン15`）
  - `買う` ボタン（`sr-only` に家具名を付与し `買う ベッド` でアクセシブル＆E2Eテスト可能に）
- 購入フロー:
  1. `買う` を押下 → 既存の `confirm` モーダルで `「${def.name}を ${def.price}コインで買う？」` を確認。
  2. `進む` を押下 → `dispatch({ type: 'buy-furniture', furnitureId, instanceId: uid() })`。
  3. 成功時 → 効果音 `'shop'`（明るいコインチャイム）再生 + トースト `「${def.name}を買ったよ！」` + 持ち物数リアルタイム更新。
  4. 最初の家をまだ置いていない場合（メニューから開いた場合など）はボタン無効化し `「まず最初の家を置こう。」` と表示。

---

## 3. データモデル・セーブ互換性・マイグレーション仕様

### 3.1 `schemaVersion` 方針と後方互換マイグレーション戦略

#### 重要設計判断：`schemaVersion: 1` を維持した完全後方互換スキーマ拡張
既存コードの以下2か所を確認した上で、**`schemaVersion: 1` を維持し、新規フィールドを後方互換・自動正規化する設計**を採用する。

1. `tests/domain.test.ts:193`:
   ```ts
   assert.throws(() => parseBackup(JSON.stringify({ ...s, schemaVersion: 2 })));
   ```
   既存テストが `schemaVersion: 2` を未対応バージョンとして拒否することを明示的に検証している。
2. `src/app/store.ts:34`:
   ```ts
   if (save.schemaVersion !== 1) throw new Error('このバージョンのセーブには対応していません。');
   ```

この方針により、**既存テストを1行も書き換えることなく**:
- Ver.1.0 のセーブデータ（IndexedDB 保存済みデータおよび旧JSONバックアップ。`furniture` / `furnitureUndo` キーを持たない）を読み込んだ際、`parseBackup()` が安全に `furniture: []`, `furnitureUndo: null` を補完・正規化する（自動マイグレーション）。
- 新バージョンの `createSave()` および保存済みセーブには常に `furniture: FurnitureItem[]` と `furnitureUndo: FurnitureUndo | null` が含まれ、`parseBackup(serialize(s))` が完全に同値 (`deepEqual`) で往復する。
- 将来の未対応 `schemaVersion`（`2` など）は引き続き安全に拒否される。

### 3.2 型定義（`src/furniture/catalog.ts` および `src/app/state.ts`）

#### `src/furniture/catalog.ts`
```ts
import type { Rotation } from '../building/catalog.ts';
import type { Point, Rect } from '../worlds/geometry.ts';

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
export const maxFurniturePerHouse = 30;
export const maxTotalFurniture = 200;
```

#### `src/app/state.ts` 拡張
```ts
// 既存 import に追加:
import type { FurnitureItem, FurnitureUndo } from '../furniture/catalog.ts';

export interface Save {
  schemaVersion: 1;
  // ...既存フィールドはすべてそのまま維持...
  undo: { instanceId: string; placement: Placement | null } | null;
  furniture: FurnitureItem[];
  furnitureUndo: FurnitureUndo | null;
}

export function createSave(profileId: string, settings: Settings = defaults, avatar: AvatarConfig = defaultAvatar): Save {
  return {
    // ...既存初期値そのまま...
    undo: null,
    furniture: [],
    furnitureUndo: null,
  };
}
```

### 3.3 `src/persistence/backup.ts` バリデーション＆旧Ver.1.0互換ルール

`parseBackup(input: string): Save` の末尾（`validSession` チェック直後、`return` の前）に以下を追加する。

```ts
// ヘルパー定義
const furnitureId = (x: unknown) => oneOf(x, furnitureIds);
function isFurniturePlacement(x: unknown): x is FurniturePlacement {
  return isObject(x) && id(x.houseId) && int(x.x, -4, 3) && int(x.z, -4, 3) &&
    x.y === 0 && oneOf(x.rotation, [0, 90, 180, 270]);
}
function isFurnitureItem(x: unknown): x is FurnitureItem {
  return isObject(x) && id(x.instanceId) && furnitureId(x.furnitureId) &&
    (x.placement === null || isFurniturePlacement(x.placement));
}
```

**検証・マイグレーション手順**:
1. **旧 Ver.1.0 セーブの自動補完**:
   - `raw.furniture === undefined` の場合は `[]` として扱う（`raw.furniture = []`）。ただし `null` や非配列は不正として拒否する。
   - `raw.furnitureUndo === undefined` の場合は `null` として扱う（`raw.furnitureUndo = null`）。
2. **家具一覧の厳密検証**:
   - `check(list(raw.furniture, isFurnitureItem, maxTotalFurniture), '家具データが無効です。')`
   - `const furniture = raw.furniture as FurnitureItem[];`
   - `instanceId` の一意性: `check(set(furniture.map(f => f.instanceId), id), '家具のIDが重複しています。')`
   - 配置先ハウスの存在＆配置済み整合性:
     ```ts
     const placedHouses = new Set(
       buildings
         .filter(b => isEnterableBuilding(b.buildingId) && b.placement !== null)
         .map(b => b.instanceId),
     );
     check(
       furniture.every(f =>
         !f.placement ||
         (placedHouses.has(f.placement.houseId) && !furniturePlacementError(furniture, f, f.placement)),
       ),
       '家具の配置先または位置が無効です。',
     );
     ```
3. **家具 Undo 履歴の厳密検証**:
   - `raw.furnitureUndo === null`、または以下をすべて満たすこと:
     - `isObject(raw.furnitureUndo)` かつ `typeof raw.furnitureUndo.instanceId === 'string'`
     - `furniture.some(f => f.instanceId === raw.furnitureUndo.instanceId)`
     - `raw.furnitureUndo.placement === null || (isFurniturePlacement(raw.furnitureUndo.placement) && placedHouses.has(raw.furnitureUndo.placement.houseId))`
   - 違反時: `check(..., '家具の操作履歴が無効です。')`
4. **`Store.load()` との連動**:
   - `Store.load()` は既に `const valid = parseBackup(serialize(save));` を経由しているため、IndexedDB に残っている Ver.1.0 プロフィールも開いた瞬間に自動で `furniture: []`, `furnitureUndo: null` が補完され、次の `commit()` で新形式として保存される。

### 3.4 新規コマンドとドメイン関数仕様（`src/app/domain.ts` & `src/furniture/catalog.ts`）

#### 追加する `Command` ユニオンメンバー（`src/app/domain.ts`）
```ts
export type Command = LearningCommand
  | // ...既存コマンドすべて維持...
  | { type: 'buy-furniture'; furnitureId: FurnitureId; instanceId: string }
  | { type: 'place-furniture'; instanceId: string; placement: FurniturePlacement | null }
  | { type: 'undo-furniture'; houseId: string };
```

#### 各コマンドの状態遷移とルール・エラーメッセージ

| コマンド | 前提条件 (`requireRule`) | エラーメッセージ | 状態更新内容 |
|---|---|---|---|
| `buy-furniture` | 1. `s.progress.firstPlacedBuildingIds.includes('house_small')`<br>2. `Object.hasOwn(furnitureCatalog, action.furnitureId)`<br>3. `s.furniture.length < maxTotalFurniture`<br>4. `!s.furniture.some(f => f.instanceId === action.instanceId)`<br>5. `grant(...)` で `coin >= def.price` | 1. `'まず最初の家を置こう。'`<br>2. `'この家具は見つかりません。'`<br>3. `'持てる家具の上限（200個）に達しています。'`<br>4. `'この家具は取得済みです。'`<br>5. `'必要な資源が足りません。'`（既存 `grant`） | `grant(s, 'buy-furniture:' + action.instanceId, { coin: -def.price })`<br>`s.furniture.push({ instanceId: action.instanceId, furnitureId: action.furnitureId, placement: null })` |
| `place-furniture` | 1. `s.world.lastSafeWorldId === 'home'`<br>2. `const item = s.furniture.find(f => f.instanceId === action.instanceId)` が存在<br>3. `action.placement !== null` の場合:<br>&nbsp;&nbsp;a. 対象 `houseId` が配置済み `house_small` であること<br>&nbsp;&nbsp;b. `furniturePlacementError(s.furniture, item, action.placement) === null` | 1. `'模様替えはマイアイランドの家で行えます。'`<br>2. `'持ち物から家具を選んでください。'`<br>3a. `'配置先の家が見つかりません。'`<br>3b. `furniturePlacementError` の返却メッセージ | `s.furnitureUndo = { instanceId: item.instanceId, placement: item.placement ? { ...item.placement } : null }`<br>`item.placement = action.placement ? { ...action.placement } : null` |
| `undo-furniture` | 1. `s.world.lastSafeWorldId === 'home'`<br>2. `action.houseId` が配置済み `house_small` であること<br>3. `const undo = s.furnitureUndo` が非 `null`<br>4. `const item = s.furniture.find(f => f.instanceId === undo.instanceId)` が存在<br>5. `item.placement?.houseId === action.houseId \|\| undo.placement?.houseId === action.houseId`<br>6. `undo.placement !== null` の場合、配置先ハウス有効＆`furniturePlacementError === null` | 1. `'模様替えはマイアイランドの家で行えます。'`<br>2. `'この家では取り消せません。'`<br>3. `'取り消せる模様替え操作がありません。'`<br>4. `'対象の家具が見つかりません。'`<br>5. `'この家では取り消せません。'`<br>6. `furniturePlacementError` の返却メッセージ | `item.placement = undo.placement ? { ...undo.placement } : null`<br>`s.furnitureUndo = null` |
| `place` / `undo`（既存・家の収納時フック） | 既存ルールそのまま | 既存メッセージそのまま | `edit.placement === null && isEnterableBuilding(building.buildingId)` のとき、該当 `houseId` の全家具を `placement = null` に戻し、該当 `houseId` または回収家具を参照する `s.furnitureUndo` を `null` にする |

#### `src/furniture/catalog.ts` エクスポート関数シグネチャ一覧
```ts
export function isEnterableBuilding(id: BuildingId): boolean;
export function houseDoorPoint(placement: Placement): Point;
export function houseExitPoint(placement: Placement): Point;
export function nearestHouseEntrance(buildings: Building[], at: Point): Building | undefined;
export function furnitureFootprint(id: FurnitureId, p: Pick<FurniturePlacement, 'x' | 'z' | 'rotation'>): Rect;
export function furniturePlacementError(
  items: FurnitureItem[],
  target: FurnitureItem,
  p: FurniturePlacement,
): string | null;
export function defaultFurniturePlacement(
  items: FurnitureItem[],
  target: FurnitureItem,
  houseId: string,
  player: Point,
): FurniturePlacement;
export function rectDistance(box: Rect, point: Point): number;
export function nearestInteractiveFurniture(
  items: FurnitureItem[],
  houseId: string,
  at: Point,
): FurnitureItem | undefined;
export function makeRoomMap(houseId: string, label?: string): MapDef;
```

---

## 4. 3D描画・カメラ・衝突判定設計

### 4.1 室内シーン描画（`src/engine/models.ts` & `src/engine/WorldView.tsx`）

#### 4.1.1 オープンカットアウェイ壁構成（ジオラマ表現）
三人称カメラおよび俯瞰配置カメラが南東（`+X, +Z`）側から見下ろす前提に合わせ、**北・西をフル高さ壁、南・東を低いカットアウェイ腰壁**とする。

- **床** (`roomMap.platforms`):
  - `lot(terrain, { x: -4, z: -4, width: 8, depth: 8, top: 0, color: 0xd9b382 })`
  - `ModelKit.room(parent)` で板張り感の薄い木目ライン（`0xc9a06d`, 厚み `0.01`, `y = 0.006`, 間隔 `1.0m` の細い帯）と幅木（ベースボード `0x8c6240`）を追加。
- **北壁 (`z = -4`, フル高さ `3.0m`)** — `northWall: THREE.Group`:
  - 壁本体: `0xf6ead0`（暖かいクリーム色）、`width=8.4, height=3.0, depth=0.24`, `x=0, y=1.5, z=-4.12`。
  - 窓2つ (`x = -2.0` と `x = +2.0`, `y = 1.72, z = -3.98`): 木枠 (`0x8e6140`, `1.44×1.14×0.08`) + 空色ガラス (`0x9ad4e0`, `1.24×0.94×0.06`) + 十字格子 (`0xf7f1e0`)。
- **西壁 (`x = -4`, フル高さ `3.0m`)** — `westWall: THREE.Group`:
  - 壁本体: `0xefe0be`（わずかに陰影差をつけたクリーム色）、`width=0.24, height=3.0, depth=8.4`, `x=-4.12, y=1.5, z=0`。
  - 窓1つ (`x = -3.98, y = 1.72, z = -0.5`): 北壁と同デザインの窓。
- **東壁 (`x = +4`, 低カットアウェイ壁 `0.42m`)**:
  - `0xe8d7b2`, `width=0.24, height=0.42, depth=8.4`, `x=4.12, y=0.21, z=0` + 上端木枠 (`0x9c724d`, `0.28×0.06×8.4`, `y=0.44`)。
- **南壁 (`z = +4`, 低カットアウェイ壁 `0.36m` ＋ 出入口開口)**:
  - 左側 (`x ∈ [-4.12, -1.0]`, `width=3.12`) と右側 (`x ∈ [1.0, 4.12]`, `width=3.12`) に低壁を配置し、中央 `x ∈ [-1, 1]`（幅 `2.0m`）を開口してドア枠の敷居 (`0x8a5e3c`, `2.04×0.06×0.30`, `x=0, y=0.03, z=4.05`) を置く。
  - **玄関マット**: `x=0, y=0.015, z=3.45` に暖かい玄関マット (`0x5c8b78`, `1.5×0.03×0.8` + 縁 `0xe5c47a`) を敷き、出入口位置と配置禁止ゾーンを直感的に伝える。
- **動的背面カットアウェイ（360度カメラ回転対応）**:
  - プレイヤーが手動でカメラを北側・西側へ回した場合でも視界を遮らないよう、`draw()` 内で毎フレーム次を適用する:
    ```ts
    if (indoorWalls) {
      indoorWalls.north.visible = camera.position.z > -3.5;
      indoorWalls.west.visible = camera.position.x > -3.5;
    }
    ```
- **屋外環境との分離 (`outdoorEnv` グループ)**:
  - 海面 (`320×320`) と雲22個を `outdoorEnv = new THREE.Group()` にまとめ、`isIndoor = world.id.startsWith('house-')` の間は `outdoorEnv.visible = false` とする。
  - 室内時の背景色は落ち着いた暖色ダーク `0x2b2522`、フォグは `null`（屋外へ戻ったら `0xa9d3dc` と `Fog(0xa9d3dc, 40, 112)` へ復元）。
  - 照明は既存の `DirectionalLight` + `HemisphereLight` に加え、室内時のみ `HemisphereLight` の地面側カラーを暖色寄り（または強度 `1.95`）にして家具の立体感と色を明るく保つ。

#### 4.1.2 屋外「小さな家」の外観アップデート（玄関の分かりやすさ向上）
`ModelKit.prefab` の `house_small` 分岐に以下2点を追加する（既存フットプリント `4×4` は変更しない）:
- ドアノブ (`0xf2cc70`, `0.09×0.09×0.08`, `x=0.22, y=0.90, z=depth/2 - 0.01`)
- 小さな玄関ステップマット (`0x6b9478`, `1.04×0.04×0.36`, `x=0, y=0.02, z=depth/2 + 0.14`) — 回転しても玄関側が一目で分かる。

#### 4.1.3 室内配置モードのグリッド・出入口禁止ゾーン・ゴーストプレビュー
- **室内専用グリッド**: `indoorGrid = new THREE.GridHelper(8, 8, 0x7b5d3b, 0xb89668)`（`y = 0.036`）。
  - `grid.visible = next.building && !isIndoor`
  - `indoorGrid.visible = next.building && isIndoor`
- **出入口禁止ゾーン表示 (`doorZoneOverlay`)**:
  - `kit.box(doorZoneOverlay, 0xd89b52, 2.0, 0.02, 2.0, 0, 0.032, 3, 0.28)`（`roomDoorClearZone` の `{ x: -1, z: 2, width: 2, depth: 2 }` に一致）。
  - `doorZoneOverlay.visible = next.building && isIndoor` とし、模様替え中だけ「ここは出入口だから置けない」ことを視覚表示する。
- **ゴーストプレビュー & ラグ重ね置き高さ**:
  - `VisualBuilding` を拡張:
    ```ts
    export interface VisualBuilding {
      id: string;
      type: string;
      area: Rect;
      rotation: number;
      walkable?: boolean;
      elevated?: boolean; // ラグの上の立体家具は +0.03m 持ち上げてZファイティング防止
      lit?: boolean;      // フロアランプの点灯状態
    }
    ```
  - 配置可（`preview.valid === true`）なら半透明 `opacity = 0.6` の通常カラー、配置不可（`preview.valid === false`）なら半透明赤 `0xc45850`（屋外建築と完全統一）。
  - `solids = next.buildings.filter(b => b.type !== 'stone_path' && !b.walkable)` とすることで、ラグ (`walkable: true`) の上を自由に歩ける。

### 4.2 カメラ設定と室内⇔屋外のクリーン切替手順

#### カメラパラメータ比較
| 状態 | `target` | `eye` / `yaw, pitch, distance` | 備考 |
|---|---|---|---|
| 屋外歩行 | `(pos.x, max(feet, -1) + 1.12, pos.z)` | 初期 `yaw=0.45, pitch=0.46, dist=6.0`（`pitch∈[0.12, 1.1], dist∈[3, 10]`） | 既存そのまま。建物レイクリップ有効 |
| 屋外建築 | `buildingArea` 中央 `(0, 0, 0)` | `target + (14, 23, 21)` | 既存そのまま |
| 室内歩行 | `(pos.x, feet + 1.05, pos.z)` | 初期 `yaw=0.32, pitch=0.62, dist=6.6`（`pitch∈[0.28, 1.15], dist∈[4.2, 9.2]`） | 見下ろし寄りで部屋全体が見やすい。家具への過剰レイクリップは無効化し、壁の動的非表示で視界確保 |
| 室内模様替え | 部屋中央 `(0, 0.25, 0)` | `(5.6, 9.4, 8.4)` | 8×8全マスが画面内に大きく収まり、タップ・クリック精度が高い |

#### 室内⇔屋外切替時のクリーンリセット手順
1. **入室 (`enterHouse(house: Building)`)**:
   - `setBuild(null); setFurnitureBuild(null); setPanel(null);`
   - `setHomeReturnSpawn(houseExitPoint(house.placement!));`（退室時の復帰先を記憶）
   - `setActiveHouseId(house.instanceId);`
   - `setPosition(roomSpawn);`
   - `playSound('door');`
   - `WorldView` は `world.id` が `'home'` → `` `house-${house.instanceId}` `` に変化したのを検知し、`position = roomSpawn`, `orientation = 0`, `feet = velocity = falling = walked = 0`, `yaw = 0.32, pitch = 0.62, distance = 6.6`, `clear()`（全キー・ポインタ・タッチスティック解放）を即時実行、さらに `camera.position.copy(eye)` でスナップしてカメラのガタつきを防止する。
2. **退室 (`exitHouse()`)**:
   - 退室先座標を `houseExitPoint(currentHouse.placement)` に対して `recoverPosition(..., maps.home.spawn, outdoorSolids, maps.home.platforms)` で算出（万一ハウスが見つからない場合は `maps.home.spawn`）。
   - `setFurnitureBuild(null); setPanel(null);`
   - `setHomeReturnSpawn(safeExit);`
   - `setActiveHouseId(null);`
   - `setPosition(safeExit);`
   - `playSound('door');`
   - `WorldView` は `world.id` が `` `house-${id}` `` → `'home'` に変化したのを検知し、`position = next.spawn`（＝`safeExit`）, 屋外カメラ初期値, `clear()` を即時実行。
3. **室内からマップ移動 (`travel(id)`) / タイトル復帰 (`title()`)**:
   - `setActiveHouseId(null); setFurnitureBuild(null); setHomeReturnSpawn(null);` を必ず同時実行し、他島やタイトルへ室内の状態を持ち越さない。

---

## 5. UI/HUD・アクセシビリティ設計

### 5.1 室内HUD構成（通常モード vs シンプルHUDモード）
既存の `.hud-top`, `.objective`, `.context-button`, `.game-nav`, `.build-controls` をそのまま流用し、室内時のみ文言とボタンを最適化する。

- **上部バー (`.hud-top`)**:
  - ワールドラベル: 小見出し `MY HOUSE` / タイトル `小さな家`（複数軒なら `小さな家 #1`）
  - 通常HUD: `ResourceBar` + レベルピル + 右端 `「外に出る」` ボタン（迷わずいつでも外へ出られる）
  - シンプルHUD (`settings.simpleHUD === true`): ワールドラベル + 右端 `「外に出る」` ボタンのみ（スッキリ維持）
- **下部ナビ (`.game-nav`)**（配置モード外）:
  - 通常HUD: `[外に出る]` `[模様替え]` `[家具ショップ]` `[学習]` `[メニュー]`
  - シンプルHUD: `[外に出る]` `[模様替え]` `[メニュー]`（家具ショップは模様替え内およびメニューからアクセス可能）
- **コンテキストボタン (`.context-button.primary`)**:
  - 屋外の家の玄関付近: `E ／ タップ  家に入る`
  - 室内の玄関マット付近: `E ／ タップ  外に出る`
  - 室内のインタラクティブ家具付近: `E ／ タップ  学習机で勉強する` 等
- **配置モードオーバーレイ (`FurnitureControls`)**:
  - 既存の `.build-controls` クラスを共有。
  - 表示内容: 家具名・サイズ、ガイド文 `「床を選ぶか、ボタンで1マスずつ動かそう。」`、`↑ ← ↓ →` ボタン、`X {x} Z {z} {rotation}° / 配置できます（or エラー）`、`回転`・`ここに配置`・`戻る` ボタン。

### 5.2 キーボードショートカット整合表

| キー | 屋外通常時（既存） | 室内通常時（新規） | 建築 / 模様替え配置モード |
|---|---|---|---|
| `W/A/S/D`, 矢印 | アバター移動 | アバター移動 | **室内模様替え時のみ**: 1マス移動（`↑←↓→` ボタンと同等） |
| `Shift` / `Space` | 走る / ジャンプ | 走る / ジャンプ | 無効 |
| `E` / `F` | 近くのマーカー実行（家の玄関なら入室） | 退室（最優先）または近くの家具アクション | 無効 |
| `B` / `I` | 建築・持ち物を開く | **模様替え（家具一覧）を開く** | 無効 |
| `M` | マップを開く | マップを開く | 無効 |
| `L` | 学習ミッションを開く | 学習ミッションを開く | 無効 |
| `R` | 無効 | 無効 | 90度回転 |
| `Enter` | 無効 | 無効 | ここに配置（ボタンフォーカス中を除く） |
| `Escape` | メニューを開く | メニューを開く | 配置モードを閉じて持ち物/模様替えへ戻る |

### 5.3 アクセシビリティ・レスポンシブ・フォールバック整合
- **文字サイズ 1.0 / 1.25 / 1.5倍 (`--text-scale`)**:
  - 全モーダル内のショップタブ・家具リスト・`FurnitureControls` で固定幅テキストを使わず、`flex-wrap: wrap` と `min-width: 0` を徹底。`800×600` および `600×800` + `textScale = 1.5` で `dialog.scrollWidth <= dialog.clientWidth + 2` を必ず満たす。
- **タッチ操作 & 左利き対応**:
  - 全ボタン `min-height: 48px`（既存ベースCSS継承）。
  - 室内歩行中も `WorldView` の `.touch-controls`（移動スティック + 走る/ジャンプ、`leftHanded` 切替）がそのまま動作し、`furnitureBuild` 中は自動で非表示＆タッチ状態リセット。
  - `<= 599px` の狭い画面では既存の `.catalog .building-icon { display: none; }` と同様に `.furniture-icon` も非表示にして横あふれを防ぐ。
- **WebGL 利用不可フォールバック (`unavailable === true`)**:
  - 家具ショップでの購入は 3D 非依存で動作可能（メニューまたはショップから購入可）。
  - 室内への入室・室内配置は 3D 必須のため、屋外建築と同様に `!unavailable` を条件にボタン無効化し、採掘クエストやデータ管理の導線を妨げない。
- **効果音 (`src/ui/audio.ts`)**:
  - `useGameAudio` の返却関数の引数型を `'gather' | 'build' | 'learn' | 'shop' | 'door'` に拡張（既存3種の音色は変更せず、`'shop'` に `[523.25, 659.25]`、`'door'` に `[329.63, 392]` を追加）。

---

## 6. ファイル構成と実装タスク分割

### 6.1 厳守すべき技術制約（実装者チェックリスト）
1. **`tsconfig.json` 準拠**:
   - `strict: true`
   - `verbatimModuleSyntax: true` → 型インポートは必ず `import type { ... } from './xxx.ts'` を使用すること。
   - `allowImportingTsExtensions: true` → 相対インポートには必ず `.ts` / `.tsx` 拡張子を付けること。
2. **Node 24 `node --test` 型ストリップ制約**:
   - `tests/*.test.ts` から読み込まれる全モジュール（`src/furniture/catalog.ts`, `src/app/state.ts`, `src/app/domain.ts`, `src/persistence/backup.ts`, `src/worlds/*`, `src/building/*`）では:
     - **`enum` を使用禁止**（`as const` とリテラルユニオンを使用）。
     - **コンストラクタのパラメータプロパティ (`constructor(private x: number)`) を使用禁止**。
     - **Three.js・React・DOM API に一切依存させないこと**（純粋 TypeScript のみ）。
3. **Vite サブパス (`/study-world/`) 互換**:
   - ルート絶対パス参照（`/assets/...` 等）を追加しないこと。描画はすべて `ModelKit` のプロシージャル3Dと CSS で完結させる。
4. **既存テスト非破壊**:
   - `tests/domain.test.ts`, `tests/geometry.test.ts`, `tests/math.test.ts`, `e2e/native-storage.mjs` の既存アサーションは一切変更しない。`e2e/game.spec.ts` も既存の T01〜T16 テストは変更せず、新規テストケースを末尾に追加する。

### 6.2 新規・変更ファイル一覧と責務

| 区分 | ファイルパス | 責務・変更内容 |
|---|---|---|
| **新規** | `src/furniture/catalog.ts` | 家具10種カタログ定義、室内定数（`roomArea`, `roomSpawn`, `roomExitPoint`, `roomDoorClearZone`, `roomObstacles`）、フットプリント・配置バリデーション・初期位置探索・玄関座標計算・室内マップ生成・インタラクティブ家具検出（純粋TS） |
| **新規** | `src/ui/Furniture.tsx` | `FurnitureShopPanel`（家具ショップUI）、`FurnitureInventory`（室内模様替え・持ち物UI）、`FurnitureControls`（室内配置HUD操作パネル） |
| **新規** | `tests/furniture.test.ts` | 家具購入・入室判定・室内配置/回転/境界/入口ブロック/ラグ重ね置き/30個上限・Undo・家収納時の家具自動回収・旧Ver.1.0セーブ互換マイグレーションの単体テスト |
| **変更** | `src/app/state.ts` | `Save` に `furniture: FurnitureItem[]` と `furnitureUndo: FurnitureUndo | null` を追加（`schemaVersion: 1` 維持）、`createSave()` 初期化 |
| **変更** | `src/app/domain.ts` | `buy-furniture`, `place-furniture`, `undo-furniture` コマンド追加。既存 `place` / `undo` で `house_small` が収納された際の室内家具自動回収フック追加 |
| **変更** | `src/persistence/backup.ts` | 旧Ver.1.0セーブの `furniture`/`furnitureUndo` 自動補完＋配置先ハウス存在・座標・重複・Undo履歴の厳密バリデーション追加 |
| **変更** | `src/worlds/maps.ts` | `MarkerKind` に `'door'` を追加、`MapDef['id']` に `` `house-${string}` `` を追加 |
| **変更** | `src/engine/models.ts` | `house_small` 外観にドアノブ・玄関マット追加、`marker()` の `'door'` 対応、`room()`（オープンカットアウェイ8×8室内）追加、`furniturePrefab()`（家具10種のプロシージャル3D）追加 |
| **変更** | `src/engine/WorldView.tsx` | `VisualBuilding` 拡張（`walkable`, `elevated`, `lit`）、`outdoorEnv` グループ切替、室内8×8グリッド＆出入口禁止ゾーン表示、室内歩行/模様替えカメラ、北西壁の動的非表示、入退室リセット対応 |
| **変更** | `src/ui/audio.ts` | 効果音種別に `'shop'`, `'door'` を追加 |
| **変更** | `src/ui/Building.tsx` | `Inventory` の配置済み家に配置家具数表示（例: `配置済み・家具3個`）を追加 |
| **変更** | `src/app/App.tsx` | `activeHouseId`, `homeReturnSpawn`, `furnitureBuild`, `litLamps`, `shopTab` 状態管理、入室・退室・室内インタラクション・家具購入・室内配置・Undo・家収納確認・キーボードショートカット統合 |
| **変更** | `src/ui/styles.css` | ショップタブ（`.tab-row`）、家具アイコン・タグ・バッジの軽量スタイル追加（1.5倍文字・モバイル対応） |
| **変更** | `e2e/game.spec.ts` | 新規E2Eシナリオ（家に入る → 家具を買う → 家具を配置・回転 → 退室 → リロード後に室内で復元確認）を末尾に追加 |

### 6.3 推奨実装ステップ順序（ボトムアップ）
1. **Step 1（ドメイン・永続化基盤）**: `src/worlds/maps.ts` → `src/furniture/catalog.ts` → `src/app/state.ts` → `src/app/domain.ts` → `src/persistence/backup.ts`
2. **Step 2（単体テスト先行検証）**: `tests/furniture.test.ts` を作成し、`npm run typecheck` と `npm test` が全件パスすることを確認。
3. **Step 3（3Dエンジン拡張）**: `src/engine/models.ts` → `src/engine/WorldView.tsx`
4. **Step 4（UI・アプリ統合）**: `src/ui/audio.ts` → `src/ui/Furniture.tsx` → `src/ui/Building.tsx` → `src/ui/styles.css` → `src/app/App.tsx`
5. **Step 5（ビルド・E2E・全検証）**: `e2e/game.spec.ts` にシナリオ追加 → `npm run typecheck` → `npm test` → `npm run build` → `npm run test:storage` → `npm run test:e2e` をすべて実行しグリーンを確認。

---

## 7. 検証・テスト計画

### 7.1 既存テスト保護チェックリスト
以下の既存テスト群を**改変せず**全件パスさせること:
- `npm run typecheck` (`tsc --noEmit`)
- `npm test`:
  - `tests/math.test.ts`（算数問題生成・判定）
  - `tests/geometry.test.ts`（歩行衝突・押し戻し・歩行アニメ）
  - `tests/domain.test.ts`（T01〜T15、特に `parseBackup(serialize(s))` 往復一致および `schemaVersion: 2` 拒否）
- `npm run build`（Vite 本番ビルド、ベースパス `/study-world/`）
- `npm run test:storage`（`e2e/native-storage.mjs` IndexedDB スモークテスト）
- `npm run test:e2e`（`e2e/game.spec.ts` 既存5シナリオ T01/T05/T17, T02/T04/T06, T11/T12, T13 800×600 1.5倍タッチ, T16 WebGL無効）

### 7.2 追加する単体テスト（`tests/furniture.test.ts`）

| テストID | テスト内容 | 主な検証ポイント |
|---|---|---|
| `F01` | **家具購入とコイン経済** | ・初回家配置前の `buy-furniture` は `RuleError` で拒否<br>・初回家配置後（残金10C）に `plant` (10C) を購入可能、残高0Cになり持ち物へ追加<br>・コイン不足（例: 残高0Cで `bed` 45C）は拒否<br>・同一 `instanceId` の二重購入拒否<br>・200個上限超過で拒否 |
| `F02` | **家の玄関座標・回転・複数軒入室判定** | ・`houseDoorPoint` / `houseExitPoint` が 0°/90°/180°/270° で正しい面（南/東/北/西）を向くこと<br>・正面からの接近 (`<= 2.2m`) で入室対象が検出され、裏壁側からは検出されないこと<br>・2軒配置時に距離が近い方の `house_small` が選ばれること、`warehouse` は対象外であること |
| `F03` | **室内配置・回転・境界・出入口ブロック防止** | ・`bed` (`2×3`) の 0° (`width: 2, depth: 3`) と 90° (`width: 3, depth: 2`) のフットプリント変換<br>・`roomArea` (`[-4, 4]`) を1マスでもはみ出すと `'部屋の中に収まる場所を選んでください。'`<br>・`roomDoorClearZone` (`x∈[-1,1), z∈[2,4)`) と1マスでも重なると `'出入口の近くには置けません。'`<br>・未配置の家や存在しない `houseId` への配置は拒否 |
| `F04` | **家具同士の重複判定・ラグ重ね置き・複数軒独立・30個上限** | ・`solid` × `solid` の重複は `'ほかの家具と重なっています。'`<br>・`rug` (`floor`) × `rug` (`floor`) の重複は `'ほかのラグと重なっています。'`<br>・`rug` の上に `table` や `bed`（`solid`）を重ね置きできること、逆に `table` の下に `rug` を敷けること<br>・別の家（`houseId` が異なる）の同じ `(x, z)` 座標には問題なく配置できること<br>・1軒あたり30個配置済みで31個目を拒否すること |
| `F05` | **室内家具の移動・収納・Undo** | ・配置 → 移動 → `undo-furniture` で直前の座標へ戻る<br>・収納 (`placement: null`) → `undo-furniture` で再び元の座標へ戻る<br>・別ハウスからの `undo-furniture` 実行は拒否 |
| `F06` | **家の移動時保持・家収納時の家具安全回収** | ・`house_small` を別の屋外座標へ移動しても室内家具の配置がそのまま維持されること<br>・`house_small` を収納 (`place`, `placement: null`) すると、その家の中の家具のみすべて `placement = null` に戻り、別の家の家具は影響を受けないこと<br>・屋外 `undo` によって `house_small` が未配置に戻った場合も同様に室内家具が回収されること |
| `F07` | **セーブ互換性・旧Ver.1.0マイグレーション・不正データ拒否** | ・旧Ver.1.0 JSON（`furniture` / `furnitureUndo` プロパティを `delete` したJSON）を `parseBackup()` で読み込むと `furniture: []`, `furnitureUndo: null` として正常復元されること<br>・家具配置済み新セーブの `parseBackup(serialize(s))` が完全往復一致すること<br>・収納済みの家を指す家具配置、部屋外座標、出入口重複、同レイヤー重複、存在しない `furnitureId`、不正な `furnitureUndo` をすべて `parseBackup()` が拒否すること |
| `F08` | **室内マップ歩行・衝突・インタラクション検出** | ・`makeRoomMap` の `roomSpawn` が `groundAt === 0` かつ壁と非接触であること<br>・壁に向かって `stepAround` しても部屋外（`[-3.52, 3.52]` の外）に出られないこと<br>・`rug` の上を歩行しても衝突せず、`study_desk` 接近時に `nearestInteractiveFurniture` が検出されること |

### 7.3 追加する Playwright E2E シナリオ（`e2e/game.spec.ts`）

**新規テスト名**: `T18 ハウジング：家に入り、家具を買って室内に配置・回転し、退室後に再読込して復元確認`

**実行手順**:
1. `pageerror` リスナーを登録し、`setup(page, 'island')` で開始。
2. チュートリアル宝箱を開け、最初の3問を正解 → 「家を作る」→「作る 小さな家」→「ここに配置」（初期座標 `x=-2, z=4, rotation=0` に配置され、残高は **10コイン**）。
3. 北へ前進（`moveUntil(page, 'w', enterButton)`）し、コンテキストボタン `家に入る` が表示されたらクリック。
4. `[data-world^=house-] canvas` が表示され、HUDに `小さな家` が表示されることを確認。
5. 下部ナビの `家具ショップ` ボタンをクリック → `買う 観葉植物`（10C）をクリック → 確認モーダルで `進む` をクリック → 購入完了後モーダルを閉じる（または `模様替えへ`）。
6. `模様替え` を開き、観葉植物の `配置する` をクリック → `回転` ボタンを1回押して `90°` 表示を確認 → `ここに配置` をクリック。
7. もう一度 `模様替え` を開き、観葉植物が `この部屋に配置済み` になっていることを確認して閉じる。
8. 上部バーまたは玄関の `外に出る` ボタンをクリック → `[data-world=home] canvas` へ復帰することを確認。
9. `await page.reload()` でブラウザを再読み込み → `島の冒険を続ける` → プロフィール選択 → マイアイランド復帰を確認。
10. 再び北へ歩いて `家に入る` をクリック → 室内へ入り、`模様替え` モーダルを開いて観葉植物が `この部屋に配置済み` のまま復元されていること、かつコンソール/ページエラー `errors` が空 `[]` であることを検証する。

---

## 付録：エッジケース確認マトリクス

| エッジケース | 期待動作 |
|---|---|
| チュートリアル中（初回家配置前）にメニューから家具ショップを開く | 購入ボタンは無効で `'まず最初の家を置こう。'` を案内。チュートリアル導線を妨げない |
| 家具配置モード中にアバター自身の足元へ立体家具を重ねて確定しようとする | `furniturePlayerError` により `'立っている場所を空けよう。'` を表示し `ここに配置` を無効化（ラグは配置可） |
| 家具が入った家を収納しようとする | 確認モーダルで「中の家具が持ち物に戻る」旨を明示。確定で全家具を安全に持ち物へ回収 |
| 室内で学習机から採掘ミッションを開始・終了する | モーダルを閉じると同じ室内にシームレス復帰 |
| 室内でマップを開いて中央広場や森林・鉱山へ移動する | `activeHouseId` と `furnitureBuild` をクリーン解除して移動先マップへ遷移 |
| 室内に2軒目の家用の家具を置こうとする（他家に配置中の家具） | 「模様替え」画面では他家配置中と明示し、一度「収納する」で持ち物に戻してから現在地に配置させる |
| 室内でブラウザをリロードする | 最新の家具配置は IndexedDB に保存済み。リロード後は安全にマイアイランドへ復帰し、入室すると全家具がそのまま復元される |
| Ver.1.0 で書き出した JSON バックアップを読み込む | `parseBackup()` が `furniture: []`, `furnitureUndo: null` を自動補完して正常インポート |
