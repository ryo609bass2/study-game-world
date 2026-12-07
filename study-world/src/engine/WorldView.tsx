import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import * as THREE from 'three';
import type { AvatarConfig } from '../app/avatar.ts';
import type { Settings } from '../app/settings.ts';
import type { MapDef } from '../worlds/maps.ts';
import { buildingArea } from '../worlds/maps.ts';
import { avatarRadius, groundAt, movement, recoverPosition, stepAround } from '../worlds/geometry.ts';
import type { Point, Rect } from '../worlds/geometry.ts';
import { ModelKit } from './models.ts';
import { animateFeet } from './walking.ts';

export interface VisualBuilding {
  id: string; type: string; area: Rect; rotation: number;
  /** 屋外の建物（既定）か、室内の家具か。 */
  kind?: 'building' | 'furniture';
  /** 上を歩ける（ラグなど）。当たり判定に含めない。 */
  walkable?: boolean;
  /** ラグの上に置いた立体家具を少し持ち上げる。 */
  elevated?: boolean;
  /** フロアランプの点灯状態。 */
  lit?: boolean;
}
interface Props {
  world: MapDef; spawn: Point; avatar: AvatarConfig; settings: Settings;
  paused: boolean; building: boolean; buildings: VisualBuilding[];
  preview?: VisualBuilding & { valid: boolean };
  onPoint: (point: Point) => void;
  onPosition: (point: Point) => void;
  livePosition: { current: Point };
  onFall?: () => void;
  onUnavailable: () => void;
}

export default function WorldView(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const current = useRef(props);
  current.current = props;
  const stick = useRef({ x: 0, z: 0 });
  const [stickView, setStickView] = useState({ x: 0, z: 0 });
  const touchJump = useRef(false);
  const [run, setRun] = useState(false);
  const touchRun = useRef(false);
  const touchId = useRef<number | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const clearTouch = () => {
    stick.current = { x: 0, z: 0 };
    setStickView(stick.current);
    touchJump.current = false;
    touchId.current = null;
    touchRun.current = false;
    setRun(false);
  };

  useEffect(() => {
    if (props.paused || props.building) clearTouch();
  }, [props.paused, props.building]);

  useEffect(() => {
    const container = host.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
    } catch {
      setUnavailable(true);
      current.current.onUnavailable();
      return;
    }
    const canvas = renderer.domElement;
    canvas.tabIndex = -1;
    canvas.setAttribute('aria-label', '3Dの島');
    container.append(canvas);
    const scene = new THREE.Scene();
    const sky = new THREE.Color(0xa9d3dc);
    const fog = new THREE.Fog(0xa9d3dc, 40, 112);
    scene.background = sky;
    scene.fog = fog;
    const camera = new THREE.PerspectiveCamera(65, 1, .12, 180);
    const kit = new ModelKit();
    const terrain = new THREE.Group();
    const grid = new THREE.GridHelper(24, 24, 0x42795e, 0x709e6f);
    grid.position.y = .035;
    scene.add(grid);
    const indoorGrid = new THREE.GridHelper(8, 8, 0x7b5d3b, 0xb89668);
    indoorGrid.position.y = .036;
    indoorGrid.visible = false;
    scene.add(indoorGrid);
    const doorZoneOverlay = new THREE.Group();
    kit.box(doorZoneOverlay, 0xd89b52, 2, .02, 2, 0, .032, 3, .28);
    doorZoneOverlay.visible = false;
    scene.add(doorZoneOverlay);
    const objects = new THREE.Group();
    const buildings = new THREE.Group();
    const outdoorEnv = new THREE.Group();
    scene.add(terrain, objects, buildings, outdoorEnv);
    const light = new THREE.DirectionalLight(0xffeed0, 2.05);
    light.position.set(-16, 30, 19);
    const hemisphere = new THREE.HemisphereLight(0xe7f7ff, 0x9c8168, 1.75);
    scene.add(light, hemisphere);
    kit.box(outdoorEnv, 0x79becb, 320, .22, 320, 0, -2.95, 0);
    for (let i = 0; i < 22; i++) {
      const angle = i * 2.399;
      const distance = 58 + (i % 5) * 11;
      kit.box(outdoorEnv, 0xe0eef0, 6 + i % 6, .75, 3 + i % 4, Math.sin(angle) * distance, 14 + i % 7, Math.cos(angle) * distance);
    }
    const shadow = kit.box(scene, 0x3e5b55, .85, .027, .62, 0, .021, 0, .32);
    let world = current.current.world;
    let indoor = world.id.startsWith('house-');
    let indoorWalls: { north: THREE.Group; west: THREE.Group } | null = null;
    let avatarConfig = current.current.avatar;
    let avatar = kit.avatar(avatarConfig);
    scene.add(avatar.group);
    let position = { ...current.current.spawn };
    let feet = 0, velocity = 0, falling = 0, orientation = 0;
    let walked = 0;
    const initialYaw = () => indoor ? .32 : world.id.startsWith('obby-') ? 0 : .45;
    const cameraLimits = () => indoor ? { pitch: [.28, 1.15], distance: [4.2, 9.2] } as const : { pitch: [.12, 1.1], distance: [3, 10] } as const;
    let yaw = initialYaw(), pitch = indoor ? .62 : .46, distance = indoor ? 6.6 : 6;
    let snapCamera = true;
    let elapsed = 0, reportAt = 0;
    let lastBuildings: VisualBuilding[] | undefined, lastPreview: Props['preview'];
    let previousBuildMode = false; let previousPause = false;
    let quality: Settings['graphics'] | undefined;
    const keys = new Set<string>();
    const pointer = new Map<number, { x: number; y: number; drag: boolean }>();
    const ray = new THREE.Raycaster();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hit = new THREE.Vector3();
    const target = new THREE.Vector3();
    const eye = new THREE.Vector3();
    const viewRay = new THREE.Ray();
    const viewHit = new THREE.Vector3();
    const viewBox = new THREE.Box3();
    let stop = false;
    let frame = 0;
    let last = performance.now();
    let lastPaint = -Infinity;

    const renderWorld = () => {
      terrain.clear();
      objects.clear();
      indoor = world.id.startsWith('house-');
      indoorWalls = null;
      for (const p of world.platforms) kit.lot(terrain, p);
      if (indoor) indoorWalls = kit.room(terrain);
      else if (!world.id.startsWith('obby-')) kit.decorate(terrain, world);
      for (const marker of world.markers) objects.add(kit.marker(marker));
      outdoorEnv.visible = !indoor;
      sky.set(indoor ? 0x2b2522 : 0xa9d3dc);
      scene.fog = indoor ? null : fog;
      hemisphere.groundColor.set(indoor ? 0xb08a62 : 0x9c8168);
      hemisphere.intensity = indoor ? 1.95 : 1.75;
    };
    renderWorld();

    const resize = () => {
      const { width, height } = container.getBoundingClientRect();
      if (!width || !height) return;
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    resize();

    function clear() {
      keys.clear();
      pointer.clear();
      clearTouch();
    }
    const codes = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'Space']);
    function keydown(event: KeyboardEvent) {
      if (current.current.paused || current.current.building || !codes.has(event.code)) return;
      if (event.target instanceof HTMLElement &&
          event.target.closest('input,select,textarea,[contenteditable],dialog') ||
          event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
      event.preventDefault();
      keys.add(event.code);
    }
    function keyup(event: KeyboardEvent) { keys.delete(event.code); }
    function onDown(event: PointerEvent) {
      if (current.current.paused) return;
      pointer.set(event.pointerId, { x: event.clientX, y: event.clientY, drag: event.button === 2 || event.pointerType === 'touch' });
      canvas.setPointerCapture(event.pointerId);
      if (current.current.building && event.button === 0 && pointer.size === 1) {
        const rect = canvas.getBoundingClientRect();
        ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), camera);
        if (ray.ray.intersectPlane(plane, hit)) {
          let x = Math.floor(hit.x), z = Math.floor(hit.z);
          if (indoor) {
            // 部屋の外を選んだときは、家具が収まる範囲へ寄せて迷子を防ぐ。
            const area = current.current.preview?.area;
            x = THREE.MathUtils.clamp(x, -4, 4 - (area?.width ?? 1));
            z = THREE.MathUtils.clamp(z, -4, 4 - (area?.depth ?? 1));
          }
          current.current.onPoint({ x, z });
        }
      }
    }
    function onMove(event: PointerEvent) {
      const prior = pointer.get(event.pointerId);
      if (!prior || current.current.paused) return;
      const dx = event.clientX - prior.x, dy = event.clientY - prior.y;
      const another = [...pointer.entries()].find(([id]) => id !== event.pointerId)?.[1];
      if (another && event.pointerType === 'touch') {
        const diff = Math.hypot(prior.x - another.x, prior.y - another.y) - Math.hypot(event.clientX - another.x, event.clientY - another.y);
        distance = THREE.MathUtils.clamp(distance + diff * .024, cameraLimits().distance[0], cameraLimits().distance[1]);
      } else if (prior.drag && !current.current.building) {
        const sensitivity = { low: .003, medium: .005, high: .008 }[current.current.settings.cameraSensitivity];
        yaw -= dx * sensitivity;
        pitch = THREE.MathUtils.clamp(pitch + dy * sensitivity, cameraLimits().pitch[0], cameraLimits().pitch[1]);
      }
      prior.x = event.clientX;
      prior.y = event.clientY;
    }
    function onUp(event: PointerEvent) { pointer.delete(event.pointerId); }
    function onWheel(event: WheelEvent) {
      if (current.current.paused) return;
      event.preventDefault();
      distance = THREE.MathUtils.clamp(distance + Math.sign(event.deltaY) * .55, cameraLimits().distance[0], cameraLimits().distance[1]);
    }
    function onContext(event: Event) { event.preventDefault(); }
    function lostContext(event: Event) {
      event.preventDefault();
      stop = true;
      setUnavailable(true);
      current.current.onUnavailable();
    }
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', clear);
    document.addEventListener('visibilitychange', clear);
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('lostpointercapture', onUp);
    canvas.addEventListener('contextmenu', onContext);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('webglcontextlost', lostContext);

    function draw(now: number) {
      if (stop) return;
      frame = requestAnimationFrame(draw);
      const next = current.current;
      if (next.settings.graphics !== quality) {
        quality = next.settings.graphics;
        renderer.setPixelRatio(Math.min(devicePixelRatio, { low: 1.25, standard: 1.5, high: 2 }[quality]));
        resize();
      }
      const dt = Math.min((now - last) / 1000, .05);
      last = now;
      if (next.world !== world) {
        const reset = next.world.id !== world.id;
        world = next.world;
        renderWorld();
        if (reset) {
          position = { ...next.spawn };
          yaw = initialYaw();
          pitch = indoor ? .62 : .46;
          distance = indoor ? 6.6 : 6;
          orientation = 0;
          feet = velocity = falling = 0;
          reportAt = 0;
          walked = 0;
          snapCamera = true;
          clear();
        }
      }
      if (next.avatar !== avatarConfig) {
        avatarConfig = next.avatar;
        avatar.group.removeFromParent();
        avatar = kit.avatar(avatarConfig);
        scene.add(avatar.group);
      }
      if (next.buildings !== lastBuildings || next.preview !== lastPreview) {
        lastBuildings = next.buildings;
        lastPreview = next.preview;
        buildings.clear();
        const visual = (b: VisualBuilding, valid?: boolean) => b.kind === 'furniture'
          ? kit.furniturePrefab(b.type, b.area, b.rotation, valid, { elevated: b.elevated, lit: b.lit })
          : kit.prefab(b.type, b.area, b.rotation, valid);
        for (const b of next.buildings) buildings.add(visual(b));
        if (next.preview) buildings.add(visual(next.preview, next.preview.valid));
      }
      if (next.building !== previousBuildMode) {
        previousBuildMode = next.building;
        clear();
      }
      if (next.paused !== previousPause) { previousPause = next.paused; clear(); }
      const solids = next.buildings.filter(b => b.type !== 'stone_path' && !b.walkable);
      const fixed = [...world.obstacles, ...solids.map(b => b.area)];
      const recovered = recoverPosition(position, next.spawn, fixed, world.platforms);
      if (recovered !== position) {
        position = recovered;
        reportAt = 0;
        next.onPosition(position);
      }
      let distanceMoved = 0;
      let sprinting = false;
      let grounded = velocity === 0;
      if (!next.paused && !next.building && !document.hidden) {
        const down = (...codes: string[]) => Number(codes.some(code => keys.has(code)));
        const x = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft') + stick.current.x;
        const z = down('KeyS', 'ArrowDown') - down('KeyW', 'ArrowUp') + stick.current.z;
        sprinting = down('ShiftLeft', 'ShiftRight') > 0 || touchRun.current;
        const speed = (sprinting ? 6.5 : 4) * (next.settings.slowMove ? .64 : 1);
        if (x || z) {
          const prior = position;
          position = stepAround(position, movement(x, z, yaw, speed, dt), fixed, avatarRadius);
          const dx = position.x - prior.x, dz = position.z - prior.z;
          distanceMoved = Math.hypot(dx, dz);
          if (distanceMoved > 1e-5) orientation = Math.atan2(-dx, -dz);
          if (next.settings.autoCamera && pointer.size === 0 && z < -.4 && Math.abs(x) > .45)
            yaw += Math.sign(-x) * dt * .35;
        }
        const ground = groundAt(position, world.platforms, feet);
        const jump = keys.has('Space') || touchJump.current;
        keys.delete('Space');
        touchJump.current = false;
        if (jump && feet <= ground + .03) velocity = Math.sqrt(2 * 16 * (next.settings.actionDifficulty === 'assist' ? 1.7 : 1.5));
        velocity -= 16 * dt;
        feet += velocity * dt;
        if (feet <= ground) { feet = ground; velocity = 0; falling = 0; }
        grounded = feet === ground;
        if (ground === -Infinity && feet < -.45) falling += dt;
        if (falling > (next.settings.fallProtection ? .55 : .84) || feet < -9) {
          position = { ...next.spawn };
          feet = groundAt(position, world.platforms, 0);
          if (!Number.isFinite(feet)) feet = 0;
          velocity = falling = 0;
          clear();
          distanceMoved = 0;
          grounded = true;
          next.onFall?.();
        }
        elapsed += dt;
        if (elapsed >= reportAt) {
          reportAt = elapsed + .12;
          next.onPosition({ ...position });
        }
      }
      next.livePosition.current = position;
      avatar.group.position.set(position.x, feet, position.z);
      avatar.group.rotation.y = orientation;
      walked = grounded && distanceMoved > 1e-5 ? walked + distanceMoved : 0;
      animateFeet(avatar, walked, sprinting, grounded || next.paused || next.building, next.settings.reducedMotion);
      shadow.position.set(position.x, .025, position.z);
      shadow.visible = feet >= -.2;
      grid.visible = next.building && !indoor;
      indoorGrid.visible = next.building && indoor;
      doorZoneOverlay.visible = next.building && indoor;
      if (next.building && indoor) {
        target.set(0, .25, 0);
        eye.set(5.6, 9.4, 8.4);
      } else if (next.building) {

        const center = buildingArea;
        target.set(center.x + center.width / 2, 0, center.z + center.depth / 2);

        eye.copy(target).add(new THREE.Vector3(14, 23, 21));
      } else {
        target.set(position.x, indoor ? feet + 1.05 : Math.max(feet, -1) + 1.12, position.z);
        eye.set(target.x + Math.sin(yaw) * Math.cos(pitch) * distance, target.y + Math.sin(pitch) * distance, target.z + Math.cos(yaw) * Math.cos(pitch) * distance);
      }
      if (snapCamera || next.settings.reducedMotion || next.building || camera.position.lengthSq() === 0) camera.position.copy(eye);
      else camera.position.lerp(eye, Math.min(1, dt * 13));
      snapCamera = false;
      if (!next.building && !indoor) {
        // Check the whole camera path after smoothing so it cannot pass behind a wall.
        viewRay.origin.copy(target);
        viewRay.direction.copy(camera.position).sub(target);
        let distanceToCamera = viewRay.direction.length();
        viewRay.direction.normalize();
        const limit = (area: Rect, height: number) => {
          viewBox.min.set(area.x - .12, -.12, area.z - .12);
          viewBox.max.set(area.x + area.width + .12, height + .12, area.z + area.depth + .12);
          if (viewRay.intersectBox(viewBox, viewHit)) {
            distanceToCamera = Math.min(distanceToCamera, Math.max(.2, viewHit.distanceTo(target) - .15));
          }
        };
        for (const building of solids) limit(building.area, 3.75);
        viewRay.at(distanceToCamera, camera.position);
      }
      if (indoorWalls) {
        // カメラを北側・西側へ回したときは、手前の壁を隠して部屋を見やすくする。
        indoorWalls.north.visible = camera.position.z > -3.5;
        indoorWalls.west.visible = camera.position.x > -3.5;
      }
      camera.lookAt(target);
      if (quality !== 'low' || now - lastPaint >= 31) {
        renderer.render(scene, camera);
        lastPaint = now;
      }
    }
    frame = requestAnimationFrame(draw);
    return () => {
      stop = true;
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', clear);
      document.removeEventListener('visibilitychange', clear);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('lostpointercapture', onUp);
      canvas.removeEventListener('contextmenu', onContext);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('webglcontextlost', lostContext);
      grid.geometry.dispose(); grid.material.dispose();
      indoorGrid.geometry.dispose(); indoorGrid.material.dispose();
      kit.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, []);

  function steer(event: ReactPointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left - box.width / 2) / 38;
    const z = (event.clientY - box.top - box.height / 2) / 38;
    const normal = Math.max(Math.hypot(x, z), 1);
    stick.current = { x: x / normal, z: z / normal };
    setStickView(stick.current);
  }

  const release = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (touchId.current !== event.pointerId) return;
    touchId.current = null;
    stick.current = { x: 0, z: 0 };
    setStickView(stick.current);
  };

  return <>
    <div ref={host} className="world-canvas" data-world={props.world.id} />
    {!props.paused && !props.building && !unavailable && <div className={'touch-controls' + (props.settings.leftHanded ? ' left-handed' : '')}>
      <div className="joystick" aria-label="移動スティック"
        onPointerDown={e => {
          if (touchId.current !== null) return;
          touchId.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          steer(e);
        }}
        onPointerMove={e => { if (touchId.current === e.pointerId) steer(e); }}
        onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
        <div style={{ transform: `translate(${stickView.x * 33}px,${stickView.z * 33}px)` }} />
      </div>
      <div className="touch-actions">
        <button type="button" aria-pressed={run} onClick={() => { touchRun.current = !run; setRun(!run); }}>走る</button>
        <button type="button" onPointerDown={() => { touchJump.current = true; }} onClick={e => { if (e.detail === 0) touchJump.current = true; }}>ジャンプ</button>
      </div>
    </div>}
  </>;
}
