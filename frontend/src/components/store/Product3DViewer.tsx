'use client';

import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { disposeThreeGroup, LightingMood } from './garment3d';
import { createGarment } from './garmentFactory';
import styles from './Product3DViewer.module.css';

export interface Product3DViewerHandle {
  captureDataUrl: () => string | null;
  setPose: (rotX: number, rotY: number) => void;
}

interface Product3DViewerProps {
  modelType: string;
  primaryColor: string;
  secondaryColor: string;
  frontImageUrl?: string;
  backImageUrl?: string;
  modelGlbUrl?: string;
  title?: string;
  accentColor?: string;
  /** 'stage' = showroom with hanger rig; 'overlay' = transparent WebGL */
  mode?: 'stage' | 'overlay';
  defaultLightingMood?: LightingMood;
  lightingMood?: LightingMood;
  /** Controlled spin. Leave it out when the viewer shows its own controls. */
  autoRotate?: boolean;
  /** Initial spin state; the visitor can still pause it. */
  defaultAutoRotate?: boolean;
  interactive?: boolean;
  className?: string;
  initialRotY?: number;
  showControls?: boolean;
  onInspectClick?: () => void;
  /** Freezes drawing, e.g. while a dialog covers the page. */
  paused?: boolean;
  height?: number | string;
}

type ViewerStatus = 'loading' | 'ready' | 'photo';

interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  pivot: THREE.Group;
  hemi: THREE.HemisphereLight;
  key: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
  fill: THREE.DirectionalLight;
}

const CAMERA_Z = 4.45;
const REST_TILT = 0.04;

interface MoodSetup {
  hemi: [number, number, number];
  key: [number, number, [number, number, number]];
  fill: [number, number, [number, number, number]];
  rim: [number, number, [number, number, number]];
  environment: number;
  exposure: number;
}

const MOODS: Record<LightingMood, MoodSetup> = {
  studio: {
    hemi: [0xffffff, 0x2a2a30, 0.35],
    key: [0xfffaf4, 1.7, [2.8, 3.4, 4.8]],
    fill: [0xeef2f7, 0.45, [-3.4, 0.2, 3.6]],
    rim: [0xffffff, 1.6, [-1.8, 2.2, -3.8]],
    environment: 0.32,
    exposure: 1,
  },
  day: {
    hemi: [0xdbeafe, 0x5a5046, 0.6],
    key: [0xffe9bd, 2.1, [4.4, 5.2, 3.4]],
    fill: [0x93c5fd, 1, [-3.6, 1.4, 2.8]],
    rim: [0xffdfa8, 1.3, [-2.2, 2.6, -3.4]],
    environment: 0.4,
    exposure: 1.05,
  },
  night: {
    hemi: [0x7f9fd0, 0x1a2338, 0.7],
    key: [0xbcd4ff, 2, [-3.6, 4.8, 3.2]],
    fill: [0x6d8fc4, 0.9, [3, -0.8, 2.4]],
    rim: [0xe0edff, 2.6, [2.2, 2.8, -3.6]],
    environment: 0.34,
    exposure: 1,
  },
};

function applyMood(stage: Stage, mood: LightingMood) {
  const setup = MOODS[mood];
  stage.hemi.color.setHex(setup.hemi[0]);
  stage.hemi.groundColor.setHex(setup.hemi[1]);
  stage.hemi.intensity = setup.hemi[2];
  for (const name of ['key', 'fill', 'rim'] as const) {
    const [color, intensity, position] = setup[name];
    stage[name].color.setHex(color);
    stage[name].intensity = intensity;
    stage[name].position.set(...position);
  }
  stage.scene.environmentIntensity = setup.environment;
  stage.renderer.toneMappingExposure = setup.exposure;
}

/** Same pose, expressed as the turn closest to `current`, so the piece never unwinds old laps. */
function nearestTurn(current: number, target: number) {
  const lap = Math.PI * 2;
  return target + Math.round((current - target) / lap) * lap;
}

export const Product3DViewer = React.forwardRef<Product3DViewerHandle, Product3DViewerProps>(
  function Product3DViewer(
    {
      modelType,
      primaryColor,
      secondaryColor,
      frontImageUrl,
      backImageUrl,
      modelGlbUrl,
      title,
      accentColor = '#FF2E4C',
      mode = 'stage',
      defaultLightingMood = 'studio',
      lightingMood: controlledMood,
      autoRotate: controlledAutoRotate,
      defaultAutoRotate = false,
      interactive = true,
      className = '',
      initialRotY = 0.32,
      showControls = true,
      onInspectClick,
      paused = false,
      height,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const stageRef = useRef<Stage | null>(null);
    const pausedRef = useRef(paused);
    const syncLoopRef = useRef<() => void>(() => {});

    const [internalMood, setInternalMood] = useState<LightingMood>(defaultLightingMood);
    const [internalAutoRotate, setInternalAutoRotate] = useState(defaultAutoRotate);
    const [zoomScale, setZoomScale] = useState(1);
    const [status, setStatus] = useState<ViewerStatus>('loading');
    const [photoSide, setPhotoSide] = useState<'front' | 'back'>('front');

    const mood = controlledMood ?? internalMood;
    const autoRotate = controlledAutoRotate ?? internalAutoRotate;

    // Live mutable motion state (hover lean + drag momentum + suspended sway)
    const motionRef = useRef({
      rotX: REST_TILT,
      rotY: initialRotY,
      rotZ: 0,
      targetRotX: REST_TILT,
      targetRotY: initialRotY,
      targetRotZ: 0,
      velY: 0,
      velX: 0,
      leanX: 0,
      leanY: 0,
      targetLeanX: 0,
      targetLeanY: 0,
      zoom: 1,
      autoRotate,
      dragging: false,
      dragDistance: 0,
      lastX: 0,
      lastY: 0,
      lastInteractionAt: 0,
    });

    useEffect(() => {
      motionRef.current.autoRotate = autoRotate;
    }, [autoRotate]);

    useEffect(() => {
      pausedRef.current = paused;
      syncLoopRef.current();
    }, [paused]);

    useEffect(() => {
      motionRef.current.zoom = zoomScale;
    }, [zoomScale]);

    const goToPose = (rotX: number, rotY: number) => {
      const st = motionRef.current;
      setInternalAutoRotate(false);
      st.velX = 0;
      st.velY = 0;
      st.targetRotX = rotX;
      st.targetRotY = nearestTurn(st.rotY, rotY);
    };

    useImperativeHandle(ref, () => ({
      captureDataUrl: () => {
        const stage = stageRef.current;
        if (!stage) return null;
        stage.renderer.render(stage.scene, stage.camera);
        try {
          return stage.renderer.domElement.toDataURL('image/png');
        } catch {
          return null;
        }
      },
      setPose: goToPose,
    }));

    // WebGL stage: created once per mode, drawn only while visible
    useEffect(() => {
      const container = containerRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          canvas,
          antialias: true,
          alpha: true,
          powerPreference: 'high-performance',
        });
      } catch (err) {
        // No WebGL (old device, blocked GPU): the garment effect below falls back to the photo.
        console.warn('WebGL indisponível, exibindo a foto da peça:', err);
        return;
      }
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const room = new RoomEnvironment();
      const environment = pmrem.fromScene(room, 0.04);
      scene.environment = environment.texture;
      room.dispose();
      pmrem.dispose();

      const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
      camera.position.set(0, 0.08, CAMERA_Z);

      const hemi = new THREE.HemisphereLight();
      const key = new THREE.DirectionalLight();
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.bias = -0.0004;
      key.shadow.normalBias = 0.04;
      Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6 });
      const rim = new THREE.DirectionalLight();
      const fill = new THREE.DirectionalLight();
      const pivot = new THREE.Group();
      scene.add(hemi, key, rim, fill, pivot);
      stageRef.current = { renderer, scene, camera, pivot, hemi, key, rim, fill };

      const resize = () => {
        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      };
      const ro = new ResizeObserver(resize);
      ro.observe(container);
      resize();

      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      let rafId = 0;
      let lastTime = 0;
      let onScreen = false;

      const tick = (now: number) => {
        const dt = Math.min(1 / 30, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        const st = motionRef.current;

        if (!st.dragging) {
          if (Math.abs(st.velY) > 0.0005 || Math.abs(st.velX) > 0.0005) {
            st.targetRotY += st.velY * dt;
            st.targetRotX = Math.max(-0.55, Math.min(0.55, st.targetRotX + st.velX * dt));
            const coastDecay = Math.exp(-2.4 * dt);
            st.velY *= coastDecay;
            st.velX *= coastDecay;
          } else if (st.autoRotate && !reduceMotion) {
            st.targetRotY += dt * 0.48;
          } else if (mode === 'stage' && !reduceMotion && now - st.lastInteractionAt > 2000) {
            st.targetRotZ = Math.sin(now * 0.0011) * 0.018;
          }
        }

        const ease = 1 - Math.exp(-8.5 * dt);
        st.rotX += (st.targetRotX - st.rotX) * ease;
        st.rotY += (st.targetRotY - st.rotY) * ease;
        st.rotZ += (st.targetRotZ - st.rotZ) * ease;

        // Hover lean is frozen during a drag so the piece never slides under the pointer
        const leanEase = 1 - Math.exp(-4.5 * dt);
        st.leanX += ((st.dragging ? 0 : st.targetLeanX) - st.leanX) * leanEase;
        st.leanY += ((st.dragging ? 0 : st.targetLeanY) - st.leanY) * leanEase;

        pivot.rotation.set(st.rotX + st.leanY, st.rotY + st.leanX, st.rotZ);
        pivot.position.y =
          mode === 'stage' && !reduceMotion ? Math.sin(now * 0.0015) * 0.025 : 0;

        const targetZ = CAMERA_Z / Math.max(0.68, Math.min(1.55, st.zoom));
        camera.position.z += (targetZ - camera.position.z) * ease;

        renderer.render(scene, camera);
        rafId = requestAnimationFrame(tick);
      };

      const syncLoop = () => {
        cancelAnimationFrame(rafId);
        if (!onScreen || document.hidden || pausedRef.current) return;
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      };
      syncLoopRef.current = syncLoop;
      const io = new IntersectionObserver(([entry]) => {
        onScreen = entry.isIntersecting;
        syncLoop();
      });
      io.observe(container);
      document.addEventListener('visibilitychange', syncLoop);

      return () => {
        cancelAnimationFrame(rafId);
        document.removeEventListener('visibilitychange', syncLoop);
        io.disconnect();
        ro.disconnect();
        disposeThreeGroup(pivot);
        environment.dispose();
        renderer.dispose();
        stageRef.current = null;
        syncLoopRef.current = () => {};
      };
    }, [mode]);

    useEffect(() => {
      if (stageRef.current) applyMood(stageRef.current, mood);
    }, [mood, mode]);

    // Swap the garment whenever the product changes
    useEffect(() => {
      let cancelled = false;

      const load = async () => {
        const stage = stageRef.current;
        setPhotoSide('front');
        if (!stage) {
          setStatus('photo');
          return;
        }
        setStatus('loading');
        const garment = await createGarment({
          modelType,
          primaryColor,
          secondaryColor,
          frontImageUrl,
          backImageUrl,
          modelGlbUrl,
          accentColor,
          maxAnisotropy: stage.renderer.capabilities.getMaxAnisotropy(),
          withRig: mode === 'stage',
        }).catch((err) => {
          console.warn('Falha ao montar a peça em 3D:', err);
          return null;
        });
        if (cancelled) {
          if (garment) disposeThreeGroup(garment);
          return;
        }
        for (const child of [...stage.pivot.children]) {
          stage.pivot.remove(child);
          disposeThreeGroup(child);
        }
        if (garment) stage.pivot.add(garment);
        setStatus(garment ? 'ready' : 'photo');
      };

      void load();
      return () => {
        cancelled = true;
      };
    }, [
      modelType,
      primaryColor,
      secondaryColor,
      frontImageUrl,
      backImageUrl,
      modelGlbUrl,
      accentColor,
      mode,
    ]);

    const handlePointerDown = (e: React.PointerEvent) => {
      if (!interactive || status !== 'ready' || !e.isPrimary) return;
      const st = motionRef.current;
      st.dragging = true;
      st.dragDistance = 0;
      st.lastX = e.clientX;
      st.lastY = e.clientY;
      st.velX = 0;
      st.velY = 0;
      st.lastInteractionAt = performance.now();
      e.currentTarget.setPointerCapture(e.pointerId);
    };

    const handlePointerMove = (e: React.PointerEvent) => {
      if (!interactive) return;
      const st = motionRef.current;

      if (st.dragging) {
        const dx = e.clientX - st.lastX;
        const dy = e.clientY - st.lastY;
        st.dragDistance += Math.hypot(dx, dy);
        st.lastX = e.clientX;
        st.lastY = e.clientY;
        if (st.dragDistance >= 6) setInternalAutoRotate(false);

        const rotDeltaY = dx * 0.0095;
        // Vertical swipes belong to the page on touch screens
        const rotDeltaX = e.pointerType === 'touch' ? 0 : dy * 0.0065;
        st.targetRotY += rotDeltaY;
        st.targetRotX = Math.max(-0.55, Math.min(0.55, st.targetRotX + rotDeltaX));
        st.velY = rotDeltaY * 32;
        st.velX = rotDeltaX * 24;
        st.lastInteractionAt = performance.now();
      } else if (e.pointerType === 'mouse' && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
        const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
        st.targetLeanX = Math.max(-0.24, Math.min(0.24, nx * 0.22));
        st.targetLeanY = Math.max(-0.08, Math.min(0.08, ny * 0.08));
      }
    };

    const handlePointerLeave = () => {
      motionRef.current.targetLeanX = 0;
      motionRef.current.targetLeanY = 0;
    };

    const endDrag = (e: React.PointerEvent, cancelled: boolean) => {
      const st = motionRef.current;
      if (!st.dragging) return;
      st.dragging = false;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      // A cancel means the browser took the gesture to scroll the page: it is not a click
      if (!cancelled && st.dragDistance < 6) onInspectClick?.();
    };

    const moodClass =
      mode === 'overlay'
        ? styles.overlayMode
        : { studio: styles.moodStudio, day: styles.moodDay, night: styles.moodNight }[mood];
    const isPhoto = status === 'photo';
    const photoUrl = photoSide === 'back' && backImageUrl ? backImageUrl : frontImageUrl;
    const label = title || 'peça';

    return (
      <div
        className={`${styles.shell} ${moodClass} ${className}`}
        style={height ? { height } : undefined}
      >
        <div
          ref={containerRef}
          className={`${styles.stageArea} ${interactive && status === 'ready' ? styles.draggable : ''}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          onPointerUp={(e) => endDrag(e, false)}
          onPointerCancel={(e) => endDrag(e, true)}
        >
          <canvas
            ref={canvasRef}
            role="img"
            className={`${styles.canvas} ${status === 'ready' ? styles.canvasReady : ''}`}
            aria-label={`Visualização 3D de ${label}`}
            aria-hidden={status !== 'ready'}
          />

          {/* The real photo holds the place while the 3D loads, and stays if there is no 3D */}
          {photoUrl && (
            <img
              src={photoUrl}
              alt={isPhoto ? `Foto de ${label}${photoSide === 'back' ? ' — costas' : ''}` : ''}
              aria-hidden={!isPhoto}
              draggable={false}
              className={`${styles.photo} ${status === 'ready' ? styles.photoHidden : ''} ${
                status === 'loading' ? styles.photoLoading : ''
              }`}
            />
          )}

          {status === 'loading' && mode === 'stage' && (
            <div className={styles.buildBadge} role="status">
              <span className={styles.buildDot} />
              <span>Preparando peça...</span>
            </div>
          )}
        </div>

        {showControls && mode === 'stage' && (
          <div className={styles.controls}>
            <div className={styles.poseGroup} role="group" aria-label="Posição da peça">
              <button
                type="button"
                className={styles.ctrlBtn}
                onClick={() => (isPhoto ? setPhotoSide('front') : goToPose(REST_TILT, 0))}
              >
                Frente
              </button>
              {(!isPhoto || backImageUrl) && (
                <button
                  type="button"
                  className={styles.ctrlBtn}
                  onClick={() => (isPhoto ? setPhotoSide('back') : goToPose(REST_TILT, Math.PI))}
                >
                  Costas
                </button>
              )}
              {!isPhoto && (
                <button
                  type="button"
                  aria-pressed={autoRotate}
                  className={`${styles.ctrlBtn} ${autoRotate ? styles.ctrlBtnActive : ''}`}
                  onClick={() => setInternalAutoRotate((prev) => !prev)}
                >
                  {autoRotate ? 'Pausar' : 'Girar'}
                </button>
              )}
              {onInspectClick && (
                <button type="button" className={styles.ctrlBtn} onClick={onInspectClick}>
                  Expandir
                </button>
              )}
            </div>

            {!isPhoto && (
              <>
                <div className={styles.moodPills} role="group" aria-label="Iluminação do estúdio">
                  {(
                    [
                      { key: 'studio', label: 'Studio' },
                      { key: 'day', label: 'Dia' },
                      { key: 'night', label: 'Noite' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      aria-pressed={mood === item.key}
                      className={`${styles.moodBtn} ${mood === item.key ? styles.moodBtnActive : ''}`}
                      onClick={() => setInternalMood(item.key)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className={styles.zoomGroup} role="group" aria-label="Zoom">
                  <button
                    type="button"
                    className={styles.ctrlBtn}
                    aria-label="Afastar zoom"
                    onClick={() => setZoomScale((z) => Math.max(0.75, +(z - 0.15).toFixed(2)))}
                  >
                    −
                  </button>
                  <span className={styles.zoomLabel}>{Math.round(zoomScale * 100)}%</span>
                  <button
                    type="button"
                    className={styles.ctrlBtn}
                    aria-label="Aproximar zoom"
                    onClick={() => setZoomScale((z) => Math.min(1.5, +(z + 0.15).toFixed(2)))}
                  >
                    +
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    );
  }
);
