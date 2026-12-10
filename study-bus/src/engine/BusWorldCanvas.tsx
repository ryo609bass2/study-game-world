import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import * as THREE from 'three';
import type { BusPhysicsState, BusSpec, CameraMode } from '../types/game.ts';
import { createBusRig } from './busModels.ts';
import type { BusRig } from './busModels.ts';
import { buildCityScene } from './cityScene.ts';

export interface BusWorldCanvasProps {
  busSpec: BusSpec;
  physicsRef: React.MutableRefObject<BusPhysicsState>;
  cameraMode: CameraMode;
  showcaseMode?: boolean;
  reduceMotion?: boolean;
  onWebGLError?: (message: string) => void;
}

interface SceneHandles {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  city: {
    update: (elapsed: number, activeStopId: string | null) => void;
    dispose: () => void;
  };
}

export function BusWorldCanvas({
  busSpec,
  physicsRef,
  cameraMode,
  showcaseMode = false,
  reduceMotion = false,
  onWebGLError,
}: BusWorldCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneHandlesRef = useRef<SceneHandles | null>(null);
  const busRigRef = useRef<BusRig | null>(null);

  // Live prop refs consumed inside the RAF loop without restarting WebGL
  const busSpecRef = useRef<BusSpec>(busSpec);
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  const showcaseModeRef = useRef<boolean>(showcaseMode);
  const reduceMotionRef = useRef<boolean>(reduceMotion);
  const onWebGLErrorRef = useRef<BusWorldCanvasProps['onWebGLError']>(onWebGLError);
  const snapCameraRef = useRef<boolean>(true);

  const [webglError, setWebglError] = useState<string | null>(null);

  busSpecRef.current = busSpec;
  onWebGLErrorRef.current = onWebGLError;

  useEffect(() => {
    if (cameraModeRef.current !== cameraMode || showcaseModeRef.current !== showcaseMode) {
      snapCameraRef.current = true;
    }
    cameraModeRef.current = cameraMode;
    showcaseModeRef.current = showcaseMode;
    reduceMotionRef.current = reduceMotion;
  }, [cameraMode, showcaseMode, reduceMotion]);

  // 1. Initialize WebGLRenderer, Scene, City & Animation Loop ONCE
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'WebGL の初期化に失敗しました。ブラウザ設定をご確認ください。';
      setWebglError(msg);
      onWebGLErrorRef.current?.(msg);
      return;
    }

    const glContext = renderer.getContext();
    if (!glContext) {
      const msg = 'WebGL コンテキストを取得できませんでした。';
      renderer.dispose();
      setWebglError(msg);
      onWebGLErrorRef.current?.(msg);
      return;
    }

    setWebglError(null);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const initialW = Math.max(container.clientWidth, 1);
    const initialH = Math.max(container.clientHeight, 1);
    renderer.setSize(initialW, initialH, false);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(56, initialW / initialH, 0.12, 520);
    const city = buildCityScene(scene);

    sceneHandlesRef.current = { scene, camera, renderer, city };

    // Build initial bus rig immediately inside mount effect
    const initialRig = createBusRig(busSpecRef.current);
    scene.add(initialRig.group);
    busRigRef.current = initialRig;
    snapCameraRef.current = true;

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      const msg = 'WebGL コンテキストが一時的に失われました。';
      setWebglError(msg);
      onWebGLErrorRef.current?.(msg);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);

    // ResizeObserver for responsive Chromebook / tablet / desktop layout
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 1);
        const h = Math.max(Math.floor(entry.contentRect.height), 1);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(container);

    // Smooth camera scratch vectors (zero per-frame allocations)
    const desiredCamPos = new THREE.Vector3();
    const desiredLookAt = new THREE.Vector3();
    const smoothedCamPos = new THREE.Vector3();
    const smoothedLookAt = new THREE.Vector3();

    let rafId = 0;
    let lastTime = performance.now();
    const startTime = lastTime;

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(Math.max((now - lastTime) / 1000, 0.001), 0.1);
      const elapsed = (now - startTime) / 1000;
      lastTime = now;

      const state = physicsRef.current;
      const spec = busSpecRef.current;
      const activeMode: CameraMode = showcaseModeRef.current ? 'orbit' : cameraModeRef.current;
      const reduced = reduceMotionRef.current;

      // Update city animations (traffic lights, ocean shimmer, active bus stop highlight)
      city.update(elapsed, state.nearStopId);

      // Update current bus model transforms, wheels, doors, lights, steering wheel
      busRigRef.current?.update(state, elapsed, dt);

      // Update camera tracking
      const sinH = Math.sin(state.heading);
      const cosH = Math.cos(state.heading);

      if (activeMode === 'cockpit') {
        // Authentic right-hand-drive cockpit view showing dashboard, steering wheel, 3D shift lever & mirrors
        const lx = spec.cockpitEyeX;
        const ly = spec.cockpitEyeHeight + 0.04;
        const lz = spec.cockpitEyeZ - 0.14;

        const eyeWorldX = state.x + lx * cosH + lz * sinH;
        const eyeWorldZ = state.z - lx * sinH + lz * cosH;

        const lookSide = reduced ? 0 : state.steerNormalized * 1.8;
        const rightX = -cosH;
        const rightZ = sinH;

        camera.position.set(eyeWorldX, ly, eyeWorldZ);
        desiredLookAt.set(
          eyeWorldX + sinH * 28 + rightX * lookSide,
          ly - 1.35,
          eyeWorldZ + cosH * 28 + rightZ * lookSide,
        );
        camera.lookAt(desiredLookAt);

        if (Math.abs(camera.fov - 68) > 0.1) {
          camera.fov = 68;
          camera.updateProjectionMatrix();
        }
        smoothedCamPos.copy(camera.position);
        smoothedLookAt.copy(desiredLookAt);
        snapCameraRef.current = false;
      } else if (activeMode === 'hood') {
        // Dynamic front windshield / bumper perspective with wide forward visibility
        const ly = spec.cockpitEyeHeight + 0.14;
        const lz = spec.length * 0.5 + 0.16;

        const frontX = state.x + lz * sinH;
        const frontZ = state.z + lz * cosH;

        camera.position.set(frontX, ly, frontZ);
        desiredLookAt.set(frontX + sinH * 34, ly - 1.4, frontZ + cosH * 34);
        camera.lookAt(desiredLookAt);

        const targetFov = reduced ? 62 : 62 + Math.min(1, state.speedKmh / 80) * 5;
        if (Math.abs(camera.fov - targetFov) > 0.1) {
          camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 8);
          camera.updateProjectionMatrix();
        }
        smoothedCamPos.copy(camera.position);
        smoothedLookAt.copy(desiredLookAt);
        snapCameraRef.current = false;
      } else if (activeMode === 'overhead') {
        // High bird's-eye view ideal for wide turns and perfect bus-stop alignment
        const camHeight = 16.5 + spec.length * 0.55;
        const distBack = 7.5;
        desiredCamPos.set(
          state.x - sinH * distBack,
          camHeight,
          state.z - cosH * distBack,
        );
        desiredLookAt.set(
          state.x + sinH * 4.5,
          0.6,
          state.z + cosH * 4.5,
        );

        const targetFov = 50;
        if (Math.abs(camera.fov - targetFov) > 0.1) {
          camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 7);
          camera.updateProjectionMatrix();
        }

        if (snapCameraRef.current) {
          smoothedCamPos.copy(desiredCamPos);
          smoothedLookAt.copy(desiredLookAt);
          snapCameraRef.current = false;
        } else {
          const alpha = 1 - Math.exp(-(reduced ? 14 : 7.5) * dt);
          smoothedCamPos.lerp(desiredCamPos, alpha);
          smoothedLookAt.lerp(desiredLookAt, alpha);
        }
        camera.position.copy(smoothedCamPos);
        camera.lookAt(smoothedLookAt);
      } else if (activeMode === 'orbit') {
        // Heroic 3/4 showcase / garage orbit camera scaled to bus dimensions
        const orbitRadius = Math.max(8.6, spec.length * 0.92 + 2.4);
        const orbitHeight = spec.height * 0.58 + 1.55;
        const orbitAngle = reduced
          ? state.heading + 0.62 // classic front-left door-side 3/4 studio hero view
          : state.heading + 0.58 + elapsed * 0.26;

        desiredCamPos.set(
          state.x + Math.sin(orbitAngle) * orbitRadius,
          orbitHeight,
          state.z + Math.cos(orbitAngle) * orbitRadius,
        );
        desiredLookAt.set(state.x, spec.height * 0.45, state.z);

        const targetFov = 44;
        if (Math.abs(camera.fov - targetFov) > 0.1) {
          camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 8);
          camera.updateProjectionMatrix();
        }

        if (snapCameraRef.current) {
          smoothedCamPos.copy(desiredCamPos);
          smoothedLookAt.copy(desiredLookAt);
          snapCameraRef.current = false;
        } else {
          const alpha = 1 - Math.exp(-6.5 * dt);
          smoothedCamPos.lerp(desiredCamPos, alpha);
          smoothedLookAt.lerp(desiredLookAt, alpha);
        }
        camera.position.copy(smoothedCamPos);
        camera.lookAt(smoothedLookAt);
      } else {
        // 'chase' — smooth spring-damped behind-and-above camera scaled for all bus tiers
        const isReversing = state.activeGear === -1 && state.speedMs < -0.25;
        const distBehind = Math.max(8.0, spec.length * 0.88 + 2.1) + (isReversing ? 1.8 : 0);
        const camHeight = Math.max(3.6, spec.height * 1.08 + 1.35) + (isReversing ? 0.6 : 0);
        const lookAhead = Math.max(4.8, spec.length * 0.62);
        const lookHeight = spec.height * 0.46;

        // Slight dynamic lateral look-ahead into turns for natural cornering visibility
        const turnLead = reduced ? 0 : state.steerNormalized * Math.min(1.4, Math.abs(state.speedMs) * 0.12);
        const rightX = -cosH;
        const rightZ = sinH;

        desiredCamPos.set(
          state.x - sinH * distBehind + rightX * (turnLead * 0.45),
          camHeight,
          state.z - cosH * distBehind + rightZ * (turnLead * 0.45),
        );
        desiredLookAt.set(
          state.x + sinH * lookAhead + rightX * turnLead,
          lookHeight,
          state.z + cosH * lookAhead + rightZ * turnLead,
        );

        const speedRatio = Math.min(1, state.speedKmh / 75);
        const targetFov = reduced ? 55 : 54 + speedRatio * 6;
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6);
          camera.updateProjectionMatrix();
        }

        if (snapCameraRef.current) {
          smoothedCamPos.copy(desiredCamPos);
          smoothedLookAt.copy(desiredLookAt);
          snapCameraRef.current = false;
        } else {
          const posLambda = reduced ? 14 : 6.2;
          const lookLambda = reduced ? 16 : 8.5;
          smoothedCamPos.lerp(desiredCamPos, 1 - Math.exp(-posLambda * dt));
          smoothedLookAt.lerp(desiredLookAt, 1 - Math.exp(-lookLambda * dt));
        }

        camera.position.copy(smoothedCamPos);
        camera.lookAt(smoothedLookAt);
      }

      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);

      if (busRigRef.current) {
        scene.remove(busRigRef.current.group);
        busRigRef.current.dispose();
        busRigRef.current = null;
      }

      city.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneHandlesRef.current = null;
    };
  }, [physicsRef]);

  // 2. Rebuild ONLY the BusRig when busSpec.id changes (city scene stays intact!)
  const mountedBusIdRef = useRef<BusSpec['id']>(busSpec.id);
  useEffect(() => {
    const handles = sceneHandlesRef.current;
    if (!handles) return;
    if (mountedBusIdRef.current === busSpec.id && busRigRef.current) return;

    mountedBusIdRef.current = busSpec.id;
    if (busRigRef.current) {
      handles.scene.remove(busRigRef.current.group);
      busRigRef.current.dispose();
      busRigRef.current = null;
    }

    const nextRig = createBusRig(busSpec);
    nextRig.update(physicsRef.current, 0, 0.016);
    handles.scene.add(nextRig.group);
    busRigRef.current = nextRig;
  }, [busSpec.id, busSpec, physicsRef]);

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: '100%',
        position: 'relative',
        overflow: 'hidden',
        background: 'linear-gradient(180deg, #93c5fd 0%, #dbeafe 100%)',
      }}
      aria-label="STUDY BUS 3D 運転ビュー"
    >
      {webglError && (
        <div
          role="alert"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            backgroundColor: 'rgba(15, 23, 42, 0.86)',
            color: '#f8fafc',
            textAlign: 'center',
            gap: '8px',
          }}
        >
          <strong>3D画面を表示できませんでした</strong>
          <span style={{ fontSize: '14px', opacity: 0.85 }}>{webglError}</span>
        </div>
      )}
    </div>
  );
}

export default BusWorldCanvas;
