import * as THREE from 'three';
import type { QualityPreset } from '../core/quality';

export interface RendererOptions {
  canvas: HTMLCanvasElement;
  quality: QualityPreset;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  private maxPixelRatio: number;
  private width = 1;
  private height = 1;

  private readonly onContextLostCallback: (() => void) | undefined;
  private readonly onContextRestoredCallback: (() => void) | undefined;

  constructor(options: RendererOptions) {
    this.canvas = options.canvas;
    this.maxPixelRatio = options.quality.maxPixelRatio;
    this.onContextLostCallback = options.onContextLost;
    this.onContextRestoredCallback = options.onContextRestored;

    const context = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      powerPreference: 'high-performance',
    });

    if (!context) {
      throw new Error('WebGL2 desteklenmiyor.');
    }

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      context,
      alpha: false,
      antialias: true,
      powerPreference: 'high-performance',
    });

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    this.resize(window.innerWidth, window.innerHeight);
  }

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.onContextLostCallback?.();
  };

  private readonly handleContextRestored = (): void => {
    this.resize(this.width, this.height);
    this.onContextRestoredCallback?.();
  };

  setQuality(quality: QualityPreset): void {
    this.maxPixelRatio = quality.maxPixelRatio;
    this.resize(this.width, this.height);
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));

    const dpr = Math.min(window.devicePixelRatio || 1, this.maxPixelRatio);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderer.render(scene, camera);
  }

  dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored, false);
    this.renderer.dispose();
  }
}
