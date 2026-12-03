import './ui/styles.css';
import * as THREE from 'three';
import { createGameLoop } from './core/loop';
import { getQualityPreset } from './core/quality';
import { GameRenderer } from './render/renderer';

const SKY_TOP_HEX = 0x0b1026;

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas');
  const uiRoot = document.getElementById('ui-root');

  if (!(canvas instanceof HTMLCanvasElement) || !(uiRoot instanceof HTMLElement)) {
    throw new Error('Oyun kök elemanları bulunamadı.');
  }

  const fpsBadge = document.createElement('div');
  fpsBadge.className = 'fps-badge';
  fpsBadge.textContent = '-- FPS';
  uiRoot.appendChild(fpsBadge);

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

  const quality = getQualityPreset();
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
        loop.start();
      },
    });
  } catch {
    fpsBadge.hidden = true;
    showStatus('Bu tarayıcıda WebGL2 başlatılamadı.');
    return;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY_TOP_HEX);

  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 200);
  camera.position.set(0, 0, 28);

  const handleResize = (): void => {
    const width = window.innerWidth;
    const height = Math.max(1, window.innerHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    gameRenderer.resize(width, height);
  };

  window.addEventListener('resize', handleResize);

  const loop = createGameLoop({
    onTick: (_dt) => {
      // Faz 1'de simülasyon adımları buraya bağlanacak.
    },
    onRender: () => {
      gameRenderer.render(scene, camera);
    },
    onFps: (fps) => {
      fpsBadge.textContent = `${fps} FPS`;
    },
  });

  loop.start();
}

bootstrap();
