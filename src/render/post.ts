import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
} from 'postprocessing';
import * as THREE from 'three';
import type { QualityPreset } from '../core/quality';

export interface PostPipeline {
  render(): void;
  resize(width: number, height: number): void;
  setQuality(quality: QualityPreset): void;
  setBloomIntensity(intensity: number): void;
  dispose(): void;
}

/**
 * pmndrs postprocessing ile yarım çözünürlüklü seçici Bloom + ACES Filmic tone mapping hattı.
 * Düşük kalite kademesinde (bloom: 'off') doğrudan WebGLRenderer.render() çağrılır;
 * her iki yolda da ACES Filmic + sRGB dönüşümü tam olarak bir kez uygulanır.
 */
export function createPostPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  initialQuality: QualityPreset,
): PostPipeline {
  let quality = initialQuality;
  let bloomIntensity = 0.68;

  const composer = new EffectComposer(renderer, {
    frameBufferType: THREE.HalfFloatType,
  });

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomEffect = new BloomEffect({
    mipmapBlur: true,
    luminanceThreshold: 0.9,
    luminanceSmoothing: 0.25,
    intensity: bloomIntensity,
    radius: quality.bloom === 'half-wide' ? 0.72 : 0.56,
    resolutionScale: 0.5,
  });

  const toneMappingEffect = new ToneMappingEffect({
    mode: ToneMappingMode.ACES_FILMIC,
  });

  const effectPass = new EffectPass(camera, bloomEffect, toneMappingEffect);
  composer.addPass(effectPass);

  const applyQuality = (q: QualityPreset): void => {
    quality = q;
    bloomEffect.mipmapBlurPass.radius = q.bloom === 'half-wide' ? 0.72 : 0.56;
  };

  applyQuality(initialQuality);

  return {
    render(): void {
      if (quality.bloom === 'off' || bloomIntensity <= 0.001) {
        renderer.render(scene, camera);
      } else {
        composer.render();
      }
    },
    resize(width: number, height: number): void {
      composer.setSize(width, height, false);
    },
    setQuality(nextQuality: QualityPreset): void {
      applyQuality(nextQuality);
    },
    setBloomIntensity(intensity: number): void {
      bloomIntensity = Math.max(0, intensity);
      bloomEffect.intensity = bloomIntensity;
    },
    dispose(): void {
      composer.dispose();
    },
  };
}
