import * as THREE from 'three';
import type { BusStopZone, CityMapLayout, MapCollider } from '../types/game.ts';

/**
 * STUDY BUS 3D City Environment & Map Layout
 * ---------------------------------------------------------------------------
 * Coordinate System (matches src/types/game.ts):
 * - World: Y up (ground Y = 0), X/Z horizontal.
 * - Heading = 0 faces +Z. Forward = (sin(h), 0, cos(h)).
 * - Vehicle local +X is LEFT (Japan left-hand traffic & left passenger doors).
 *   In world space, vehicle left vector is (cos(h), 0, -sin(h)).
 *
 * Road Network (~264m x 264m, worldHalfSize = 132):
 * - Outer arterial ring boulevards centered at X = -84, X = +84, Z = -84, Z = +84
 * - Central cross avenues centered at X = 0, Z = 0
 * - Central roundabout at (0, 0): inner island radius = 11m, outer road radius = 30m
 * - Road width = 20m (asphalt +/-10m from centerline), sidewalks +/-10m..+/-13.5m
 * - All 6 bus stops sit cleanly in the left lane (offset 6.5m from road centerline,
 *   i.e., +/-90.5m), well clear of every intersection and collider.
 */

const ROAD_HALF_WIDTH = 10;
const OUTER_ROAD_POS = 84;
const SIDEWALK_OUTER = 13.5;
const ROUNDABOUT_INNER_R = 11;
const ROUNDABOUT_OUTER_R = 30;

const BUS_STOPS: BusStopZone[] = [
  {
    id: 'stop-diet',
    name: '国会議事堂前',
    landmark: '国会議事堂',
    themeUnitId: 'S01',
    x: -32,
    z: -90.5,
    heading: Math.PI / 2, // Facing +X (East); left curb is -Z (North)
    length: 16,
    width: 5.4,
    order: 1,
  },
  {
    id: 'stop-history',
    name: '歴史資料館前',
    landmark: '歴史博物館',
    themeUnitId: 'S02',
    x: 42,
    z: -90.5,
    heading: Math.PI / 2, // Facing +X (East); left curb is -Z (North)
    length: 16,
    width: 5.4,
    order: 2,
  },
  {
    id: 'stop-castle',
    name: '城下町通り',
    landmark: '天守閣公園',
    themeUnitId: 'S02',
    x: 90.5,
    z: -38,
    heading: 0, // Facing +Z (South); left curb is +X (East)
    length: 16,
    width: 5.4,
    order: 3,
  },
  {
    id: 'stop-modern',
    name: 'みなと近代化広場',
    landmark: '赤レンガ倉庫',
    themeUnitId: 'S03',
    x: 42,
    z: 90.5,
    heading: -Math.PI / 2, // Facing -X (West); left curb is +Z (South / Waterfront)
    length: 16,
    width: 5.4,
    order: 4,
  },
  {
    id: 'stop-port',
    name: '国際交流ポート',
    landmark: '国際ターミナル',
    themeUnitId: 'S04',
    x: -42,
    z: 90.5,
    heading: -Math.PI / 2, // Facing -X (West); left curb is +Z (South / Waterfront)
    length: 16,
    width: 5.4,
    order: 5,
  },
  {
    id: 'stop-civic',
    name: '市民センター前',
    landmark: '市役所・広場',
    themeUnitId: 'S01',
    x: -90.5,
    z: 38,
    heading: Math.PI, // Facing -Z (North); left curb is -X (West)
    length: 16,
    width: 5.4,
    order: 6,
  },
];

const MAP_COLLIDERS: MapCollider[] = [
  // Central roundabout clock tower island (strictly inside r = 11m; max corner r = 10.18m)
  { id: 'central-island', x: 0, z: 0, halfWidth: 7.2, halfDepth: 7.2, kind: 'prop' },

  // --- Outer North Perimeter (Z <= -101, clear of Z = -94 road & -97.5 sidewalk) ---
  { id: 'landmark-diet', x: -32, z: -111, halfWidth: 16, halfDepth: 9, kind: 'building' },
  { id: 'landmark-history', x: 42, z: -111, halfWidth: 14, halfDepth: 9, kind: 'building' },
  { id: 'north-center-hall', x: 5, z: -112, halfWidth: 9, halfDepth: 8, kind: 'building' },
  { id: 'nw-corner-tower', x: -111, z: -111, halfWidth: 10, halfDepth: 10, kind: 'building' },
  { id: 'ne-corner-tower', x: 111, z: -111, halfWidth: 10, halfDepth: 10, kind: 'building' },

  // --- Outer East Perimeter (X >= 101, clear of X = 94 road & 97.5 sidewalk) ---
  { id: 'landmark-castle', x: 111, z: -38, halfWidth: 10, halfDepth: 13, kind: 'building' },
  { id: 'east-center-pavilion', x: 112, z: 0, halfWidth: 9, halfDepth: 8, kind: 'building' },
  { id: 'east-south-town', x: 111, z: 38, halfWidth: 10, halfDepth: 15, kind: 'building' },

  // --- Outer South Waterfront (Z >= 100, clear of Z = 94 road & 97.5 sidewalk) ---
  { id: 'landmark-modern', x: 42, z: 107, halfWidth: 14, halfDepth: 7, kind: 'building' },
  { id: 'landmark-port', x: -42, z: 107, halfWidth: 15, halfDepth: 7, kind: 'building' },
  { id: 'harbor-seawall-center', x: 0, z: 110, halfWidth: 18, halfDepth: 3, kind: 'boundary' },
  { id: 'harbor-seawall-east', x: 92, z: 110, halfWidth: 28, halfDepth: 3, kind: 'boundary' },
  { id: 'harbor-seawall-west', x: -92, z: 110, halfWidth: 28, halfDepth: 3, kind: 'boundary' },

  // --- Outer West Perimeter (X <= -101, clear of X = -94 road & -97.5 sidewalk) ---
  { id: 'landmark-civic', x: -111, z: 38, halfWidth: 10, halfDepth: 13, kind: 'building' },
  { id: 'west-center-annex', x: -112, z: 0, halfWidth: 9, halfDepth: 8, kind: 'building' },
  { id: 'west-north-school', x: -111, z: -38, halfWidth: 10, halfDepth: 15, kind: 'building' },

  // --- NW Inner Quadrant (X in [-66,-17], Z in [-66,-17], all corners r >= 42.5m > 33.5m) ---
  { id: 'quad-nw-main', x: -52, z: -52, halfWidth: 14, halfDepth: 14, kind: 'building' },
  { id: 'quad-nw-south', x: -52, z: -24, halfWidth: 13, halfDepth: 7, kind: 'building' },
  { id: 'quad-nw-east', x: -24, z: -52, halfWidth: 7, halfDepth: 13, kind: 'building' },

  // --- NE Inner Quadrant (X in [17,66], Z in [-66,-17], all corners r >= 42.5m) ---
  { id: 'quad-ne-main', x: 52, z: -52, halfWidth: 14, halfDepth: 14, kind: 'building' },
  { id: 'quad-ne-south', x: 52, z: -24, halfWidth: 13, halfDepth: 7, kind: 'building' },
  { id: 'quad-ne-west', x: 24, z: -52, halfWidth: 7, halfDepth: 13, kind: 'building' },

  // --- SE Inner Quadrant (X in [17,66], Z in [17,66], all corners r >= 42.5m) ---
  { id: 'quad-se-main', x: 52, z: 52, halfWidth: 14, halfDepth: 14, kind: 'building' },
  { id: 'quad-se-north', x: 52, z: 24, halfWidth: 13, halfDepth: 7, kind: 'building' },
  { id: 'quad-se-west', x: 24, z: 52, halfWidth: 7, halfDepth: 13, kind: 'building' },

  // --- SW Inner Quadrant (X in [-66,-17], Z in [17,66], all corners r >= 42.5m) ---
  { id: 'quad-sw-main', x: -52, z: 52, halfWidth: 14, halfDepth: 14, kind: 'building' },
  { id: 'quad-sw-north', x: -52, z: 24, halfWidth: 13, halfDepth: 7, kind: 'building' },
  { id: 'quad-sw-east', x: -24, z: 52, halfWidth: 7, halfDepth: 13, kind: 'building' },
];

export const CITY_MAP_LAYOUT: CityMapLayout = {
  worldHalfSize: 132,
  spawn: {
    x: -66,
    z: -90.5,
    heading: Math.PI / 2, // Facing +X toward 国会議事堂前 (34m ahead)
  },
  stops: BUS_STOPS,
  colliders: MAP_COLLIDERS,
};

interface ResourceTracker {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
}

interface TrafficLightGroup {
  phaseOffset: number;
  redMat: THREE.MeshStandardMaterial;
  yellowMat: THREE.MeshStandardMaterial;
  greenMat: THREE.MeshStandardMaterial;
}

interface StopVisual {
  stopId: string;
  frameMat: THREE.MeshBasicMaterial;
  beaconGroup: THREE.Group;
  beaconMat: THREE.MeshBasicMaterial;
}

function createCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  tracker: ResourceTracker,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, width, height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tracker.textures.push(tex);
  return tex;
}

function createRoadAsphaltTexture(tracker: ResourceTracker, repeatY: number): THREE.CanvasTexture {
  const tex = createCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      // Base asphalt
      ctx.fillStyle = '#383d44';
      ctx.fillRect(0, 0, w, h);

      // Subtle tire-wear darkening in left/right lane centers
      const wearGradL = ctx.createLinearGradient(w * 0.16, 0, w * 0.42, 0);
      wearGradL.addColorStop(0, 'rgba(20,24,28,0)');
      wearGradL.addColorStop(0.5, 'rgba(20,24,28,0.22)');
      wearGradL.addColorStop(1, 'rgba(20,24,28,0)');
      ctx.fillStyle = wearGradL;
      ctx.fillRect(w * 0.16, 0, w * 0.26, h);

      const wearGradR = ctx.createLinearGradient(w * 0.58, 0, w * 0.84, 0);
      wearGradR.addColorStop(0, 'rgba(20,24,28,0)');
      wearGradR.addColorStop(0.5, 'rgba(20,24,28,0.22)');
      wearGradR.addColorStop(1, 'rgba(20,24,28,0)');
      ctx.fillStyle = wearGradR;
      ctx.fillRect(w * 0.58, 0, w * 0.26, h);

      // Fine mineral aggregate noise
      let seed = 1337;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 4200; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const shade = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.09)';
        ctx.fillStyle = shade;
        ctx.fillRect(x, y, 2, 2);
      }

      // Solid white outer edge lines (representing +/-6.3m on 14m road)
      ctx.fillStyle = '#ebeff2';
      ctx.fillRect(w * 0.045, 0, w * 0.018, h);
      ctx.fillRect(w * 0.937, 0, w * 0.018, h);

      // Dashed white/amber Japanese centerline
      ctx.fillStyle = '#f2c84b';
      const dashLen = h * 0.34;
      ctx.fillRect(w * 0.491, h * 0.08, w * 0.018, dashLen);
      ctx.fillRect(w * 0.491, h * 0.58, w * 0.018, dashLen);
    },
    tracker,
    1,
    repeatY,
  );
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createPlainAsphaltTexture(tracker: ResourceTracker): THREE.CanvasTexture {
  return createCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#3a3f46';
      ctx.fillRect(0, 0, w, h);
      let seed = 4242;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 1800; i++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
        ctx.fillRect(rand() * w, rand() * h, 2, 2);
      }
    },
    tracker,
    3,
    3,
  );
}

function createCrosswalkTexture(tracker: ResourceTracker): THREE.CanvasTexture {
  return createCanvasTexture(
    512,
    128,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(244, 247, 250, 0.92)';
      const stripes = 8;
      const stride = w / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillRect(i * stride + stride * 0.2, h * 0.12, stride * 0.55, h * 0.76);
      }
    },
    tracker,
  );
}

function createBusBayRoadTexture(tracker: ResourceTracker): THREE.CanvasTexture {
  return createCanvasTexture(
    512,
    256,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      // Subtle tinted bus bay surface
      ctx.fillStyle = 'rgba(28, 78, 128, 0.22)';
      ctx.fillRect(10, 10, w - 20, h - 20);

      // Crisp yellow/white Japanese bus bay border
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 12;
      ctx.strokeRect(14, 14, w - 28, h - 28);

      // Diagonal entry/exit hatching
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.lineWidth = 6;
      ctx.setLineDash([18, 14]);
      ctx.strokeRect(30, 30, w - 60, h - 60);
      ctx.setLineDash([]);

      // Bold road lettering
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.font = 'bold 64px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('BUS STOP', w * 0.5, h * 0.52);
    },
    tracker,
  );
}

function createSidewalkTexture(tracker: ResourceTracker): THREE.CanvasTexture {
  return createCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#cfd4da';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#b4bbc4';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 4; i++) {
        const p = (i * w) / 4;
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(w, p);
        ctx.stroke();
      }
      // Subtle concrete speckle
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.05)';
        ctx.fillRect((i * 73) % w, (i * 131) % h, 2, 2);
      }
    },
    tracker,
    24,
    24,
  );
}

function createWindowFacadeTexture(
  tracker: ResourceTracker,
  palette: { wall: string; glass: string; frame: string; highlight: string; cols: number; rows: number },
): THREE.CanvasTexture {
  return createCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = palette.wall;
      ctx.fillRect(0, 0, w, h);

      const cellW = w / palette.cols;
      const cellH = h / palette.rows;

      for (let r = 0; r < palette.rows; r++) {
        // Floor slab ledge
        ctx.fillStyle = 'rgba(0,0,0,0.09)';
        ctx.fillRect(0, r * cellH, w, 4);

        for (let c = 0; c < palette.cols; c++) {
          const padX = cellW * 0.18;
          const padY = cellH * 0.2;
          const x = c * cellW + padX;
          const y = r * cellH + padY;
          const ww = cellW - padX * 2;
          const wh = cellH - padY * 2;

          // Frame
          ctx.fillStyle = palette.frame;
          ctx.fillRect(x - 2, y - 2, ww + 4, wh + 4);

          // Glass gradient
          const grad = ctx.createLinearGradient(x, y, x, y + wh);
          grad.addColorStop(0, palette.highlight);
          grad.addColorStop(0.55, palette.glass);
          grad.addColorStop(1, '#1d3247');
          ctx.fillStyle = grad;
          ctx.fillRect(x, y, ww, wh);

          // Window mullion
          ctx.fillStyle = palette.frame;
          ctx.fillRect(x + ww * 0.5 - 1, y, 2, wh);
        }
      }
    },
    tracker,
    1,
    1,
  );
}

function createRedBrickTexture(tracker: ResourceTracker): THREE.CanvasTexture {
  return createCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#c9bdb0'; // mortar
      ctx.fillRect(0, 0, w, h);
      const rows = 16;
      const cols = 8;
      const bh = h / rows;
      const bw = w / cols;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (bw * 0.5);
        for (let c = -1; c <= cols; c++) {
          const tone = (r * 7 + c * 13) % 3;
          ctx.fillStyle = tone === 0 ? '#9e3f32' : tone === 1 ? '#8c3429' : '#ad4a3c';
          ctx.fillRect(c * bw + offset + 1.5, r * bh + 1.5, bw - 3, bh - 3);
        }
      }
      // Subtle arched window bays painted onto upper courses
      ctx.fillStyle = '#243447';
      for (let i = 0; i < 3; i++) {
        const wx = w * (0.16 + i * 0.34);
        ctx.fillRect(wx - 16, h * 0.35, 32, h * 0.42);
        ctx.beginPath();
        ctx.arc(wx, h * 0.35, 16, Math.PI, 0);
        ctx.fill();
        ctx.strokeStyle = '#e6ddd0';
        ctx.lineWidth = 3;
        ctx.strokeRect(wx - 16, h * 0.35, 32, h * 0.42);
      }
    },
    tracker,
    2,
    1,
  );
}

function createCastleStoneTexture(tracker: ResourceTracker): THREE.CanvasTexture {
  return createCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#5c6166';
      ctx.fillRect(0, 0, w, h);
      const rows = 8;
      const cols = 6;
      const rh = h / rows;
      const cw = w / cols;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (cw * 0.45);
        for (let c = -1; c <= cols; c++) {
          const v = 108 + ((r * 19 + c * 31) % 34);
          ctx.fillStyle = `rgb(${v}, ${v + 2}, ${v - 2})`;
          ctx.fillRect(c * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
        }
      }
    },
    tracker,
    2,
    1,
  );
}

function createSkyTexture(tracker: ResourceTracker): THREE.CanvasTexture {
  return createCanvasTexture(
    64,
    512,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0.0, '#1e66b8');
      grad.addColorStop(0.28, '#4a9be3');
      grad.addColorStop(0.47, '#a7d6f7');
      grad.addColorStop(0.52, '#e6f3fc');
      grad.addColorStop(0.62, '#c8dfee');
      grad.addColorStop(1.0, '#7aa4bf');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    },
    tracker,
  );
}

function createBusStopSignTexture(stop: BusStopZone, tracker: ResourceTracker): THREE.CanvasTexture {
  return createCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      // Blue outer circle
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w * 0.46, 0, Math.PI * 2);
      ctx.fillStyle = '#0f5fb8';
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      // White middle band
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(w * 0.08, h * 0.37, w * 0.84, h * 0.26);

      // Top text: バス停
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('バス停', w / 2, h * 0.24);

      // Middle stop name
      ctx.fillStyle = '#0b3c78';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText(stop.name.slice(0, 7), w / 2, h * 0.5);

      // Bottom order badge
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(`No.${stop.order}`, w / 2, h * 0.76);
    },
    tracker,
  );
}

function trackGeo<T extends THREE.BufferGeometry>(geo: T, tracker: ResourceTracker): T {
  tracker.geometries.push(geo);
  return geo;
}

function trackMat<T extends THREE.Material>(mat: T, tracker: ResourceTracker): T {
  tracker.materials.push(mat);
  return mat;
}

export function buildCityScene(scene: THREE.Scene): {
  update: (elapsed: number, activeStopId: string | null) => void;
  dispose: () => void;
} {
  const tracker: ResourceTracker = {
    geometries: [],
    materials: [],
    textures: [],
  };
  const root = new THREE.Group();
  root.name = 'study-bus-city';
  scene.add(root);

  // --- Atmosphere, Sky Dome & Lighting ---
  scene.background = new THREE.Color(0xcde5f8);
  scene.fog = new THREE.FogExp2(0xd8ebf8, 0.0021);

  const skyGeo = trackGeo(new THREE.SphereGeometry(380, 24, 16), tracker);
  const skyTex = createSkyTexture(tracker);
  const skyMat = trackMat(
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }),
    tracker,
  );
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  root.add(skyMesh);

  const hemiLight = new THREE.HemisphereLight(0xdff1ff, 0x677a5c, 0.88);
  hemiLight.position.set(0, 80, 0);
  root.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff5e0, 1.55);
  sunLight.position.set(78, 118, 52);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 310;
  const shadowExtent = 148;
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.00045;
  root.add(sunLight);

  // Subtle cool fill light from harbor direction
  const fillLight = new THREE.DirectionalLight(0x9ecaff, 0.32);
  fillLight.position.set(-60, 40, -70);
  root.add(fillLight);

  // --- Shared Materials ---
  const grassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6f9e5a, roughness: 0.92 }), tracker);
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({ map: createSidewalkTexture(tracker), roughness: 0.85 }),
    tracker,
  );
  const curbMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb6bec8, roughness: 0.82 }), tracker);
  const plainAsphaltMat = trackMat(
    new THREE.MeshStandardMaterial({ map: createPlainAsphaltTexture(tracker), roughness: 0.88 }),
    tracker,
  );
  const metalDarkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2b333d, roughness: 0.4, metalness: 0.7 }),
    tracker,
  );
  const metalSilverMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.72 }),
    tracker,
  );
  const whitePaintMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.5 }), tracker);
  const warmStoneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6dfd3, roughness: 0.72 }), tracker);
  const darkRoofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2f3b49, roughness: 0.65 }), tracker);
  const copperRoofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b7a6c, roughness: 0.52, metalness: 0.25 }), tracker);
  const glassFacadeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x7cb8e4,
      roughness: 0.12,
      metalness: 0.25,
      clearcoat: 0.7,
    }),
    tracker,
  );
  const shelterGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xbde2ff,
      transparent: true,
      opacity: 0.42,
      roughness: 0.08,
      metalness: 0.15,
    }),
    tracker,
  );
  const woodBenchMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9b663b, roughness: 0.75 }), tracker);
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4c35, roughness: 0.9 }), tracker);
  const leafGreenMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3c7d42, roughness: 0.82 }), tracker);
  const leafLightMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x559b4f, roughness: 0.82 }), tracker);
  const sakuraMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf7b7ce, roughness: 0.78 }), tracker);

  // Procedural facade materials
  const officeTex = createWindowFacadeTexture(tracker, {
    wall: '#d8e0e8',
    glass: '#3b6ea5',
    frame: '#556270',
    highlight: '#93c5fd',
    cols: 4,
    rows: 6,
  });
  const warmAptTex = createWindowFacadeTexture(tracker, {
    wall: '#e8dcc8',
    glass: '#476b8a',
    frame: '#7d6e5d',
    highlight: '#a8cbe8',
    cols: 4,
    rows: 5,
  });
  const slateOfficeTex = createWindowFacadeTexture(tracker, {
    wall: '#bfc8d1',
    glass: '#2c527a',
    frame: '#3d4854',
    highlight: '#7bb5e8',
    cols: 5,
    rows: 6,
  });
  const brickTex = createRedBrickTexture(tracker);
  const castleStoneTex = createCastleStoneTexture(tracker);

  const officeMat = trackMat(new THREE.MeshStandardMaterial({ map: officeTex, roughness: 0.55 }), tracker);
  const warmAptMat = trackMat(new THREE.MeshStandardMaterial({ map: warmAptTex, roughness: 0.65 }), tracker);
  const slateOfficeMat = trackMat(new THREE.MeshStandardMaterial({ map: slateOfficeTex, roughness: 0.48 }), tracker);
  const brickMat = trackMat(new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.82 }), tracker);
  const castleStoneMat = trackMat(new THREE.MeshStandardMaterial({ map: castleStoneTex, roughness: 0.88 }), tracker);

  // --- Base Ground & Shimmering Ocean ---
  // Land mass stops at Z = 114 (harbor seawall edge)
  const landGeo = trackGeo(new THREE.PlaneGeometry(560, 340), tracker);
  const landMesh = new THREE.Mesh(landGeo, grassMat);
  landMesh.rotation.x = -Math.PI / 2;
  landMesh.position.set(0, -0.08, -56); // spans Z = -226 .. +114
  landMesh.receiveShadow = true;
  root.add(landMesh);

  // Urban concrete base deck across town
  const urbanPadGeo = trackGeo(new THREE.PlaneGeometry(264, 232), tracker);
  const urbanPad = new THREE.Mesh(urbanPadGeo, concreteMat);
  urbanPad.rotation.x = -Math.PI / 2;
  urbanPad.position.set(0, -0.02, -2); // spans Z = -118 .. +114
  urbanPad.receiveShadow = true;
  root.add(urbanPad);

  // Seawall embankment at Z = 114.5
  const seawallGeo = trackGeo(new THREE.BoxGeometry(310, 2.4, 2.2), tracker);
  const seawall = new THREE.Mesh(seawallGeo, curbMat);
  seawall.position.set(0, -1.0, 114.5);
  seawall.receiveShadow = true;
  root.add(seawall);

  // Ocean extending far south
  const oceanGeo = trackGeo(new THREE.PlaneGeometry(720, 380), tracker);
  const oceanMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x166ba0,
      roughness: 0.18,
      metalness: 0.12,
      clearcoat: 0.8,
      clearcoatRoughness: 0.15,
    }),
    tracker,
  );
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(0, -0.85, 300); // spans Z = 110 .. 490
  ocean.receiveShadow = true;
  root.add(ocean);

  // Shimmering foam strip along seawall
  const foamGeo = trackGeo(new THREE.PlaneGeometry(310, 2.2), tracker);
  const foamMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xe6f7ff, transparent: true, opacity: 0.55 }),
    tracker,
  );
  const foamStrip = new THREE.Mesh(foamGeo, foamMat);
  foamStrip.rotation.x = -Math.PI / 2;
  foamStrip.position.set(0, -0.78, 116.5);
  root.add(foamStrip);

  // --- Road Network ---
  const addRoadSegment = (
    x: number,
    z: number,
    length: number,
    width: number,
    horizontal: boolean,
  ) => {
    const tex = createRoadAsphaltTexture(tracker, Math.max(1, Math.round(length / 12)));
    const mat = trackMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88 }), tracker);
    const geo = trackGeo(new THREE.PlaneGeometry(width, length), tracker);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    if (horizontal) {
      mesh.rotation.z = Math.PI / 2;
    }
    mesh.position.set(x, 0.01, z);
    mesh.receiveShadow = true;
    root.add(mesh);
  };

  // Outer North & South Boulevards (each split cleanly between intersections: [-74,-10] and [10,74], length 64m)
  for (const zPos of [-OUTER_ROAD_POS, OUTER_ROAD_POS]) {
    addRoadSegment(-42, zPos, 64, ROAD_HALF_WIDTH * 2, true);
    addRoadSegment(42, zPos, 64, ROAD_HALF_WIDTH * 2, true);
  }
  // Outer West & East Boulevards (split between intersections: [-74,-10] and [10,74], length 64m)
  for (const xPos of [-OUTER_ROAD_POS, OUTER_ROAD_POS]) {
    addRoadSegment(xPos, -42, 64, ROAD_HALF_WIDTH * 2, false);
    addRoadSegment(xPos, 42, 64, ROAD_HALF_WIDTH * 2, false);
  }
  // Central Cross Avenues connecting outer ring to roundabout (28m..74m => length 46m, centered at +/-51)
  addRoadSegment(0, -51, 46, ROAD_HALF_WIDTH * 2, false);
  addRoadSegment(0, 51, 46, ROAD_HALF_WIDTH * 2, false);
  addRoadSegment(-51, 0, 46, ROAD_HALF_WIDTH * 2, true);
  addRoadSegment(51, 0, 46, ROAD_HALF_WIDTH * 2, true);

  // Intersection asphalt boxes (8 outer junctions)
  const junctionGeo = trackGeo(new THREE.PlaneGeometry(ROAD_HALF_WIDTH * 2, ROAD_HALF_WIDTH * 2), tracker);
  const junctions: Array<[number, number]> = [
    [-OUTER_ROAD_POS, -OUTER_ROAD_POS],
    [0, -OUTER_ROAD_POS],
    [OUTER_ROAD_POS, -OUTER_ROAD_POS],
    [OUTER_ROAD_POS, 0],
    [OUTER_ROAD_POS, OUTER_ROAD_POS],
    [0, OUTER_ROAD_POS],
    [-OUTER_ROAD_POS, OUTER_ROAD_POS],
    [-OUTER_ROAD_POS, 0],
  ];
  for (const [jx, jz] of junctions) {
    const jMesh = new THREE.Mesh(junctionGeo, plainAsphaltMat);
    jMesh.rotation.x = -Math.PI / 2;
    jMesh.position.set(jx, 0.012, jz);
    jMesh.receiveShadow = true;
    root.add(jMesh);
  }

  // Central Roundabout Asphalt Ring (r = 11m .. 25m)
  const ringGeo = trackGeo(new THREE.RingGeometry(ROUNDABOUT_INNER_R, ROUNDABOUT_OUTER_R, 48), tracker);
  const ringMesh = new THREE.Mesh(ringGeo, plainAsphaltMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.set(0, 0.014, 0);
  ringMesh.receiveShadow = true;
  root.add(ringMesh);

  // Dashed lane ring inside roundabout (r = 20.5m)
  const laneMarkGeo = trackGeo(new THREE.RingGeometry(20.32, 20.68, 48), tracker);
  const laneMarkMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xf4f6f8, transparent: true, opacity: 0.72 }),
    tracker,
  );
  const laneMark = new THREE.Mesh(laneMarkGeo, laneMarkMat);
  laneMark.rotation.x = -Math.PI / 2;
  laneMark.position.set(0, 0.02, 0);
  root.add(laneMark);

  // Crosswalk Zebra Stripes
  const crosswalkTex = createCrosswalkTexture(tracker);
  const crosswalkMat = trackMat(
    new THREE.MeshBasicMaterial({ map: crosswalkTex, transparent: true, depthWrite: false }),
    tracker,
  );
  const crosswalkGeo = trackGeo(new THREE.PlaneGeometry(17.6, 3.4), tracker);
  const addCrosswalk = (x: number, z: number, rotateY: number) => {
    const cw = new THREE.Mesh(crosswalkGeo, crosswalkMat);
    cw.rotation.x = -Math.PI / 2;
    cw.rotation.z = rotateY;
    cw.position.set(x, 0.024, z);
    root.add(cw);
  };
  // Crosswalks around central T/4-way outer junctions & roundabout approaches
  const cwOffset = ROAD_HALF_WIDTH + 2.2;
  for (const [jx, jz] of [
    [0, -OUTER_ROAD_POS],
    [0, OUTER_ROAD_POS],
    [-OUTER_ROAD_POS, 0],
    [OUTER_ROAD_POS, 0],
  ] as Array<[number, number]>) {
    if (jz === -OUTER_ROAD_POS) {
      addCrosswalk(jx - cwOffset, jz, Math.PI / 2);
      addCrosswalk(jx + cwOffset, jz, Math.PI / 2);
      addCrosswalk(jx, jz + cwOffset, 0);
    } else if (jz === OUTER_ROAD_POS) {
      addCrosswalk(jx - cwOffset, jz, Math.PI / 2);
      addCrosswalk(jx + cwOffset, jz, Math.PI / 2);
      addCrosswalk(jx, jz - cwOffset, 0);
    } else if (jx === -OUTER_ROAD_POS) {
      addCrosswalk(jx, jz - cwOffset, 0);
      addCrosswalk(jx, jz + cwOffset, 0);
      addCrosswalk(jx + cwOffset, jz, Math.PI / 2);
    } else {
      addCrosswalk(jx, jz - cwOffset, 0);
      addCrosswalk(jx, jz + cwOffset, 0);
      addCrosswalk(jx - cwOffset, jz, Math.PI / 2);
    }
  }
  // Roundabout entry crosswalks
  addCrosswalk(0, -ROUNDABOUT_OUTER_R - 2.5, 0);
  addCrosswalk(0, ROUNDABOUT_OUTER_R + 2.5, 0);
  addCrosswalk(-ROUNDABOUT_OUTER_R - 2.5, 0, Math.PI / 2);
  addCrosswalk(ROUNDABOUT_OUTER_R + 2.5, 0, Math.PI / 2);

  // Raised Sidewalk Curbs along the 4 inner quadrants
  const curbH = 0.16;
  const addCurbStrip = (x: number, z: number, w: number, d: number) => {
    const geo = trackGeo(new THREE.BoxGeometry(w, curbH, d), tracker);
    const mesh = new THREE.Mesh(geo, curbMat);
    mesh.position.set(x, curbH / 2, z);
    mesh.receiveShadow = true;
    root.add(mesh);
  };
  // Outer promenade & perimeter curbs
  addCurbStrip(0, -OUTER_ROAD_POS - SIDEWALK_OUTER + 1.75, 196, 3.5);
  addCurbStrip(0, OUTER_ROAD_POS + SIDEWALK_OUTER - 1.75, 196, 3.5);
  addCurbStrip(-OUTER_ROAD_POS - SIDEWALK_OUTER + 1.75, 0, 3.5, 196);
  addCurbStrip(OUTER_ROAD_POS + SIDEWALK_OUTER - 1.75, 0, 3.5, 196);

  // --- Central Roundabout Clock Tower Park (r <= 10.6m) ---
  const islandGroup = new THREE.Group();
  const islandBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(ROUNDABOUT_INNER_R - 0.3, ROUNDABOUT_INNER_R, 0.32, 32), tracker),
    curbMat,
  );
  islandBase.position.y = 0.16;
  islandBase.receiveShadow = true;
  islandGroup.add(islandBase);

  const islandLawn = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(ROUNDABOUT_INNER_R - 1.0, ROUNDABOUT_INNER_R - 0.8, 0.38, 32), tracker),
    grassMat,
  );
  islandLawn.position.y = 0.19;
  islandLawn.receiveShadow = true;
  islandGroup.add(islandLawn);

  // Clock tower plinth + brick shaft + green pyramidal roof + clock faces
  const towerPlinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 2.2, 4.4), tracker), warmStoneMat);
  towerPlinth.position.y = 1.3;
  towerPlinth.castShadow = true;
  towerPlinth.receiveShadow = true;
  islandGroup.add(towerPlinth);

  const towerShaft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 9.6, 3.2), tracker), brickMat);
  towerShaft.position.y = 7.2;
  towerShaft.castShadow = true;
  islandGroup.add(towerShaft);

  const towerCap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.7, 3.6, 4), tracker), copperRoofMat);
  towerCap.position.y = 13.8;
  towerCap.rotation.y = Math.PI / 4;
  towerCap.castShadow = true;
  islandGroup.add(towerCap);

  const clockFaceMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfefce8 }), tracker);
  const clockFaceGeo = trackGeo(new THREE.CylinderGeometry(0.95, 0.95, 0.12, 20), tracker);
  for (let i = 0; i < 4; i++) {
    const face = new THREE.Mesh(clockFaceGeo, clockFaceMat);
    const ang = (i * Math.PI) / 2;
    face.position.set(Math.sin(ang) * 1.62, 10.2, Math.cos(ang) * 1.62);
    face.rotation.x = Math.PI / 2;
    face.rotation.z = -ang;
    islandGroup.add(face);
  }
  root.add(islandGroup);

  // --- Shared Tree & Street Lamp Helpers ---
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.28, 2.4, 7), tracker);
  const canopyLowGeo = trackGeo(new THREE.DodecahedronGeometry(1.75, 1), tracker);
  const canopyHighGeo = trackGeo(new THREE.DodecahedronGeometry(1.25, 1), tracker);

  const addTree = (x: number, z: number, sakura = false, scale = 1) => {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 1.2 * scale;
    trunk.scale.setScalar(scale);
    trunk.castShadow = true;
    g.add(trunk);

    const c1 = new THREE.Mesh(canopyLowGeo, sakura ? sakuraMat : leafGreenMat);
    c1.position.y = 3.1 * scale;
    c1.scale.set(scale, scale * 0.85, scale);
    c1.castShadow = true;
    g.add(c1);

    const c2 = new THREE.Mesh(canopyHighGeo, sakura ? sakuraMat : leafLightMat);
    c2.position.set(0.35 * scale, 4.15 * scale, -0.2 * scale);
    c2.scale.setScalar(scale);
    c2.castShadow = true;
    g.add(c2);

    g.position.set(x, 0, z);
    root.add(g);
  };

  // Roundabout sakura trees (r = 6.2m, strictly inside island)
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    addTree(Math.cos(a) * 6.2, Math.sin(a) * 6.2, true, 0.95);
  }

  // Street Lamp helper
  const lampPoleGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.12, 6.4, 8), tracker);
  const lampArmGeo = trackGeo(new THREE.BoxGeometry(1.5, 0.1, 0.1), tracker);
  const lampHeadGeo = trackGeo(new THREE.BoxGeometry(0.55, 0.14, 0.28), tracker);
  const lampGlowMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfff8dc, emissive: 0xffe6a3, emissiveIntensity: 0.45 }),
    tracker,
  );

  const addStreetLamp = (x: number, z: number, facingRad: number) => {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(lampPoleGeo, metalDarkMat);
    pole.position.y = 3.2;
    pole.castShadow = true;
    g.add(pole);

    const arm = new THREE.Mesh(lampArmGeo, metalDarkMat);
    arm.position.set(0.7, 6.25, 0);
    g.add(arm);

    const head = new THREE.Mesh(lampHeadGeo, lampGlowMat);
    head.position.set(1.3, 6.16, 0);
    g.add(head);

    g.position.set(x, 0, z);
    g.rotation.y = facingRad;
    root.add(g);
  };

  // Place street lamps & trees cleanly along outer sidewalks (never inside bus stops!)
  for (const offset of [-66, -16, 16, 66]) {
    addStreetLamp(offset, -95.4, -Math.PI / 2);
    addStreetLamp(offset, 95.4, Math.PI / 2);
    addStreetLamp(-95.4, offset, 0);
    addStreetLamp(95.4, offset, Math.PI);
  }
  for (const offset of [-58, -24, 24, 58]) {
    addTree(offset, -71.6, false, 0.92);
    addTree(offset, 71.6, false, 0.92);
    addTree(-71.6, offset, false, 0.92);
    addTree(71.6, offset, false, 0.92);
  }
  // Trees along central avenues
  for (const pos of [-60, -42, 42, 60]) {
    addTree(-12.4, pos, pos < 0, 0.88);
    addTree(12.4, pos, pos > 0, 0.88);
    addTree(pos, -12.4, pos > 0, 0.88);
    addTree(pos, 12.4, pos < 0, 0.88);
  }

  // --- Japanese Guardrails along Harbor Promenade & Corner Sidewalks ---
  const railPostGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 0.85, 6), tracker);
  const railBarGeo = trackGeo(new THREE.BoxGeometry(10, 0.14, 0.08), tracker);
  const addGuardrail = (x: number, z: number, length: number, rotateY: number) => {
    const g = new THREE.Group();
    const segs = Math.max(1, Math.round(length / 10));
    const segLen = length / segs;
    for (let i = 0; i < segs; i++) {
      const cx = -length / 2 + segLen * (i + 0.5);
      const barTop = new THREE.Mesh(railBarGeo, whitePaintMat);
      barTop.scale.x = segLen / 10;
      barTop.position.set(cx, 0.68, 0);
      g.add(barTop);

      const barLow = new THREE.Mesh(railBarGeo, whitePaintMat);
      barLow.scale.x = segLen / 10;
      barLow.position.set(cx, 0.38, 0);
      g.add(barLow);
    }
    const postCount = segs * 2 + 1;
    for (let p = 0; p < postCount; p++) {
      const px = -length / 2 + (p / (postCount - 1)) * length;
      const post = new THREE.Mesh(railPostGeo, metalSilverMat);
      post.position.set(px, 0.42, 0);
      g.add(post);
    }
    g.position.set(x, 0.16, z);
    g.rotation.y = rotateY;
    root.add(g);
  };
  // Waterfront promenade guardrails
  addGuardrail(0, 113.2, 36, 0);
  addGuardrail(-92, 113.2, 50, 0);
  addGuardrail(92, 113.2, 50, 0);

  // --- Animated Traffic Lights at Major Intersections ---
  const trafficLights: TrafficLightGroup[] = [];
  const tlPoleGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 6.2, 8), tracker);
  const tlArmGeo = trackGeo(new THREE.BoxGeometry(4.2, 0.14, 0.14), tracker);
  const tlHousingGeo = trackGeo(new THREE.BoxGeometry(1.5, 0.52, 0.32), tracker);
  const tlLensGeo = trackGeo(new THREE.SphereGeometry(0.15, 10, 10), tracker);

  const addTrafficLight = (x: number, z: number, rotY: number, phaseOffset: number) => {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(tlPoleGeo, metalSilverMat);
    pole.position.y = 3.1;
    pole.castShadow = true;
    g.add(pole);

    const arm = new THREE.Mesh(tlArmGeo, metalSilverMat);
    arm.position.set(2.0, 5.8, 0);
    g.add(arm);

    const housing = new THREE.Mesh(tlHousingGeo, metalDarkMat);
    housing.position.set(2.8, 5.8, 0.12);
    g.add(housing);

    const greenMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x0b3a24, emissive: 0x10b981, emissiveIntensity: 0.1 }),
      tracker,
    );
    const yellowMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3b2c06, emissive: 0xf59e0b, emissiveIntensity: 0.1 }),
      tracker,
    );
    const redMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x450a0a, emissive: 0xef4444, emissiveIntensity: 0.1 }),
      tracker,
    );

    const greenLens = new THREE.Mesh(tlLensGeo, greenMat);
    greenLens.position.set(2.35, 5.8, 0.25);
    g.add(greenLens);

    const yellowLens = new THREE.Mesh(tlLensGeo, yellowMat);
    yellowLens.position.set(2.8, 5.8, 0.25);
    g.add(yellowLens);

    const redLens = new THREE.Mesh(tlLensGeo, redMat);
    redLens.position.set(3.25, 5.8, 0.25);
    g.add(redLens);

    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    root.add(g);

    trafficLights.push({ phaseOffset, redMat, yellowMat, greenMat });
  };

  addTrafficLight(-11.8, -72.2, Math.PI, 0);
  addTrafficLight(11.8, -95.8, 0, Math.PI);
  addTrafficLight(11.8, 72.2, 0, 0);
  addTrafficLight(-11.8, 95.8, Math.PI, Math.PI);
  addTrafficLight(72.2, 11.8, -Math.PI / 2, Math.PI / 2);
  addTrafficLight(-72.2, -11.8, Math.PI / 2, Math.PI / 2);

  // --- 6 Detailed Thematic Landmarks ---

  // 1. 国会議事堂 (National Diet Building) at (-28, -101)
  {
    const g = new THREE.Group();
    // Stepped stone terrace
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(31, 2.0, 16), tracker), warmStoneMat);
    base.position.y = 1.0;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    // Symmetrical East/West Wings
    const wings = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(29.5, 7.6, 13), tracker), warmStoneMat);
    wings.position.y = 5.8;
    wings.castShadow = true;
    wings.receiveShadow = true;
    g.add(wings);

    // Recessed dark window bands on wings
    const winBand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(29.8, 2.0, 11.4), tracker), glassFacadeMat);
    winBand.position.y = 6.2;
    g.add(winBand);

    // Front colonnade pillars
    const pillarGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.36, 6.2, 8), tracker);
    for (let i = -5; i <= 5; i++) {
      if (Math.abs(i) === 1) continue;
      const p = new THREE.Mesh(pillarGeo, whitePaintMat);
      p.position.set(i * 2.4, 5.1, 6.7);
      p.castShadow = true;
      g.add(p);
    }

    // Central Tower + Iconic Stepped Pyramid Dome
    const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.2, 13.5, 8.2), tracker), warmStoneMat);
    tower.position.y = 9.2;
    tower.castShadow = true;
    g.add(tower);

    for (let tier = 0; tier < 4; tier++) {
      const s = 7.6 - tier * 1.65;
      const step = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(s, 1.3, s), tracker), whitePaintMat);
      step.position.y = 16.5 + tier * 1.25;
      step.castShadow = true;
      g.add(step);
    }

    // Front stairs & flag pole
    const stairs = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.8, 1.2, 3.0), tracker), curbMat);
    stairs.position.set(0, 0.6, 8.2);
    g.add(stairs);

    g.position.set(-32, 0, -111);
    root.add(g);
  }

  // 2. 歴史博物館 (History Museum — Imperial Crown style) at (42, -111)
  {
    const g = new THREE.Group();
    const mainBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(25, 8.5, 14), tracker), warmStoneMat);
    mainBody.position.y = 4.25;
    mainBody.castShadow = true;
    mainBody.receiveShadow = true;
    g.add(mainBody);

    // Sweeping dark-green copper roof
    const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(18.5, 5.2, 4), tracker), copperRoofMat);
    roof.position.y = 11.1;
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.05, 1, 0.62);
    roof.castShadow = true;
    g.add(roof);

    // Center entrance portico
    const portico = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.6, 6.2, 3.6), tracker), whitePaintMat);
    portico.position.set(0, 3.1, 7.6);
    portico.castShadow = true;
    g.add(portico);

    const porticoRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.6, 0.8, 4.4), tracker), copperRoofMat);
    porticoRoof.position.set(0, 6.5, 7.6);
    g.add(porticoRoof);

    const doorGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 4.2, 0.3), tracker), glassFacadeMat);
    doorGlass.position.set(0, 2.2, 9.4);
    g.add(doorGlass);

    g.position.set(42, 0, -111);
    root.add(g);
  }

  // 3. 天守閣公園 (Japanese Castle Keep on Ishigaki Stone Wall) at (111, -38)
  {
    const g = new THREE.Group();
    // Sloped stone wall base (石垣)
    const ishigaki = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(8.2, 10.6, 5.6, 4), tracker),
      castleStoneMat,
    );
    ishigaki.position.y = 2.8;
    ishigaki.rotation.y = Math.PI / 4;
    ishigaki.castShadow = true;
    ishigaki.receiveShadow = true;
    g.add(ishigaki);

    // 3-tier white plaster castle keep + dark tiled eaves
    const tiers = [
      { y: 7.4, w: 9.2, h: 3.6, roofW: 11.4, roofH: 1.4 },
      { y: 11.6, w: 7.0, h: 3.2, roofW: 9.0, roofH: 1.3 },
      { y: 15.2, w: 4.8, h: 2.8, roofW: 6.8, roofH: 1.7 },
    ];
    for (const t of tiers) {
      const wall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(t.w, t.h, t.w), tracker), whitePaintMat);
      wall.position.y = t.y;
      wall.castShadow = true;
      g.add(wall);

      const eave = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(t.roofW * 0.72, t.roofH, 4), tracker), darkRoofMat);
      eave.position.y = t.y + t.h / 2 + t.roofH / 2 - 0.15;
      eave.rotation.y = Math.PI / 4;
      eave.castShadow = true;
      g.add(eave);
    }

    // Golden Shachihoko finials on top ridge
    const goldMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf5c542, metalness: 0.75, roughness: 0.25 }),
      tracker,
    );
    const finialGeo = trackGeo(new THREE.ConeGeometry(0.32, 1.1, 6), tracker);
    for (const dz of [-1.2, 1.2]) {
      const fin = new THREE.Mesh(finialGeo, goldMat);
      fin.position.set(0, 18.6, dz);
      g.add(fin);
    }

    // Cherry blossoms flanking the castle park
    addTree(101.5, -24, true, 1.15);
    addTree(101.5, -52, true, 1.15);

    g.position.set(111, 0, -38);
    root.add(g);
  }

  // 4. 赤レンガ倉庫 (Red-Brick Meiji Warehouse) at (42, 107)
  {
    const g = new THREE.Group();
    const warehouse = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(25.5, 8.2, 11.5), tracker), brickMat);
    warehouse.position.y = 4.1;
    warehouse.castShadow = true;
    warehouse.receiveShadow = true;
    g.add(warehouse);

    // Pitched slate roof
    const pitchedRoof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(16, 3.8, 4), tracker), darkRoofMat);
    pitchedRoof.position.y = 10.1;
    pitchedRoof.rotation.y = Math.PI / 4;
    pitchedRoof.scale.set(1.22, 1, 0.56);
    pitchedRoof.castShadow = true;
    g.add(pitchedRoof);

    // White stone horizontal belt course
    const belt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(25.9, 0.45, 11.9), tracker), warmStoneMat);
    belt.position.y = 4.5;
    g.add(belt);

    g.position.set(42, 0, 107);
    root.add(g);
  }

  // 5. 国際ターミナル (International Harbor Terminal + Moored Cruise Ship & Lighthouse) at (-42, 107)
  const cruiseShipGroup = new THREE.Group();
  {
    const g = new THREE.Group();
    const hall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(27, 7.2, 11.2), tracker), glassFacadeMat);
    hall.position.y = 3.6;
    hall.castShadow = true;
    g.add(hall);

    // Sweeping wave-inspired white roof canopy
    const roofWave = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(29.5, 1.1, 13.4), tracker), whitePaintMat);
    roofWave.position.y = 7.7;
    roofWave.rotation.z = 0.04;
    roofWave.castShadow = true;
    g.add(roofWave);

    // Harbor control mast
    const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.42, 11, 10), tracker), metalSilverMat);
    mast.position.set(10.5, 9.2, 0);
    g.add(mast);

    g.position.set(-42, 0, 107);
    root.add(g);

    // Moored Cruise / Ferry Ship out in the harbor (Z = 136)
    const hullMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x163252, roughness: 0.42 }), tracker);
    const hull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(46, 4.4, 11.5), tracker), hullMat);
    hull.position.y = 1.8;
    hull.castShadow = true;
    cruiseShipGroup.add(hull);

    const bow = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(6.8, 10, 4), tracker), hullMat);
    bow.position.set(27, 1.8, 0);
    bow.rotation.z = -Math.PI / 2;
    bow.rotation.x = Math.PI / 4;
    cruiseShipGroup.add(bow);

    const deck1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(36, 4.2, 10.2), tracker), whitePaintMat);
    deck1.position.set(-1, 5.8, 0);
    deck1.castShadow = true;
    cruiseShipGroup.add(deck1);

    const deck2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(24, 3.0, 8.6), tracker), whitePaintMat);
    deck2.position.set(-2, 9.2, 0);
    cruiseShipGroup.add(deck2);

    const funnelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 }), tracker);
    const funnel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.3, 1.7, 4.6, 12), tracker), funnelMat);
    funnel.position.set(-8, 12.2, 0);
    cruiseShipGroup.add(funnel);

    cruiseShipGroup.position.set(-36, -0.7, 136);
    root.add(cruiseShipGroup);

    // Classic Red-and-White Harbor Lighthouse at eastern breakwater (106, 126)
    const lh = new THREE.Group();
    const lhBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.2, 2.8, 6, 12), tracker), whitePaintMat);
    lhBase.position.y = 3;
    lh.add(lhBase);
    const lhMid = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.7, 2.2, 5, 12), tracker), funnelMat);
    lhMid.position.y = 8.5;
    lh.add(lhMid);
    const lhTop = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.3, 1.7, 4.5, 12), tracker), whitePaintMat);
    lhTop.position.y = 13.2;
    lh.add(lhTop);
    const lantern = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.1, 1.1, 1.8, 12), tracker), lampGlowMat);
    lantern.position.y = 16.3;
    lh.add(lantern);
    lh.position.set(106, -0.8, 126);
    root.add(lh);
  }

  // 6. 市役所・広場 (Civic Hall & Plaza) at (-111, 38)
  {
    const g = new THREE.Group();
    const baseBlock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(17.5, 11, 22), tracker), officeMat);
    baseBlock.position.y = 5.5;
    baseBlock.castShadow = true;
    baseBlock.receiveShadow = true;
    g.add(baseBlock);

    // Glass civic atrium protruding toward East avenue
    const atrium = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 8.2, 11), tracker), glassFacadeMat);
    atrium.position.set(8.6, 4.1, 0);
    atrium.castShadow = true;
    g.add(atrium);

    // Roofline accent frame
    const crown = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(18.2, 1.2, 22.8), tracker), whitePaintMat);
    crown.position.y = 11.4;
    g.add(crown);

    g.position.set(-111, 0, 38);
    root.add(g);
  }

  // --- Supporting Japanese Mid-Rise City Buildings (matching remaining colliders) ---
  const landmarkIds = new Set([
    'central-island',
    'landmark-diet',
    'landmark-history',
    'landmark-castle',
    'landmark-modern',
    'landmark-port',
    'landmark-civic',
  ]);
  const buildingMaterials = [officeMat, warmAptMat, slateOfficeMat];
  let bIdx = 0;

  for (const col of MAP_COLLIDERS) {
    if (col.kind !== 'building' || landmarkIds.has(col.id)) continue;

    const w = col.halfWidth * 2 - 1.2;
    const d = col.halfDepth * 2 - 1.2;
    const h = 9 + ((bIdx * 5) % 14);
    const mat = buildingMaterials[bIdx % buildingMaterials.length];

    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d), tracker), mat);
    mesh.position.set(col.x, h / 2, col.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);

    // Roof parapet + rooftop HVAC penthouse for realistic Japanese skyline
    const roofDeck = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w * 0.94, 0.7, d * 0.94), tracker),
      curbMat,
    );
    roofDeck.position.set(col.x, h + 0.35, col.z);
    root.add(roofDeck);

    const penthouse = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(Math.min(5.2, w * 0.38), 2.1, Math.min(4.6, d * 0.38)), tracker),
      metalSilverMat,
    );
    penthouse.position.set(col.x + w * 0.14, h + 1.4, col.z - d * 0.12);
    penthouse.castShadow = true;
    root.add(penthouse);

    bIdx++;
  }

  // --- 6 Bus Stops (Road Bay Markings, Shelters, Signs & Active Highlight) ---
  const busBayTex = createBusBayRoadTexture(tracker);
  const busBayMat = trackMat(
    new THREE.MeshBasicMaterial({ map: busBayTex, transparent: true, depthWrite: false }),
    tracker,
  );
  const stopVisuals: StopVisual[] = [];

  for (const stop of BUS_STOPS) {
    const stopGroup = new THREE.Group();
    stopGroup.position.set(stop.x, 0, stop.z);
    stopGroup.rotation.y = stop.heading;

    // Painted asphalt bus bay marking (local Z = length 14m, local X = width 4.5m)
    const bayGeo = trackGeo(new THREE.PlaneGeometry(stop.length, stop.width), tracker);
    const bayMesh = new THREE.Mesh(bayGeo, busBayMat);
    bayMesh.rotation.x = -Math.PI / 2;
    bayMesh.rotation.z = Math.PI / 2; // align "BUS STOP" text along local +Z
    bayMesh.position.y = 0.028;
    stopGroup.add(bayMesh);

    // Subtle glowing ground frame around the bus bay (pulses when active/nearest)
    const frameMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      tracker,
    );
    const borderThickness = 0.24;
    const makeBorderBar = (bw: number, bd: number, bx: number, bz: number) => {
      const m = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(bw, bd), tracker), frameMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(bx, 0.036, bz);
      stopGroup.add(m);
    };
    makeBorderBar(stop.width + 0.3, borderThickness, 0, stop.length / 2);
    makeBorderBar(stop.width + 0.3, borderThickness, 0, -stop.length / 2);
    makeBorderBar(borderThickness, stop.length, stop.width / 2, 0);
    makeBorderBar(borderThickness, stop.length, -stop.width / 2, 0);

    // Realistic Japanese Bus Shelter placed on the LEFT sidewalk (+X in stop local space!)
    // Stop center is 3.5m from curb (94.0 - 90.5 = 3.5); sidewalk spans +3.5 .. +7.0 in local +X
    const shelterX = 5.3;
    const shelter = new THREE.Group();
    shelter.position.set(shelterX, 0.16, -0.5);

    // Shelter steel roof canopy
    const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 0.14, 5.4), tracker), metalDarkMat);
    canopy.position.y = 2.65;
    canopy.castShadow = true;
    shelter.add(canopy);

    // Rear glass windbreak (on +X side away from road)
    const backGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 2.35, 5.0), tracker), shelterGlassMat);
    backGlass.position.set(0.82, 1.32, 0);
    shelter.add(backGlass);

    // Support columns
    for (const pz of [-2.4, 0, 2.4]) {
      const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 8), tracker), metalDarkMat);
      col.position.set(0.82, 1.3, pz);
      shelter.add(col);
    }

    // Wooden passenger bench
    const benchSeat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.5, 0.08, 3.2), tracker), woodBenchMat);
    benchSeat.position.set(0.45, 0.52, 0);
    shelter.add(benchSeat);
    for (const bz of [-1.2, 1.2]) {
      const leg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.5, 0.08), tracker), metalDarkMat);
      leg.position.set(0.45, 0.25, bz);
      shelter.add(leg);
    }
    stopGroup.add(shelter);

    // Iconic Japanese Round Blue Bus Stop Sign Pole at front of bay (local +X = 4.1, +Z = 5.6)
    const signPole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.05, 0.06, 2.75, 8), tracker), metalSilverMat);
    signPole.position.set(4.1, 1.5, 5.6);
    signPole.castShadow = true;
    stopGroup.add(signPole);

    const signBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 0.28, 12), tracker), curbMat);
    signBase.position.set(4.1, 0.28, 5.6);
    stopGroup.add(signBase);

    const signTex = createBusStopSignTexture(stop, tracker);
    const signMat = trackMat(
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4, transparent: true }),
      tracker,
    );
    const signDisc = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 0.07, 20), tracker), signMat);
    signDisc.rotation.x = Math.PI / 2;
    signDisc.position.set(4.1, 2.65, 5.6);
    stopGroup.add(signDisc);

    // Subtle floating beacon diamond above bus stop pole for active stop clarity
    const beaconGroup = new THREE.Group();
    beaconGroup.position.set(4.1, 4.4, 5.6);
    const beaconMat = trackMat(
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 }),
      tracker,
    );
    const beaconOct = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.48, 0), tracker), beaconMat);
    beaconGroup.add(beaconOct);
    stopGroup.add(beaconGroup);

    stopVisuals.push({ stopId: stop.id, frameMat, beaconGroup, beaconMat });
    root.add(stopGroup);
  }

  // --- Per-Frame Animation Update ---
  const update = (elapsed: number, activeStopId: string | null) => {
    // 1. Traffic light realistic cycle (14s full period: 6s green, 2s yellow, 6s red)
    const cyclePeriod = 14;
    for (const tl of trafficLights) {
      const t = ((elapsed + (tl.phaseOffset / (Math.PI * 2)) * cyclePeriod) % cyclePeriod + cyclePeriod) % cyclePeriod;
      const isGreen = t < 6;
      const isYellow = t >= 6 && t < 8;
      const isRed = t >= 8;
      tl.greenMat.emissiveIntensity = isGreen ? 2.2 : 0.06;
      tl.yellowMat.emissiveIntensity = isYellow ? 2.2 : 0.06;
      tl.redMat.emissiveIntensity = isRed ? 2.2 : 0.06;
    }

    // 2. Active / nearest bus stop bay pulse
    for (const sv of stopVisuals) {
      const isActive = sv.stopId === activeStopId;
      if (isActive) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5.0);
        sv.frameMat.color.setHex(0x22c55e);
        sv.frameMat.opacity = 0.55 + pulse * 0.35;
        sv.beaconMat.color.setHex(0x4ade80);
        sv.beaconMat.opacity = 0.88;
        sv.beaconGroup.position.y = 4.55 + Math.sin(elapsed * 4.0) * 0.28;
        sv.beaconGroup.rotation.y = elapsed * 2.2;
        sv.beaconGroup.scale.setScalar(1.22);
      } else {
        sv.frameMat.color.setHex(0x38bdf8);
        sv.frameMat.opacity = 0.24;
        sv.beaconMat.color.setHex(0x38bdf8);
        sv.beaconMat.opacity = 0.35;
        sv.beaconGroup.position.y = 4.35;
        sv.beaconGroup.rotation.y = elapsed * 0.8;
        sv.beaconGroup.scale.setScalar(0.85);
      }
    }

    // 3. Gentle harbor wave shimmer & cruise ship bobbing
    foamStrip.position.z = 116.4 + Math.sin(elapsed * 1.4) * 0.32;
    foamMat.opacity = 0.42 + 0.16 * Math.sin(elapsed * 1.8);
    cruiseShipGroup.position.y = -0.7 + Math.sin(elapsed * 0.85) * 0.14;
    cruiseShipGroup.rotation.z = Math.sin(elapsed * 0.6) * 0.008;
  };

  const dispose = () => {
    scene.remove(root);
    for (const geo of tracker.geometries) {
      geo.dispose();
    }
    for (const mat of tracker.materials) {
      mat.dispose();
    }
    for (const tex of tracker.textures) {
      tex.dispose();
    }
    tracker.geometries.length = 0;
    tracker.materials.length = 0;
    tracker.textures.length = 0;
  };

  return { update, dispose };
}
