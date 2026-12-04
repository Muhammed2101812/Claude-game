import * as THREE from 'three';
import type { PrototypeTuningState } from '../core/debug';
import { createInputController } from '../core/input';
import { createGameLoop } from '../core/loop';
import { DEFAULT_QUALITY_TIER, getQualityPreset, type QualityTier } from '../core/quality';
import { getLevel, listLevels } from '../levels/loader';
import type { Level } from '../levels/schema';
import { OrbitCameraController } from '../render/camera';
import { createMoonVisual } from '../render/moon/moonVisual';
import { createPostPipeline } from '../render/post';
import { GameRenderer } from '../render/renderer';
import { createSkyDome } from '../render/sky/skyDome';
import { DEFAULT_SHIP_TUNING, type ShipTuning } from '../sim/ship';
import { latLonToDir, type Vec3 } from '../sim/vec3';
import { createHud } from '../ui/hud';
import { chooseLevel, nextLevelOf } from './levelSelect';
import { createProgress } from './progress';
import { buildStarSlots } from './starSlots';
import { createLevelSession, type LevelSession } from './session';

const PLANET_RADIUS = 10;
const MOON_ORBIT_RADIUS = 14;
const MOON_RADIUS = 1.65;
const MOON_HIT_RADIUS = MOON_RADIUS * 2.8;

/** `?hooks` ile açılan, duman testi ve bellek ölçümü için salt-okunur/teşhis kancaları. */
export interface GameHooks {
  info(): { geometries: number; textures: number; programs: number };
  sceneDrawCalls(): number;
  loadLevel(id: string): void;
  restart(): void;
  setView(azimuth: number, elevation: number, distance: number): void;
  /** Ekvatorda Ay hedefini (boylam, derece) bir sonraki tick'te verir; ışık ölçümü içindir. */
  setMoonLon(lonDeg: number): void;
  levelId(): string;
  worldStatus(): string;
  /** Sim zamanı (sn): tick × dt. */
  simTime(): number;
  /** Ay hedefinin ekvator boylamı (derece). */
  moonLon(): number;
  /** Ekvator yörüngesinde `lonDeg` boylamındaki noktanın ekran konumu (CSS px). */
  orbitScreenPos(lonDeg: number): { x: number; y: number };
  /** Gemilerin durumu (teşhis). */
  ships(): { state: string; lat: number; lon: number }[];
}

declare global {
  interface Window {
    __gelgit?: GameHooks;
  }
}

export function startGame(canvas: HTMLCanvasElement, uiRoot: HTMLElement): void {
  const params = new URLSearchParams(window.location.search);
  const isDebug = params.has('debug');
  const wantsHooks = params.has('hooks');

  let fpsBadge: HTMLDivElement | null = null;
  if (isDebug) {
    fpsBadge = document.createElement('div');
    fpsBadge.className = 'fps-badge';
    fpsBadge.textContent = '-- FPS';
    uiRoot.appendChild(fpsBadge);
  }

  const statusBanner = document.createElement('div');
  statusBanner.className = 'status-banner';
  statusBanner.hidden = true;
  uiRoot.appendChild(statusBanner);

  const showStatus = (message: string): void => {
    statusBanner.textContent = message;
    statusBanner.hidden = false;
  };
  const hideStatus = (): void => {
    statusBanner.hidden = true;
  };

  // Bölüm listesi (geçersiz bölüm verisi ekranda açık hata olarak gösterilir)
  let levels: readonly Level[];
  let firstLevel: Level;
  try {
    levels = listLevels();
    const choice = chooseLevel(window.location.search, levels);
    firstLevel = choice.level;
    if (choice.warning) {
      console.warn(choice.warning);
    }
  } catch (error) {
    showStatus(
      `Bölüm verisi yüklenemedi: ${error instanceof Error ? error.message : 'bilinmeyen hata'}`,
    );
    return;
  }

  const tuning: PrototypeTuningState = {
    amp: 1.0,
    tideScale: 0.85,
    response: 2.6,
    depthFalloff: 1.45,
    biolumIntensity: 0.72,
    bloomIntensity: 0.68,
    qualityTier: DEFAULT_QUALITY_TIER,
    deepColor: '#0E3B5C',
    shallowColor: '#3FC1C9',
    foamColor: '#E8F1F2',
    biolumColor: '#5CFFE1',
    skyZenith: '#0B1026',
    skyHorizon: '#2A2F5B',
    moonColor: '#FFF4D6',
  };
  // Canlı değiştirilebilir gemi fiziği (lil-gui); oturumlar bu nesneyi paylaşır.
  const shipTuning: { -readonly [K in keyof ShipTuning]: ShipTuning[K] } = {
    ...DEFAULT_SHIP_TUNING,
  };

  const shipVisual = { showDepthRings: true };
  let showDepthRings = true;

  const quality = getQualityPreset(tuning.qualityTier);
  let gameRenderer: GameRenderer;

  try {
    gameRenderer = new GameRenderer({
      canvas,
      quality,
      onContextLost: () => {
        loop.stop();
        showStatus('Grafik bağlantısı kesildi, yeniden kuruluyor...');
      },
      onContextRestored: () => {
        hideStatus();
        post.resize(window.innerWidth, Math.max(1, window.innerHeight));
        loop.start();
      },
    });
  } catch {
    if (fpsBadge) {
      fpsBadge.hidden = true;
    }
    showStatus('Bu tarayıcıda WebGL2 başlatılamadı.');
    return;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(tuning.skyZenith);

  const orbitCamera = new OrbitCameraController(window.innerWidth, window.innerHeight, {
    fov: 45,
    defaultAzimuth: 0.65,
    defaultElevation: 0.42,
    orbitRadius: MOON_ORBIT_RADIUS,
    moonRadius: MOON_RADIUS,
    fitMargin: 0.04,
    minDistance: 20,
  });

  // Oturumlar arasında paylaşılan render kaynakları
  const sky = createSkyDome(quality, tuning.skyZenith, tuning.skyHorizon);
  scene.add(sky.mesh);

  const moonVisual = createMoonVisual(MOON_ORBIT_RADIUS, MOON_RADIUS, tuning.moonColor);
  scene.add(moonVisual.group);

  const post = createPostPipeline(gameRenderer.renderer, scene, orbitCamera.camera, quality);
  post.setBloomIntensity(tuning.bloomIntensity);
  post.resize(window.innerWidth, window.innerHeight);

  // --- HUD ve ilerleme ---
  const progress = createProgress();
  const hud = createHud(uiRoot, {
    onRestart: () => restartLevel(),
    onAgain: () => restartLevel(),
    onNext: () => loadLevel(nextLevelOf(levels, session.level)),
  });
  hud.setDebugOffset(isDebug);

  // --- Oturum yönetimi ---
  let session!: LevelSession;
  let elapsedSec = 0;
  let hasDraggedMoon = false;
  let previewAlpha = 0;
  // Pointer olayından gelen Ay hedefi; sonraki sim tick'inde World'e girdi olarak verilir.
  let pendingMoonTarget: Vec3 | null = null;

  const buildSession = (level: Level): LevelSession =>
    createLevelSession(level, {
      planetRadius: PLANET_RADIUS,
      quality: getQualityPreset(tuning.qualityTier),
      tideScale: tuning.tideScale,
      palette: {
        deepColor: tuning.deepColor,
        shallowColor: tuning.shallowColor,
        foamColor: tuning.foamColor,
        biolumColor: tuning.biolumColor,
        skyHorizonColor: tuning.skyHorizon,
        moonColor: tuning.moonColor,
      },
      depthFalloff: tuning.depthFalloff,
      biolumIntensity: tuning.biolumIntensity,
      shipTuning,
      iconParent: uiRoot,
    });

  const showsHint = (): boolean => session.level.tutorial === 'drag-moon' && !hasDraggedMoon;

  /** HUD'u bölümün başlangıç durumuna getirir (kart kapalı, sayaç sıfır, ipucu). */
  const resetHud = (): void => {
    hud.hideWin();
    input.setMoonDragEnabled(true);
    hud.setLevel(`${session.level.id} · ${session.level.name}`, showsHint());
    updateGoalCounter();
  };

  const goalTarget = (): number => {
    for (const g of session.world.goals.primary) {
      if (g.supported && g.goal.type === 'shipsDocked') return g.goal.count;
    }
    return 0;
  };

  const updateGoalCounter = (): void => {
    let docked = 0;
    for (const ship of session.world.ships) {
      if (ship.state === 'docked') docked += 1;
    }
    hud.setGoal(docked, goalTarget());
  };

  const loadLevel = (level: Level): void => {
    session?.dispose();
    session = buildSession(level);
    scene.add(session.group);
    session.setDepthRingsVisible(showDepthRings);
    pendingMoonTarget = null;
    elapsedSec = 0;
    orbitCamera.reset();
    resetHud();
  };

  const restartLevel = (): void => {
    session.restart();
    pendingMoonTarget = null;
    resetHud();
  };

  const onWon = (): void => {
    const world = session.world;
    const slots = buildStarSlots(world.goals);
    const earned = world.stars ?? 0;
    progress.submit(session.level.id, earned);
    input.setMoonDragEnabled(false);
    hud.showWin({
      levelLabel: `${session.level.id} · ${session.level.name}`,
      slots,
      earnedCount: earned,
    });
  };

  // Girdi: Pointer Events (Ay sürükleme + yörünge kamera + pinch zoom)
  const input = createInputController({
    canvas,
    camera: orbitCamera.camera,
    orbitRadius: MOON_ORBIT_RADIUS,
    moonHitRadius: MOON_HIT_RADIUS,
    callbacks: {
      getMoonWorldPos: () => moonVisual.worldPos,
      getMoonTargetDir: () => session.world.bodies[0]!.target,
      onMoonTarget: (dir) => {
        // Kazanma kartı açıkken Ay sürüklemesi kapalıdır
        if (!hud.isWinVisible) pendingMoonTarget = dir;
      },
      onMoonDragChange: (dragging) => {
        if (dragging && !hasDraggedMoon) {
          hasDraggedMoon = true;
          hud.setHint(false);
        }
      },
      onCameraOrbit: (dx, dy, minDim) => {
        orbitCamera.orbitBy(dx, dy, minDim);
      },
      onCameraZoom: (factor) => {
        orbitCamera.zoomBy(factor);
      },
      onCameraReset: () => {
        orbitCamera.reset();
      },
    },
  });

  loadLevel(firstLevel);

  // Canlı parametre ayarı (lil-gui) yalnızca ?debug parametresiyle ve dinamik import ile yüklenir
  if (isDebug) {
    const applyQualityTier = (tier: QualityTier): void => {
      const preset = getQualityPreset(tier);
      gameRenderer.setQuality(preset);
      session.setQuality(preset);
      sky.setQuality(preset);
      post.setQuality(preset);
      post.resize(window.innerWidth, window.innerHeight);
    };

    void import('../core/debug').then(({ createDebugGui }) => {
      createDebugGui(
        tuning,
        {
          onAmpChange: (amp) => {
            for (const body of session.world.bodies) body.targetAmp = amp;
          },
          onTideScaleChange: (scale) => {
            session.setTideScale(scale);
          },
          onResponseChange: (response) => {
            for (const body of session.world.bodies) body.response = response;
          },
          onDepthFalloffChange: (falloff) => {
            session.ocean.setDepthFalloff(falloff);
          },
          onBiolumIntensityChange: (intensity) => {
            session.ocean.setBiolumIntensity(intensity);
          },
          onBloomIntensityChange: (intensity) => {
            post.setBloomIntensity(intensity);
          },
          onQualityTierChange: applyQualityTier,
          onColorsChange: (state) => {
            scene.background = new THREE.Color(state.skyZenith);
            sky.setColors(state.skyZenith, state.skyHorizon);
            moonVisual.setColor(state.moonColor);
            session.ocean.setPalette({
              deepColor: state.deepColor,
              shallowColor: state.shallowColor,
              foamColor: state.foamColor,
              biolumColor: state.biolumColor,
              skyHorizonColor: state.skyHorizon,
              moonColor: state.moonColor,
            });
          },
          onResetCamera: () => {
            orbitCamera.reset();
          },
          onShowDepthRingsChange: (show) => {
            showDepthRings = show;
            session.setDepthRingsVisible(show);
          },
        },
        { tuning: shipTuning, visual: shipVisual },
      );
    });
  }

  const handleResize = (): void => {
    const width = window.innerWidth;
    const height = Math.max(1, window.innerHeight);
    orbitCamera.resize(width, height);
    gameRenderer.resize(width, height);
    post.resize(width, height);
  };

  window.addEventListener('resize', handleResize);

  const loopCallbacks = {
    onTick: (dt: number): void => {
      elapsedSec += dt;
      const target = pendingMoonTarget;
      pendingMoonTarget = null;
      session.tick(dt, target);
      updateGoalCounter();
      if (session.world.status === 'won' && !hud.isWinVisible) onWon();
    },
    onRender: (alpha: number, frameDt: number): void => {
      orbitCamera.update(frameDt, input.isDraggingCamera);

      // Ay görseli oyuncunun sürüklediği hedef konumu takip ederken,
      // okyanus ve gemiler gecikmeli body.dir yönünü takip eder.
      const moonBody = session.world.bodies[0]!;
      moonVisual.update(
        moonBody.target.x,
        moonBody.target.y,
        moonBody.target.z,
        input.isDraggingMoon,
        orbitCamera.camera.position,
        PLANET_RADIUS + tuning.tideScale * moonBody.amp,
        frameDt,
      );

      const targetPreview = input.isDraggingMoon ? 1 : 0;
      previewAlpha += (targetPreview - previewAlpha) * Math.min(1, frameDt * 10);

      sky.update(elapsedSec, moonVisual.renderDir);
      session.render({
        elapsedSec,
        alpha,
        frameDt,
        moonRenderDir: moonVisual.renderDir,
        previewAlpha,
        camera: orbitCamera.camera,
      });
      post.render();
    },
    ...(fpsBadge
      ? {
          onFps: (fps: number): void => {
            if (fpsBadge) {
              fpsBadge.textContent = `${fps} FPS`;
            }
          },
        }
      : {}),
  };

  const loop = createGameLoop(loopCallbacks);

  if (wantsHooks) {
    const renderer = gameRenderer.renderer;
    window.__gelgit = {
      info: () => ({
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        programs: renderer.info.programs?.length ?? 0,
      }),
      sceneDrawCalls: () => {
        // Post hattı birden çok geçiş çizdiği için yalnızca sahne geçişini ölçeriz.
        renderer.info.autoReset = false;
        renderer.info.reset();
        renderer.render(scene, orbitCamera.camera);
        const calls = renderer.info.render.calls;
        renderer.info.autoReset = true;
        return calls;
      },
      loadLevel: (id) => {
        const level = getLevel(id);
        if (level) loadLevel(level);
      },
      restart: restartLevel,
      setView: (az, el, dist) => orbitCamera.setView(az, el, dist),
      setMoonLon: (lonDeg) => {
        pendingMoonTarget = latLonToDir(0, lonDeg);
      },
      levelId: () => session.level.id,
      worldStatus: () => session.world.status,
      simTime: () => session.world.tick / 60,
      moonLon: () => {
        const t = session.world.bodies[0]!.target;
        return (Math.atan2(t.z, t.x) * 180) / Math.PI;
      },
      orbitScreenPos: (lonDeg) => {
        const p = latLonToDir(0, lonDeg);
        const v = new THREE.Vector3(p.x, p.y, p.z).multiplyScalar(MOON_ORBIT_RADIUS);
        orbitCamera.camera.updateMatrixWorld();
        v.project(orbitCamera.camera);
        return {
          x: ((v.x + 1) / 2) * window.innerWidth,
          y: ((1 - v.y) / 2) * window.innerHeight,
        };
      },
      ships: () =>
        session.world.ships.map((sh) => ({
          state: sh.state,
          lat: (Math.asin(sh.pos.y) * 180) / Math.PI,
          lon: (Math.atan2(sh.pos.z, sh.pos.x) * 180) / Math.PI,
        })),
    };
  }

  loop.start();
}
