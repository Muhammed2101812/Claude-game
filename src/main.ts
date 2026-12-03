import './ui/styles.css';
import * as THREE from 'three';
import type { PrototypeTuningState } from './core/debug';
import { createInputController } from './core/input';
import { createGameLoop } from './core/loop';
import { DEFAULT_QUALITY_TIER, getQualityPreset, type QualityTier } from './core/quality';
import { OrbitCameraController } from './render/camera';
import { createMoonVisual } from './render/moon/moonVisual';
import { createOceanMesh } from './render/ocean/oceanMesh';
import { createPlanetTerrain } from './render/planet/terrainMesh';
import { createPostPipeline } from './render/post';
import { GameRenderer } from './render/renderer';
import { createSkyDome } from './render/sky/skyDome';
import { createMoonBody, setBodyTarget, stepBodies } from './sim/bodies';
import { createTerrainSampler, PROTOTYPE_TERRAIN } from './sim/terrain';

const PLANET_RADIUS = 10;
const MOON_ORBIT_RADIUS = 14;
const MOON_RADIUS = 1.65;
const MOON_HIT_RADIUS = MOON_RADIUS * 2.8;

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas');
  const uiRoot = document.getElementById('ui-root');

  if (!(canvas instanceof HTMLCanvasElement) || !(uiRoot instanceof HTMLElement)) {
    throw new Error('Oyun kök elemanları bulunamadı.');
  }

  const isDebug = new URLSearchParams(window.location.search).has('debug');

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

  const hintPill = document.createElement('div');
  hintPill.className = 'hint-pill';
  hintPill.textContent = "Ay'ı sürükle";
  uiRoot.appendChild(hintPill);

  const showStatus = (message: string): void => {
    statusBanner.textContent = message;
    statusBanner.hidden = false;
  };

  const hideStatus = (): void => {
    statusBanner.hidden = true;
  };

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
        const w = window.innerWidth;
        const h = Math.max(1, window.innerHeight);
        post.resize(w, h);
        loop.start();
      },
    });
  } catch {
    if (fpsBadge) {
      fpsBadge.hidden = true;
    }
    hintPill.classList.add('is-hidden');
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

  // Simülasyon durumu (saf TypeScript)
  const moonBody = createMoonBody({
    id: 'moon',
    startLonDeg: 35,
    amp: tuning.amp,
    response: tuning.response,
    orbit: 'equatorial',
  });
  const bodies = [moonBody];
  const terrainSampler = createTerrainSampler(PROTOTYPE_TERRAIN);

  // Render katmanı
  const sky = createSkyDome(quality, tuning.skyZenith, tuning.skyHorizon);
  scene.add(sky.mesh);

  const planetTerrain = createPlanetTerrain(terrainSampler, PLANET_RADIUS, tuning.tideScale, 40);
  scene.add(planetTerrain.mesh);

  const ocean = createOceanMesh(
    PLANET_RADIUS,
    tuning.tideScale,
    planetTerrain.depthTexture,
    quality,
    {
      deepColor: tuning.deepColor,
      shallowColor: tuning.shallowColor,
      foamColor: tuning.foamColor,
      biolumColor: tuning.biolumColor,
      skyHorizonColor: tuning.skyHorizon,
      moonColor: tuning.moonColor,
    },
  );
  scene.add(ocean.mesh);

  const moonVisual = createMoonVisual(MOON_ORBIT_RADIUS, MOON_RADIUS, tuning.moonColor);
  scene.add(moonVisual.group);

  const post = createPostPipeline(gameRenderer.renderer, scene, orbitCamera.camera, quality);
  post.setBloomIntensity(tuning.bloomIntensity);
  post.resize(window.innerWidth, window.innerHeight);

  // Girdi: Pointer Events (Ay sürükleme + yörünge kamera + pinch zoom)
  let hasDraggedMoon = false;
  let previewAlpha = 0;

  const input = createInputController({
    canvas,
    camera: orbitCamera.camera,
    orbitRadius: MOON_ORBIT_RADIUS,
    moonHitRadius: MOON_HIT_RADIUS,
    callbacks: {
      getMoonWorldPos: () => moonVisual.worldPos,
      getMoonTargetDir: () => moonBody.target,
      onMoonTarget: (dir) => {
        setBodyTarget(moonBody, dir);
      },
      onMoonDragChange: (dragging) => {
        if (dragging && !hasDraggedMoon) {
          hasDraggedMoon = true;
          hintPill.classList.add('is-hidden');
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

  // Canlı parametre ayarı (lil-gui) yalnızca ?debug parametresiyle ve dinamik import ile yüklenir
  if (isDebug) {
    const applyQualityTier = (tier: QualityTier): void => {
      const preset = getQualityPreset(tier);
      gameRenderer.setQuality(preset);
      ocean.setQuality(preset);
      sky.setQuality(preset);
      post.setQuality(preset);
      post.resize(window.innerWidth, window.innerHeight);
    };

    void import('./core/debug').then(({ createDebugGui }) => {
      createDebugGui(tuning, {
        onAmpChange: (amp) => {
          moonBody.targetAmp = amp;
        },
        onTideScaleChange: (scale) => {
          planetTerrain.updateTideScale(scale);
          ocean.setTideScale(scale);
        },
        onResponseChange: (response) => {
          moonBody.response = response;
        },
        onDepthFalloffChange: (falloff) => {
          ocean.setDepthFalloff(falloff);
        },
        onBiolumIntensityChange: (intensity) => {
          ocean.setBiolumIntensity(intensity);
        },
        onBloomIntensityChange: (intensity) => {
          post.setBloomIntensity(intensity);
        },
        onQualityTierChange: applyQualityTier,
        onColorsChange: (state) => {
          scene.background = new THREE.Color(state.skyZenith);
          sky.setColors(state.skyZenith, state.skyHorizon);
          moonVisual.setColor(state.moonColor);
          ocean.setPalette({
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
      });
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

  let elapsedSec = 0;

  const loopCallbacks = {
    onTick: (dt: number): void => {
      elapsedSec += dt;
      stepBodies(bodies, dt);
    },
    onRender: (_alpha: number, frameDt: number): void => {
      orbitCamera.update(frameDt, input.isDraggingCamera);

      // Ay görseli oyuncunun sürüklediği hedef konumu takip ederken,
      // okyanus gecikmeli moonBody.dir yönünü takip eder.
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
      ocean.sync(bodies, elapsedSec, moonVisual.renderDir, previewAlpha);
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

  loop.start();
}

bootstrap();
