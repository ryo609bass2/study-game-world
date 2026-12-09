import * as THREE from 'three';
import type { BusPhysicsState, BusSpec } from '../types/game.ts';

/**
 * STUDY BUS Procedural 3D Bus Models
 * ---------------------------------------------------------------------------
 * Coordinate System (matches src/types/game.ts):
 * - Origin (0, 0, 0) at ground level under vehicle geometric center.
 * - +Z = Front (windshield), -Z = Rear, +Y = Up
 * - +X = Left (Japan passenger door side), -X = Right (Japan driver seat side)
 * - Front wheel steer: wheelSteerRad > 0 turns wheels left, < 0 turns right.
 * - Wheel spin: wheelSpinRad > 0 rolls forward (+Z).
 */

export interface BusRig {
  group: THREE.Group;
  update(state: BusPhysicsState, elapsed: number, dt: number): void;
  dispose(): void;
}

interface ResourceBag {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
}

interface DoorLeafAnim {
  mesh: THREE.Object3D;
  closedX: number;
  closedZ: number;
  slideDeltaZ: number;
  popOutX: number;
}

function trackGeo<T extends THREE.BufferGeometry>(geo: T, bag: ResourceBag): T {
  bag.geometries.push(geo);
  return geo;
}

function trackMat<T extends THREE.Material>(mat: T, bag: ResourceBag): T {
  bag.materials.push(mat);
  return mat;
}

function createDestinationTexture(text: string, bag: ResourceBag, compact = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = compact ? 256 : 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#090c10';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle LED matrix grid backdrop
    ctx.fillStyle = '#181c22';
    for (let y = 6; y < canvas.height; y += 8) {
      for (let x = 6; x < canvas.width; x += 8) {
        ctx.fillRect(x, y, 3, 3);
      }
    }

    // Amber Japanese bus LED lettering
    ctx.fillStyle = '#ff9f1c';
    ctx.shadowColor = '#ff7b00';
    ctx.shadowBlur = 10;
    const fontSize = compact ? 30 : 42;
    ctx.font = `bold ${fontSize}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = text.trim() || '回送';
    ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 2, canvas.width - 28);
    ctx.shadowBlur = 0;

    // Subtle LED border frame
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  bag.textures.push(tex);
  return tex;
}

function createLicensePlateTexture(tier: number, bag: ResourceBag): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Japanese commercial green bus plate
    ctx.fillStyle = '#0d5e37';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, 244, 116);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('みなと 200', 128, 42);

    ctx.font = 'bold 52px sans-serif';
    ctx.fillText(`あ ${20 + tier * 7}-${10 + tier * 11}`, 128, 98);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  bag.textures.push(tex);
  return tex;
}

function createDashboardGaugeTexture(bag: ResourceBag): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 256, 96);

    const drawDial = (cx: number, cy: number, r: number, accent: string) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#111827';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#475569';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, r - 6, Math.PI * 0.8, Math.PI * 2.2);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.stroke();

      // Needle
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + r * 0.52, cy - r * 0.42);
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 3;
      ctx.stroke();
    };

    drawDial(64, 48, 34, '#38bdf8');
    drawDial(192, 48, 34, '#22c55e');

    // Center multi-info LCD
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(106, 20, 44, 56);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(112, 28, 32, 10);
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(112, 44, 24, 8);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(112, 58, 28, 8);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  bag.textures.push(tex);
  return tex;
}

function buildWheelAssembly(
  radius: number,
  tireWidth: number,
  isLeftSide: boolean,
  bag: ResourceBag,
  rubberMat: THREE.Material,
  rimMat: THREE.Material,
  hubDarkMat: THREE.Material,
): { steerPivot: THREE.Group; spinGroup: THREE.Group } {
  const steerPivot = new THREE.Group();
  const spinGroup = new THREE.Group();
  steerPivot.add(spinGroup);

  // Main rubber tire (cylinder axis along X)
  const tireGeo = trackGeo(new THREE.CylinderGeometry(radius, radius, tireWidth, 24), bag);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, rubberMat);
  tire.castShadow = true;
  spinGroup.add(tire);

  // Outer alloy wheel rim
  const rimRadius = radius * 0.58;
  const rimGeo = trackGeo(new THREE.CylinderGeometry(rimRadius, rimRadius, tireWidth + 0.015, 20), bag);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  spinGroup.add(rim);

  // Center axle hub & lug nut ring on outward face so wheel spin is unmistakable
  const sideSign = isLeftSide ? 1 : -1;
  const hubGeo = trackGeo(new THREE.CylinderGeometry(radius * 0.2, radius * 0.23, 0.06, 12), bag);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, hubDarkMat);
  hub.position.x = sideSign * (tireWidth * 0.5 + 0.01);
  spinGroup.add(hub);

  const lugGeo = trackGeo(new THREE.BoxGeometry(0.03, radius * 0.14, radius * 0.08), bag);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const lug = new THREE.Mesh(lugGeo, hubDarkMat);
    lug.position.set(
      sideSign * (tireWidth * 0.5 + 0.015),
      Math.cos(a) * radius * 0.4,
      Math.sin(a) * radius * 0.4,
    );
    lug.rotation.x = -a;
    spinGroup.add(lug);
  }

  return { steerPivot, spinGroup };
}

export function createBusRig(spec: BusSpec): BusRig {
  const bag: ResourceBag = {
    geometries: [],
    materials: [],
    textures: [],
  };

  const group = new THREE.Group();
  group.name = `bus-${spec.id}`;

  // Sprung body group sits inside root so subtle suspension roll/pitch doesn't move wheels off ground
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const L = spec.length;
  const W = spec.width;
  const H = spec.height;
  const halfL = L / 2;
  const halfW = W / 2;
  const wheelR = spec.wheelRadius;
  const tireWidth = Math.min(0.36, Math.max(0.24, W * 0.13));

  const isDoubleDecker = spec.style === 'double-decker';
  const isHighDecker = spec.style === 'highway' || spec.style === 'tour';
  const isTour = spec.style === 'tour';
  const isRoute = spec.style === 'route';
  const isCommunity = spec.style === 'community';

  // Axle Z coordinates aligned with spec dimensions
  const frontAxleZ = Math.min(halfL - wheelR - 0.12, halfL - spec.frontOverhang);
  const rearAxleCenterZ = Math.max(-halfL + wheelR + 0.12, frontAxleZ - spec.wheelbase);
  const hasTwinRearAxle = isDoubleDecker || (isTour && L >= 11.2);
  const rearAxleZs = hasTwinRearAxle
    ? [rearAxleCenterZ + 0.62, rearAxleCenterZ - 0.62]
    : [rearAxleCenterZ];

  // --- Physically-Based Coachwork Materials ---
  const primaryMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(spec.primaryColor),
      roughness: 0.24,
      metalness: 0.14,
      clearcoat: 0.8,
      clearcoatRoughness: 0.12,
    }),
    bag,
  );
  const secondaryMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(spec.secondaryColor),
      roughness: 0.26,
      metalness: 0.16,
      clearcoat: 0.72,
      clearcoatRoughness: 0.15,
    }),
    bag,
  );
  const accentMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(spec.accentColor),
      roughness: 0.22,
      metalness: isTour ? 0.65 : 0.28,
      clearcoat: 0.85,
    }),
    bag,
  );
  const roofMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(spec.roofColor),
      roughness: 0.34,
      metalness: 0.08,
      clearcoat: 0.45,
    }),
    bag,
  );
  const interiorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(spec.interiorColor),
      roughness: 0.82,
    }),
    bag,
  );
  const seatMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: isTour ? 0x8b1e3f : isHighwayOrDouble(spec.style) ? 0x1d4ed8 : 0x2563eb,
      roughness: 0.78,
    }),
    bag,
  );
  const trimDarkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1a2028, roughness: 0.52, metalness: 0.32 }),
    bag,
  );
  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xdbe3ec, roughness: 0.2, metalness: 0.85 }),
    bag,
  );
  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.88, metalness: 0.05 }),
    bag,
  );
  const rimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.78 }),
    bag,
  );
  // Tinted glossy side/rear glazing
  const sideGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x152b3f,
      transparent: true,
      opacity: 0.42,
      roughness: 0.08,
      metalness: 0.2,
      clearcoat: 0.9,
      depthWrite: false,
    }),
    bag,
  );
  // Crystal-clear lightly tinted windshield so cockpit view is super sharp
  const windshieldMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.16,
      roughness: 0.06,
      metalness: 0.18,
      clearcoat: 0.9,
      depthWrite: false,
    }),
    bag,
  );

  // Functional light materials (mutated in update())
  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xfff4cc,
      emissiveIntensity: 0.6,
      roughness: 0.15,
    }),
    bag,
  );
  const headlightBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfff8d6,
      transparent: true,
      opacity: 0.13,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    bag,
  );
  const brakeLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: 0xef4444,
      emissiveIntensity: 0.25,
      roughness: 0.22,
    }),
    bag,
  );
  const reverseLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      emissive: 0xffffff,
      emissiveIntensity: 0.05,
      roughness: 0.2,
    }),
    bag,
  );
  const leftTurnMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x78350f,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.08,
      roughness: 0.25,
    }),
    bag,
  );
  const rightTurnMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x78350f,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.08,
      roughness: 0.25,
    }),
    bag,
  );

  // --- Chassis & Undercarriage ---
  const skirtY = isHighDecker ? 0.38 : 0.28;
  const chassisH = 0.22;
  const chassisMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(W - 0.16, chassisH, L - 0.34), bag),
    trimDarkMat,
  );
  chassisMesh.position.set(0, skirtY + chassisH / 2, 0);
  chassisMesh.castShadow = true;
  bodyGroup.add(chassisMesh);

  // --- Vertical Layout Calculations (respecting cockpitEyeHeight!) ---
  const lowerBeltY = isDoubleDecker
    ? Math.min(spec.cockpitEyeHeight - 0.42, 1.18)
    : isHighDecker
      ? Math.min(spec.cockpitEyeHeight - 0.44, skirtY + (H - skirtY) * 0.43)
      : Math.min(spec.cockpitEyeHeight - 0.45, skirtY + (H - skirtY) * 0.36);

  const roofBandThickness = isCommunity ? 0.24 : 0.28;
  const roofBottomY = H - roofBandThickness;

  // Lower deck interior floor
  const floorY = isHighDecker ? lowerBeltY - 0.56 : skirtY + 0.18;
  const floorMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(W - 0.22, 0.08, L - 0.48), bag),
    interiorMat,
  );
  floorMesh.position.set(0, floorY, 0);
  bodyGroup.add(floorMesh);

  // Determine Left-Side (+X) Door Cutouts so doors never clip wheels
  const frontOverhangSpace = halfL - 0.26 - (frontAxleZ + wheelR + 0.14);
  const frontDoorWidth = frontOverhangSpace >= 0.92 ? Math.min(1.18, frontOverhangSpace - 0.08) : 0;
  const frontDoorZ = frontDoorWidth > 0 ? frontAxleZ + wheelR + 0.18 + frontDoorWidth / 2 : 0;

  const hasMidDoor = isRoute || isDoubleDecker || frontDoorWidth === 0;
  const midDoorWidth = isCommunity ? 1.12 : 1.24;
  const midDoorZ = (frontAxleZ + rearAxleCenterZ) * 0.5 + (isCommunity ? 0.28 : -0.05);

  const doorCutouts: Array<{ zMin: number; zMax: number; zCenter: number; width: number }> = [];
  if (frontDoorWidth > 0) {
    doorCutouts.push({
      zMin: frontDoorZ - frontDoorWidth / 2,
      zMax: frontDoorZ + frontDoorWidth / 2,
      zCenter: frontDoorZ,
      width: frontDoorWidth,
    });
  }
  if (hasMidDoor) {
    doorCutouts.push({
      zMin: midDoorZ - midDoorWidth / 2,
      zMax: midDoorZ + midDoorWidth / 2,
      zCenter: midDoorZ,
      width: midDoorWidth,
    });
  }
  doorCutouts.sort((a, b) => a.zMin - b.zMin);

  // Helper to add segmented horizontal wall spans along Z skipping cutouts (doors / wheel arches)
  const addWallSpans = (
    xPos: number,
    thickness: number,
    yBottom: number,
    yTop: number,
    zStart: number,
    zEnd: number,
    gaps: Array<{ zMin: number; zMax: number }>,
    mat: THREE.Material,
  ) => {
    const sorted = [...gaps].sort((a, b) => a.zMin - b.zMin);
    let cursor = zStart;
    const h = yTop - yBottom;
    if (h <= 0.01) return;

    for (const gap of sorted) {
      const segEnd = Math.min(zEnd, gap.zMin);
      if (segEnd - cursor > 0.06) {
        const len = segEnd - cursor;
        const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(thickness, h, len), bag), mat);
        m.position.set(xPos, yBottom + h / 2, cursor + len / 2);
        m.castShadow = true;
        m.receiveShadow = true;
        bodyGroup.add(m);
      }
      cursor = Math.max(cursor, gap.zMax);
    }
    if (zEnd - cursor > 0.06) {
      const len = zEnd - cursor;
      const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(thickness, h, len), bag), mat);
      m.position.set(xPos, yBottom + h / 2, cursor + len / 2);
      m.castShadow = true;
      m.receiveShadow = true;
      bodyGroup.add(m);
    }
  };

  const wallThickness = 0.09;
  const sideWallX = halfW - wallThickness / 2;
  const bodyZMin = -halfL + 0.12;
  const bodyZMax = halfL - 0.12;

  // Wheel arch cutouts along lower skirt (on both sides)
  const wheelArchGaps = [frontAxleZ, ...rearAxleZs].map((az) => ({
    zMin: az - wheelR * 1.12,
    zMax: az + wheelR * 1.12,
  }));
  const wheelArchTopY = Math.min(lowerBeltY, wheelR * 2 + 0.08);

  // Right side (-X, driver side): lower skirt split by wheel arches, plus upper lower-panel to beltline
  addWallSpans(-sideWallX, wallThickness, skirtY, wheelArchTopY, bodyZMin, bodyZMax, wheelArchGaps, primaryMat);
  if (lowerBeltY > wheelArchTopY + 0.02) {
    addWallSpans(-sideWallX, wallThickness, wheelArchTopY, lowerBeltY, bodyZMin, bodyZMax, [], primaryMat);
  }

  // Left side (+X, passenger door side): split by wheel arches AND door cutouts
  addWallSpans(
    sideWallX,
    wallThickness,
    skirtY,
    wheelArchTopY,
    bodyZMin,
    bodyZMax,
    [...wheelArchGaps, ...doorCutouts],
    primaryMat,
  );
  if (lowerBeltY > wheelArchTopY + 0.02) {
    addWallSpans(sideWallX, wallThickness, wheelArchTopY, lowerBeltY, bodyZMin, bodyZMax, doorCutouts, primaryMat);
  }

  // Dark wheel arch liners inside each wheel well
  const archLinerGeo = trackGeo(
    new THREE.CylinderGeometry(wheelR * 1.1, wheelR * 1.1, tireWidth + 0.16, 16, 1, false, 0, Math.PI),
    bag,
  );
  archLinerGeo.rotateZ(Math.PI / 2);
  for (const az of [frontAxleZ, ...rearAxleZs]) {
    for (const sx of [-1, 1]) {
      const arch = new THREE.Mesh(archLinerGeo, trimDarkMat);
      arch.position.set(sx * (halfW - tireWidth * 0.5 - 0.06), wheelR, az);
      bodyGroup.add(arch);
    }
  }

  // --- Livery Stripes & Luggage Bay Seams ---
  const stripeH = isDoubleDecker ? 0.24 : 0.2;
  const stripeY = lowerBeltY - stripeH * 0.72;
  addWallSpans(
    -halfW - 0.004,
    0.014,
    stripeY,
    stripeY + stripeH,
    bodyZMin + 0.15,
    bodyZMax - 0.15,
    [],
    secondaryMat,
  );
  addWallSpans(
    halfW + 0.004,
    0.014,
    stripeY,
    stripeY + stripeH,
    bodyZMin + 0.15,
    bodyZMax - 0.15,
    doorCutouts,
    secondaryMat,
  );

  // Crisp accent pinstripe
  const pinY = lowerBeltY - 0.06;
  addWallSpans(-halfW - 0.008, 0.014, pinY, pinY + 0.065, bodyZMin + 0.1, bodyZMax - 0.1, [], accentMat);
  addWallSpans(halfW + 0.008, 0.014, pinY, pinY + 0.065, bodyZMin + 0.1, bodyZMax - 0.1, doorCutouts, accentMat);

  // High-decker luggage bay seam panels & chrome latches between front and rear axles
  if (isHighDecker) {
    const bayStart = rearAxleZs[0] + wheelR + 0.35;
    const bayEnd = frontAxleZ - wheelR - 0.35;
    const bayCount = 3;
    const baySpan = (bayEnd - bayStart) / bayCount;
    for (let i = 0; i < bayCount; i++) {
      const bz = bayStart + baySpan * (i + 0.5);
      for (const sx of [-1, 1]) {
        const seam = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.016, 0.78, 0.024), bag),
          trimDarkMat,
        );
        seam.position.set(sx * (halfW + 0.006), skirtY + 0.45, bayStart + baySpan * i);
        bodyGroup.add(seam);

        const handle = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.025, 0.06, 0.18), bag),
          chromeMat,
        );
        handle.position.set(sx * (halfW + 0.012), skirtY + 0.22, bz);
        bodyGroup.add(handle);
      }
    }
  }

  // --- Glazing, Window Pillars, Double-Decker Mid-Band & Roof ---
  if (isDoubleDecker) {
    const midDeckFloorY = Math.max(spec.cockpitEyeHeight + 0.42, 2.08);
    const midBandTopY = midDeckFloorY + 0.48;
    const upperWinTopY = roofBottomY - 0.06;

    // Upper deck floor slab (visible through upper panoramic windows)
    const upperFloor = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(W - 0.2, 0.12, L - 0.42), bag),
      interiorMat,
    );
    upperFloor.position.set(0, midDeckFloorY, -0.05);
    bodyGroup.add(upperFloor);

    // Mid-deck exterior structural band (wraps sides, front, rear)
    addWallSpans(-sideWallX, wallThickness, midDeckFloorY, midBandTopY, bodyZMin, bodyZMax, [], secondaryMat);
    addWallSpans(sideWallX, wallThickness, midDeckFloorY, midBandTopY, bodyZMin, bodyZMax, [], secondaryMat);
    const midFrontBand = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(W - 0.02, midBandTopY - midDeckFloorY, 0.14), bag),
      secondaryMat,
    );
    midFrontBand.position.set(0, (midDeckFloorY + midBandTopY) / 2, bodyZMax);
    bodyGroup.add(midFrontBand);

    // Gold/accent wrap line on mid band
    const midStripe = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(W + 0.02, 0.09, L - 0.24), bag),
      accentMat,
    );
    midStripe.position.set(0, midDeckFloorY + 0.24, 0);
    bodyGroup.add(midStripe);

    // Lower deck side windows + pillars
    const lowerWinH = midDeckFloorY - lowerBeltY;
    addWallSpans(-halfW + 0.04, 0.03, lowerBeltY, midDeckFloorY, bodyZMin + 0.35, bodyZMax - 0.12, [], sideGlassMat);
    addWallSpans(
      halfW - 0.04,
      0.03,
      lowerBeltY,
      midDeckFloorY,
      bodyZMin + 0.35,
      bodyZMax - 0.12,
      doorCutouts,
      sideGlassMat,
    );

    // Upper deck continuous panoramic side windows
    const upperWinH = upperWinTopY - midBandTopY;
    addWallSpans(-halfW + 0.04, 0.03, midBandTopY, upperWinTopY, bodyZMin + 0.22, bodyZMax - 0.08, [], sideGlassMat);
    addWallSpans(halfW - 0.04, 0.03, midBandTopY, upperWinTopY, bodyZMin + 0.22, bodyZMax - 0.08, [], sideGlassMat);

    // Upper deck front panoramic glass + safety handrail
    const upperFrontGlass = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(W - 0.16, upperWinH - 0.06, 0.04), bag),
      sideGlassMat,
    );
    upperFrontGlass.position.set(0, midBandTopY + upperWinH / 2, bodyZMax + 0.03);
    bodyGroup.add(upperFrontGlass);

    const railBar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.025, W - 0.4, 8), bag), chromeMat);
    railBar.rotation.z = Math.PI / 2;
    railBar.position.set(0, midBandTopY + 0.42, bodyZMax - 0.28);
    bodyGroup.add(railBar);

    // Window pillars (lower & upper)
    const pillarCount = 6;
    for (let i = 0; i <= pillarCount; i++) {
      const pz = bodyZMin + 0.24 + (i / pillarCount) * (L - 0.6);
      for (const sx of [-1, 1]) {
        const upPillar = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.08, upperWinH, 0.12), bag),
          trimDarkMat,
        );
        upPillar.position.set(sx * (halfW - 0.05), midBandTopY + upperWinH / 2, pz);
        bodyGroup.add(upPillar);

        const insideDoor = sx > 0 && doorCutouts.some((d) => pz > d.zMin - 0.05 && pz < d.zMax + 0.05);
        if (!insideDoor) {
          const lowPillar = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(0.08, lowerWinH, 0.12), bag),
            trimDarkMat,
          );
          lowPillar.position.set(sx * (halfW - 0.05), lowerBeltY + lowerWinH / 2, pz);
          bodyGroup.add(lowPillar);
        }
      }
    }

    // Upper-deck rows of passenger seats visible through panoramic windows!
    const seatGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.72, 0.42), bag);
    const numRows = Math.max(5, Math.floor((L - 1.8) / 0.92));
    for (let r = 0; r < numRows; r++) {
      const sz = bodyZMax - 1.15 - r * 0.9;
      if (sz < bodyZMin + 0.7) break;
      for (const sx of [-halfW + 0.44, -halfW + 0.92, halfW - 0.92, halfW - 0.44]) {
        const seat = new THREE.Mesh(seatGeo, seatMat);
        seat.position.set(sx, midDeckFloorY + 0.46, sz);
        bodyGroup.add(seat);
      }
    }
  } else {
    // Single-deck side windows & pillars
    const winTopY = roofBottomY - 0.04;
    const winH = winTopY - lowerBeltY;

    addWallSpans(-halfW + 0.04, 0.03, lowerBeltY, winTopY, bodyZMin + 0.32, bodyZMax - 0.12, [], sideGlassMat);
    addWallSpans(
      halfW - 0.04,
      0.03,
      lowerBeltY,
      winTopY,
      bodyZMin + 0.32,
      bodyZMax - 0.12,
      doorCutouts,
      sideGlassMat,
    );

    const pillarCount = Math.max(4, Math.round(L / 1.75));
    for (let i = 0; i <= pillarCount; i++) {
      const pz = bodyZMin + 0.3 + (i / pillarCount) * (L - 0.65);
      for (const sx of [-1, 1]) {
        const insideDoor = sx > 0 && doorCutouts.some((d) => pz > d.zMin - 0.06 && pz < d.zMax + 0.06);
        if (insideDoor) continue;
        const pillar = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.08, winH, 0.11), bag),
          trimDarkMat,
        );
        pillar.position.set(sx * (halfW - 0.05), lowerBeltY + winH / 2, pz);
        bodyGroup.add(pillar);
      }
    }
  }

  // --- Lower-Deck Passenger Seats (behind driver cabin) ---
  {
    const seatGeo = trackGeo(new THREE.BoxGeometry(0.45, 0.74, 0.42), bag);
    const numRows = Math.max(3, Math.floor((L - 3.2) / 0.95));
    for (let r = 0; r < numRows; r++) {
      const sz = spec.cockpitEyeZ - 1.25 - r * 0.95;
      if (sz < bodyZMin + 0.85) break;
      // Right side 2 seats
      const seatR1 = new THREE.Mesh(seatGeo, seatMat);
      seatR1.position.set(-halfW + 0.42, floorY + 0.45, sz);
      bodyGroup.add(seatR1);
      if (W >= 2.3) {
        const seatR2 = new THREE.Mesh(seatGeo, seatMat);
        seatR2.position.set(-halfW + 0.88, floorY + 0.45, sz);
        bodyGroup.add(seatR2);
      }
      // Left side seat (skip directly inside door openings)
      const nearDoor = doorCutouts.some((d) => sz > d.zMin - 0.35 && sz < d.zMax + 0.35);
      if (!nearDoor) {
        const seatL1 = new THREE.Mesh(seatGeo, seatMat);
        seatL1.position.set(halfW - 0.42, floorY + 0.45, sz);
        bodyGroup.add(seatL1);
      }
    }
  }

  // --- Front Fascia, Windshield & LED Destination Board ---
  const frontWindshieldTopY = isDoubleDecker
    ? Math.max(spec.cockpitEyeHeight + 0.4, 2.04)
    : roofBottomY - (isRoute ? 0.24 : 0.08);
  const frontWindshieldH = Math.max(0.75, frontWindshieldTopY - lowerBeltY);

  // Lower front fascia panel (under windshield)
  const frontLowerH = lowerBeltY - skirtY;
  const frontLower = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(W - 0.04, frontLowerH, 0.16), bag),
    primaryMat,
  );
  frontLower.position.set(0, skirtY + frontLowerH / 2, bodyZMax);
  frontLower.castShadow = true;
  bodyGroup.add(frontLower);

  // Sculpted front bumper & dark air intake grille
  const frontBumper = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(W + 0.04, 0.28, 0.18), bag),
    isTour ? primaryMat : trimDarkMat,
  );
  frontBumper.position.set(0, skirtY + 0.12, halfL - 0.02);
  bodyGroup.add(frontBumper);

  const grille = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(W * 0.52, 0.24, 0.06), bag),
    trimDarkMat,
  );
  grille.position.set(0, skirtY + 0.42, halfL - 0.03);
  bodyGroup.add(grille);

  // Chrome emblem bar on nose
  const emblem = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(W * 0.38, 0.055, 0.05), bag),
    isTour ? accentMat : chromeMat,
  );
  emblem.position.set(0, lowerBeltY - 0.16, halfL - 0.02);
  bodyGroup.add(emblem);

  // Front A-pillars & clear windshield glass
  const frontGlass = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(W - 0.2, frontWindshieldH, 0.04), bag),
    windshieldMat,
  );
  frontGlass.position.set(0, lowerBeltY + frontWindshieldH / 2, bodyZMax + 0.02);
  bodyGroup.add(frontGlass);

  for (const sx of [-1, 1]) {
    const aPillar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.11, frontWindshieldH + 0.04, 0.14), bag),
      trimDarkMat,
    );
    aPillar.position.set(sx * (halfW - 0.06), lowerBeltY + frontWindshieldH / 2, bodyZMax);
    bodyGroup.add(aPillar);
  }

  // Windshield wipers resting cleanly on lower sill
  for (const wx of [-W * 0.22, W * 0.22]) {
    const wiper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.62, 0.028, 0.03), bag), trimDarkMat);
    wiper.position.set(wx, lowerBeltY + 0.08, bodyZMax + 0.06);
    wiper.rotation.z = 0.08;
    bodyGroup.add(wiper);
  }

  // Front LED Destination Sign (above windshield — never blocking driver eye height!)
  const destTex = createDestinationTexture(spec.destinationText, bag, false);
  const destMat = trackMat(
    new THREE.MeshBasicMaterial({ map: destTex }),
    bag,
  );
  const destW = Math.min(1.65, W * 0.68);
  const destY = isDoubleDecker ? roofBottomY + 0.04 : roofBottomY - 0.04;
  const destHousing = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(destW + 0.1, 0.32, 0.12), bag),
    trimDarkMat,
  );
  destHousing.position.set(0, destY, bodyZMax + 0.02);
  bodyGroup.add(destHousing);

  const destDisplay = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(destW, 0.24), bag), destMat);
  destDisplay.position.set(0, destY, bodyZMax + 0.085);
  bodyGroup.add(destDisplay);

  // Side LED destination display on left (+X) side near front door
  if (isRoute || isDoubleDecker) {
    const sideDestTex = createDestinationTexture(spec.destinationText, bag, true);
    const sideDestMat = trackMat(new THREE.MeshBasicMaterial({ map: sideDestTex }), bag);
    const sideDest = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.86, 0.22), bag), sideDestMat);
    sideDest.rotation.y = Math.PI / 2;
    sideDest.position.set(halfW + 0.015, lowerBeltY + 0.26, frontAxleZ - 0.55);
    bodyGroup.add(sideDest);
  }

  // --- Rear Wall, Engine Vents & Rear Window ---
  const rearWall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(W - 0.04, H - skirtY - roofBandThickness, 0.14), bag),
    primaryMat,
  );
  rearWall.position.set(0, skirtY + (H - skirtY - roofBandThickness) / 2, bodyZMin);
  rearWall.castShadow = true;
  bodyGroup.add(rearWall);

  const rearGlassH = isDoubleDecker ? 0.9 : 0.72;
  const rearGlass = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(W - 0.36, rearGlassH, 0.05), bag),
    sideGlassMat,
  );
  rearGlass.position.set(0, roofBottomY - rearGlassH / 2 - 0.12, bodyZMin - 0.06);
  bodyGroup.add(rearGlass);

  // Rear bumper & engine louvers
  const rearBumper = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(W + 0.04, 0.26, 0.16), bag),
    trimDarkMat,
  );
  rearBumper.position.set(0, skirtY + 0.12, -halfL + 0.02);
  bodyGroup.add(rearBumper);

  const engineGrille = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(W * 0.58, 0.42, 0.04), bag),
    trimDarkMat,
  );
  engineGrille.position.set(0, skirtY + 0.62, bodyZMin - 0.07);
  bodyGroup.add(engineGrille);

  // Japanese Green Commercial License Plates (front & rear)
  const plateTex = createLicensePlateTexture(spec.tier, bag);
  const plateMat = trackMat(new THREE.MeshBasicMaterial({ map: plateTex }), bag);
  const plateGeo = trackGeo(new THREE.PlaneGeometry(0.44, 0.22), bag);
  const frontPlate = new THREE.Mesh(plateGeo, plateMat);
  frontPlate.position.set(0, skirtY + 0.15, halfL + 0.08);
  bodyGroup.add(frontPlate);

  const rearPlate = new THREE.Mesh(plateGeo, plateMat);
  rearPlate.rotation.y = Math.PI;
  rearPlate.position.set(0, skirtY + 0.15, -halfL - 0.07);
  bodyGroup.add(rearPlate);

  // --- Roof Structure & Tier-Specific HVAC / Fairings ---
  const roofSlab = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(W - 0.04, roofBandThickness, L - 0.16), bag),
    roofMat,
  );
  roofSlab.position.set(0, roofBottomY + roofBandThickness / 2, 0);
  roofSlab.castShadow = true;
  roofSlab.receiveShadow = true;
  bodyGroup.add(roofSlab);

  // Aerodynamic rounded front brow cap
  const browCap = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(W - 0.08, roofBandThickness * 0.85, 0.22), bag),
    isCommunity ? primaryMat : roofMat,
  );
  browCap.position.set(0, roofBottomY + roofBandThickness * 0.45, halfL - 0.12);
  bodyGroup.add(browCap);

  // Roof HVAC Units
  const hvacMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42 }), bag);
  if (isTour) {
    // Dual streamlined sightseeing HVAC pods
    for (const hz of [L * 0.16, -L * 0.18]) {
      const pod = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(W * 0.68, 0.26, L * 0.24), bag), hvacMat);
      pod.position.set(0, H + 0.12, hz);
      pod.castShadow = true;
      bodyGroup.add(pod);
    }
  } else if (isDoubleDecker) {
    // Slim rear roof condenser
    const pod = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(W * 0.72, 0.2, L * 0.26), bag), hvacMat);
    pod.position.set(0, H + 0.09, -L * 0.2);
    bodyGroup.add(pod);
  } else {
    // Classic Japanese roof AC pod (city route / highway / community)
    const podLen = isCommunity ? L * 0.3 : L * 0.34;
    const pod = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(W * 0.66, 0.24, podLen), bag), hvacMat);
    pod.position.set(0, H + 0.11, isRoute ? 0.2 : -0.15);
    pod.castShadow = true;
    bodyGroup.add(pod);

    // Aerodynamic front roof fairing on highway coach
    if (spec.style === 'highway') {
      const fairing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(W * 0.72, 0.18, 1.3), bag), primaryMat);
      fairing.position.set(0, H + 0.07, halfL - 1.3);
      fairing.rotation.x = 0.12;
      bodyGroup.add(fairing);
    }
  }

  // --- Animated Left-Side (+X) Passenger Doors ---
  const doorAnims: DoorLeafAnim[] = [];
  const doorTopY = isDoubleDecker ? Math.max(spec.cockpitEyeHeight + 0.34, 2.02) : roofBottomY - 0.08;
  const doorH = doorTopY - skirtY - 0.04;

  for (const dc of doorCutouts) {
    // Double-leaf split sliding door for authentic Japanese bus feel
    const leafW = dc.width * 0.49;
    for (const dir of [-1, 1]) {
      const leafGroup = new THREE.Group();
      const lowerLeafH = Math.max(0.35, lowerBeltY - skirtY - 0.04);
      const upperLeafH = Math.max(0.5, doorH - lowerLeafH);

      const lowerLeaf = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.06, lowerLeafH, leafW), bag),
        secondaryMat,
      );
      lowerLeaf.position.y = skirtY + 0.03 + lowerLeafH / 2;
      leafGroup.add(lowerLeaf);

      const glassLeaf = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.04, upperLeafH - 0.08, leafW - 0.08), bag),
        sideGlassMat,
      );
      glassLeaf.position.y = skirtY + 0.03 + lowerLeafH + upperLeafH / 2;
      leafGroup.add(glassLeaf);

      // Door rubber edge & frame
      const frameTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 0.07, leafW), bag), trimDarkMat);
      frameTop.position.y = doorTopY - 0.04;
      leafGroup.add(frameTop);

      const closedX = halfW - 0.035;
      const closedZ = dc.zCenter + dir * (leafW * 0.5);
      leafGroup.position.set(closedX, 0, closedZ);
      bodyGroup.add(leafGroup);

      doorAnims.push({
        mesh: leafGroup,
        closedX,
        closedZ,
        slideDeltaZ: dir * (leafW * 0.88),
        popOutX: 0.075,
      });
    }
  }

  // --- Japanese Right-Hand-Drive (-X) Cockpit Interior & Animated Steering Wheel ---
  const eyeX = spec.cockpitEyeX;
  const eyeY = spec.cockpitEyeHeight;
  const eyeZ = spec.cockpitEyeZ;

  // Sculpted dashboard top & front console
  const dashTopY = eyeY - 0.52;
  const dashZ = Math.min(halfL - 0.42, eyeZ + 0.58);
  const dash = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(W - 0.34, 0.46, 0.52), bag),
    trimDarkMat,
  );
  dash.position.set(0, dashTopY - 0.23, dashZ);
  bodyGroup.add(dash);

  // Instrument binnacle hood & glowing gauge panel right in front of driver
  const binnacle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.62, 0.16, 0.28), bag), trimDarkMat);
  binnacle.position.set(eyeX, dashTopY + 0.06, dashZ - 0.04);
  bodyGroup.add(binnacle);

  const gaugeTex = createDashboardGaugeTexture(bag);
  const gaugeMat = trackMat(new THREE.MeshBasicMaterial({ map: gaugeTex }), bag);
  const gaugePanel = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.54, 0.16), bag), gaugeMat);
  gaugePanel.rotation.order = 'YXZ';
  gaugePanel.rotation.y = Math.PI;
  gaugePanel.rotation.x = -0.28;
  gaugePanel.position.set(eyeX, dashTopY + 0.05, dashZ - 0.19);
  bodyGroup.add(gaugePanel);

  // Japanese Fare Box (運賃箱) to the left of driver
  const fareBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.82, 0.34), bag), hvacMat);
  fareBox.position.set(eyeX + 0.62, floorY + 0.44, eyeZ + 0.24);
  bodyGroup.add(fareBox);

  // Authentic Floor-Mounted 3D Bus Shift Lever (to driver's left, visible in cockpit view)
  const shiftBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.06, 0.085, 0.09, 12), bag),
    trimDarkMat,
  );
  shiftBase.position.set(eyeX + 0.34, eyeY - 0.64, eyeZ + 0.34);
  bodyGroup.add(shiftBase);

  const shiftLeverPivot = new THREE.Group();
  shiftLeverPivot.position.set(eyeX + 0.34, eyeY - 0.61, eyeZ + 0.34);
  bodyGroup.add(shiftLeverPivot);

  const shiftRod = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.012, 0.016, 0.26, 8), bag),
    chromeMat,
  );
  shiftRod.position.y = 0.13;
  shiftLeverPivot.add(shiftRod);

  const shiftKnob = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.036, 14, 12), bag),
    trimDarkMat,
  );
  shiftKnob.scale.set(1, 1.18, 1);
  shiftKnob.position.y = 0.27;
  shiftLeverPivot.add(shiftKnob);

  const shiftKnobCap = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.008, 12), bag),
    accentMat,
  );
  shiftKnobCap.position.y = 0.31;
  shiftLeverPivot.add(shiftKnobCap);

  // Driver seat backrest (behind driver eye so it never blocks cockpit camera!)
  const driverSeat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.52, 0.85, 0.18), bag), trimDarkMat);
  driverSeat.position.set(eyeX, eyeY - 0.52, eyeZ - 0.42);
  bodyGroup.add(driverSeat);

  // Tilted Steering Column + Rotating 3D Bus Steering Wheel
  const steeringColumnGroup = new THREE.Group();
  steeringColumnGroup.position.set(eyeX, eyeY - 0.4, eyeZ + 0.42);
  steeringColumnGroup.rotation.x = 0.64; // authentic bus nearly-flat angled steering wheel
  bodyGroup.add(steeringColumnGroup);

  const columnShaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.036, 0.045, 0.46, 10), bag), trimDarkMat);
  columnShaft.rotation.x = Math.PI / 2;
  columnShaft.position.z = 0.22;
  steeringColumnGroup.add(columnShaft);

  const steeringWheelPivot = new THREE.Group();
  steeringColumnGroup.add(steeringWheelPivot);

  const swRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.22, 0.022, 10, 24), bag), trimDarkMat);
  steeringWheelPivot.add(swRim);

  const swHub = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12), bag), trimDarkMat);
  swHub.rotation.x = Math.PI / 2;
  steeringWheelPivot.add(swHub);

  // 3 spokes + top yellow center marker so steering rotation is unmistakably clear
  for (const ang of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
    const spoke = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.2, 0.022), bag), trimDarkMat);
    spoke.position.set(Math.sin(ang) * 0.11, -Math.cos(ang) * 0.11, 0);
    spoke.rotation.z = ang;
    steeringWheelPivot.add(spoke);
  }
  const topMarker = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.048, 0.048), bag), accentMat);
  topMarker.position.set(0, 0.22, 0);
  steeringWheelPivot.add(topMarker);

  // --- Iconic Japanese Bus External Side Mirrors ---
  for (const sx of [-1, 1]) {
    const isLeftMirror = sx > 0;
    const mirrorGroup = new THREE.Group();
    const mirrorZ = halfL + (isLeftMirror ? 0.34 : 0.14);
    const mirrorX = sx * (halfW + 0.24);
    const mirrorY = Math.min(frontWindshieldTopY - 0.18, eyeY + 0.04);

    // Support arm from A-pillar
    const arm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.04, 0.04), bag), trimDarkMat);
    arm.position.set(sx * (halfW + 0.11), mirrorY + 0.12, halfL - 0.04);
    mirrorGroup.add(arm);

    const forwardArm = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.04, 0.04, mirrorZ - (halfL - 0.06)), bag),
      trimDarkMat,
    );
    forwardArm.position.set(mirrorX, mirrorY + 0.12, (mirrorZ + halfL - 0.06) / 2);
    mirrorGroup.add(forwardArm);

    // Mirror housing
    const head = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.34, 0.07), bag), trimDarkMat);
    head.position.set(mirrorX, mirrorY - 0.04, mirrorZ);
    mirrorGroup.add(head);

    // Reflective mirror glass facing driver (-Z)
    const mirrorGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.13, 0.3), bag), chromeMat);
    mirrorGlass.rotation.y = Math.PI;
    mirrorGlass.position.set(mirrorX, mirrorY - 0.04, mirrorZ - 0.038);
    mirrorGroup.add(mirrorGlass);

    bodyGroup.add(mirrorGroup);
  }

  // --- Functional Lights (Headlights + Beam Cones, Brake, Reverse, Turn Signals) ---
  const hlY = skirtY + 0.42;
  const hlX = halfW - 0.34;
  const headlightBeamMeshes: THREE.Mesh[] = [];
  const beamGeo = trackGeo(new THREE.ConeGeometry(1.35, 7.5, 12, 1, true), bag);
  beamGeo.rotateX(-Math.PI / 2);

  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.17, 0.06), bag), headlightMat);
    hl.position.set(sx * hlX, hlY, halfL - 0.02);
    bodyGroup.add(hl);

    // Volumetric headlight glow cone
    const beam = new THREE.Mesh(beamGeo, headlightBeamMat);
    beam.position.set(sx * hlX, hlY - 0.18, halfL + 3.7);
    beam.rotation.x = 0.06;
    beam.visible = false;
    bodyGroup.add(beam);
    headlightBeamMeshes.push(beam);

    // Front amber turn signal
    const fTurn = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.14, 0.15, 0.06), bag),
      sx > 0 ? leftTurnMat : rightTurnMat,
    );
    fTurn.position.set(sx * (halfW - 0.11), hlY, halfL - 0.02);
    bodyGroup.add(fTurn);

    // Side amber marker blinker behind front wheel
    const sTurn = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.03, 0.08, 0.18), bag),
      sx > 0 ? leftTurnMat : rightTurnMat,
    );
    sTurn.position.set(sx * (halfW + 0.01), skirtY + 0.44, frontAxleZ - wheelR - 0.35);
    bodyGroup.add(sTurn);

    // Rear tail / brake light
    const rBrake = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.3, 0.18, 0.06), bag), brakeLightMat);
    rBrake.position.set(sx * (halfW - 0.34), skirtY + 0.56, -halfL + 0.04);
    bodyGroup.add(rBrake);

    // Rear white reverse light
    const rRev = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.12, 0.06), bag), reverseLightMat);
    rRev.position.set(sx * (halfW - 0.62), skirtY + 0.56, -halfL + 0.04);
    bodyGroup.add(rRev);

    // Rear amber turn signal
    const rTurn = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.15, 0.18, 0.06), bag),
      sx > 0 ? leftTurnMat : rightTurnMat,
    );
    rTurn.position.set(sx * (halfW - 0.11), skirtY + 0.56, -halfL + 0.04);
    bodyGroup.add(rTurn);
  }

  // High-mount center rear brake bar
  const highBrake = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.72, 0.08, 0.06), bag), brakeLightMat);
  highBrake.position.set(0, roofBottomY + 0.08, -halfL + 0.04);
  bodyGroup.add(highBrake);

  // --- Rotating & Steering Wheels ---
  const wheelOffsetX = halfW - tireWidth / 2 - 0.05;
  const frontSteerPivots: THREE.Group[] = [];
  const allWheelSpinGroups: THREE.Group[] = [];

  for (const sx of [-1, 1]) {
    const front = buildWheelAssembly(wheelR, tireWidth, sx > 0, bag, rubberMat, rimMat, trimDarkMat);
    front.steerPivot.position.set(sx * wheelOffsetX, wheelR, frontAxleZ);
    group.add(front.steerPivot);
    frontSteerPivots.push(front.steerPivot);
    allWheelSpinGroups.push(front.spinGroup);

    for (const raz of rearAxleZs) {
      const rear = buildWheelAssembly(wheelR, tireWidth * 1.15, sx > 0, bag, rubberMat, rimMat, trimDarkMat);
      rear.steerPivot.position.set(sx * (wheelOffsetX - 0.02), wheelR, raz);
      group.add(rear.steerPivot);
      allWheelSpinGroups.push(rear.spinGroup);
    }
  }

  // --- Animated State ---
  let doorOpenAnim = 0;
  let rollAnim = 0;
  let pitchAnim = 0;
  let shiftPitchAnim = 0;
  let shiftRollAnim = 0;

  const update = (state: BusPhysicsState, elapsed: number, dt: number) => {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);

    // 1. World transform
    group.position.set(state.x, 0, state.z);
    group.rotation.y = state.heading;

    // 2. Wheels steer & spin
    for (const pivot of frontSteerPivots) {
      pivot.rotation.y = state.wheelSteerRad;
    }
    for (const spin of allWheelSpinGroups) {
      spin.rotation.x = state.wheelSpinRad;
    }

    // 3. Cockpit steering wheel & shift lever animation
    steeringWheelPivot.rotation.z = state.steerNormalized * (Math.PI * 1.35);
    let targetShiftX = 0;
    let targetShiftZ = 0;
    switch (state.gear) {
      case 'P':
        targetShiftX = 0.34;
        targetShiftZ = -0.14;
        break;
      case 'R':
        targetShiftX = -0.28;
        targetShiftZ = 0.22;
        break;
      case 'N':
        targetShiftX = 0;
        targetShiftZ = 0;
        break;
      case 'D':
        targetShiftX = -0.22;
        targetShiftZ = 0;
        break;
      case '1':
        targetShiftX = 0.28;
        targetShiftZ = -0.22;
        break;
      case '2':
        targetShiftX = -0.28;
        targetShiftZ = -0.22;
        break;
      case '3':
        targetShiftX = 0.28;
        targetShiftZ = 0;
        break;
      case '4':
        targetShiftX = -0.28;
        targetShiftZ = 0;
        break;
      case '5':
        targetShiftX = 0.28;
        targetShiftZ = 0.22;
        break;
    }
    const shiftLerp = 1 - Math.exp(-14 * safeDt);
    shiftPitchAnim += (targetShiftX - shiftPitchAnim) * shiftLerp;
    shiftRollAnim += (targetShiftZ - shiftRollAnim) * shiftLerp;
    shiftLeverPivot.rotation.x = shiftPitchAnim;
    shiftLeverPivot.rotation.z = shiftRollAnim;

    // 4. Smooth left-side passenger door animation
    const targetDoor = state.doorsOpen ? 1 : 0;
    const doorLerp = 1 - Math.exp(-6.5 * safeDt);
    doorOpenAnim += (targetDoor - doorOpenAnim) * doorLerp;
    const popFactor = Math.min(1, doorOpenAnim * 3.0);
    const slideFactor = Math.max(0, (doorOpenAnim - 0.18) / 0.82);
    for (const d of doorAnims) {
      d.mesh.position.x = d.closedX + d.popOutX * popFactor;
      d.mesh.position.z = d.closedZ + d.slideDeltaZ * slideFactor;
    }

    // 5. Subtle bus air-suspension body roll & brake dive
    const targetRoll = THREE.MathUtils.clamp(-state.steerNormalized * state.speedMs * 0.0032, -0.028, 0.028);
    const targetPitch = state.brakeLightOn && Math.abs(state.speedMs) > 0.4 ? 0.012 * Math.sign(state.speedMs) : 0;
    const suspLerp = 1 - Math.exp(-7 * safeDt);
    rollAnim += (targetRoll - rollAnim) * suspLerp;
    pitchAnim += (targetPitch - pitchAnim) * suspLerp;
    bodyGroup.rotation.z = rollAnim;
    bodyGroup.rotation.x = pitchAnim;

    // 6. Functional lights
    headlightMat.emissiveIntensity = state.headlightsOn ? 2.4 : 0.35;
    for (const beam of headlightBeamMeshes) {
      beam.visible = state.headlightsOn;
    }

    brakeLightMat.emissiveIntensity = state.brakeLightOn ? 2.8 : state.headlightsOn ? 0.65 : 0.12;
    reverseLightMat.emissiveIntensity = state.reverseLightOn ? 2.5 : 0.04;

    const blinkOn = Math.floor(elapsed * 3.2) % 2 === 0;
    const leftActive = (state.turnSignal === 'left' || state.turnSignal === 'hazard') && blinkOn;
    const rightActive = (state.turnSignal === 'right' || state.turnSignal === 'hazard') && blinkOn;
    leftTurnMat.emissiveIntensity = leftActive ? 2.9 : 0.06;
    rightTurnMat.emissiveIntensity = rightActive ? 2.9 : 0.06;
  };

  const dispose = () => {
    for (const geo of bag.geometries) {
      geo.dispose();
    }
    for (const mat of bag.materials) {
      mat.dispose();
    }
    for (const tex of bag.textures) {
      tex.dispose();
    }
    bag.geometries.length = 0;
    bag.materials.length = 0;
    bag.textures.length = 0;
  };

  return { group, update, dispose };
}

function isHighwayOrDouble(style: BusSpec['style']): boolean {
  return style === 'highway' || style === 'double-decker';
}
