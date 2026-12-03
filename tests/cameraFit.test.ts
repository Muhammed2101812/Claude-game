import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { computeFitDistance, OrbitCameraController } from '../src/render/camera';

const PLANET_RADIUS = 10;
const ORBIT_RADIUS = 14;
const MOON_RADIUS = 1.65;
const FOV = 45;
const DEFAULT_ELEVATION = 0.42;

const VIEWPORTS: ReadonlyArray<readonly [number, number]> = [
  [360, 740],
  [390, 844],
  [412, 915],
  [768, 1024],
  [1366, 768],
  [1920, 1080],
];

describe('computeFitDistance & OrbitCameraController (F1.1-G2)', () => {
  it('tüm hedef viewportlarda halkanın tüm noktaları ve Ay yarıçapı ekran içinde kalır (her kenarda >= %3 pay)', () => {
    const tmp = new THREE.Vector3();
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    const center = new THREE.Vector3();

    for (const [width, height] of VIEWPORTS) {
      const controller = new OrbitCameraController(width, height, {
        fov: FOV,
        defaultAzimuth: 0.65,
        defaultElevation: DEFAULT_ELEVATION,
        orbitRadius: ORBIT_RADIUS,
        moonRadius: MOON_RADIUS,
        fitMargin: 0.04,
      });

      const camera = controller.camera;
      camera.updateMatrixWorld();

      // Kameranın ekran düzlemindeki sağ ve yukarı birim eksenleri
      right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
      up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();

      // maxDistance >= 1.5 * fitDistance
      expect(controller.currentMaxDistance).toBeGreaterThanOrEqual(
        controller.currentFitDistance * 1.5 - 1e-6,
      );

      for (let i = 0; i < 72; i += 1) {
        const theta = (i / 72) * Math.PI * 2;
        center.set(ORBIT_RADIUS * Math.cos(theta), 0, ORBIT_RADIUS * Math.sin(theta));

        // Halka merkezi ve Ay küresinin ekran düzlemindeki 4 uç noktası
        const offsets = [
          [0, 0],
          [MOON_RADIUS, 0],
          [-MOON_RADIUS, 0],
          [0, MOON_RADIUS],
          [0, -MOON_RADIUS],
        ] as const;

        for (const [ox, oy] of offsets) {
          tmp.copy(center).addScaledVector(right, ox).addScaledVector(up, oy).project(camera);
          // Her kenarda >= %3 NDC payı (|ndc| <= 0.97)
          expect(Math.abs(tmp.x)).toBeLessThanOrEqual(0.97);
          expect(Math.abs(tmp.y)).toBeLessThanOrEqual(0.97);
        }
      }
    }
  });

  it('dikey viewportlarda gezegen çapı ekran genişliğinin >= %60ı kadar yer kaplar', () => {
    const right = new THREE.Vector3();
    const pLeft = new THREE.Vector3();
    const pRight = new THREE.Vector3();

    for (const [width, height] of VIEWPORTS) {
      if (width >= height) {
        continue;
      }

      const controller = new OrbitCameraController(width, height, {
        fov: FOV,
        defaultAzimuth: 0.65,
        defaultElevation: DEFAULT_ELEVATION,
        orbitRadius: ORBIT_RADIUS,
        moonRadius: MOON_RADIUS,
        fitMargin: 0.04,
      });

      const camera = controller.camera;
      camera.updateMatrixWorld();
      right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();

      // Kürenin gerçek perspektif silüet teğet noktaları:
      // merkeze göre kameraya R^2/d kadar kayar, yarıçapı R * sqrt(1 - (R/d)^2) olur.
      const camDir = camera.position.clone().normalize();
      const d = camera.position.length();
      const shift = (PLANET_RADIUS * PLANET_RADIUS) / d;
      const silRadius = PLANET_RADIUS * Math.sqrt(1 - (PLANET_RADIUS / d) ** 2);

      pLeft.copy(camDir).multiplyScalar(shift).addScaledVector(right, -silRadius).project(camera);
      pRight.copy(camDir).multiplyScalar(shift).addScaledVector(right, silRadius).project(camera);

      // NDC [-1, 1] toplam genişlik 2 olduğundan oran = (xRight - xLeft) / 2
      const planetWidthRatio = Math.abs(pRight.x - pLeft.x) / 2;
      expect(planetWidthRatio).toBeGreaterThanOrEqual(0.6);
    }
  });

  it('resize ve çift dokunma sıfırlaması yeni fit mesafesine döner', () => {
    const controller = new OrbitCameraController(390, 844, {
      fov: FOV,
      defaultAzimuth: 0.65,
      defaultElevation: DEFAULT_ELEVATION,
      orbitRadius: ORBIT_RADIUS,
      moonRadius: MOON_RADIUS,
      fitMargin: 0.04,
    });

    const portraitFit = computeFitDistance(390 / 844, FOV, ORBIT_RADIUS, MOON_RADIUS, 0.04);
    expect(controller.currentFitDistance).toBeCloseTo(portraitFit, 5);

    // Kullanıcı yakınlaştırsın
    controller.zoomBy(0.6);
    for (let i = 0; i < 120; i += 1) {
      controller.update(1 / 60, false);
    }
    expect(controller.currentDistance).toBeLessThan(portraitFit * 0.75);

    // Çift dokunmayla sıfırlayınca fit mesafesine geri dönmeli
    controller.reset();
    for (let i = 0; i < 180; i += 1) {
      controller.update(1 / 60, false);
    }
    expect(controller.currentDistance).toBeCloseTo(portraitFit, 1);

    // Cihaz yataya döndürülünce fit mesafesi yeniden hesaplanmalı
    controller.resize(844, 390);
    const landscapeFit = computeFitDistance(844 / 390, FOV, ORBIT_RADIUS, MOON_RADIUS, 0.04);
    expect(controller.currentFitDistance).toBeCloseTo(landscapeFit, 5);
    expect(controller.currentMaxDistance).toBeGreaterThanOrEqual(landscapeFit * 1.5 - 1e-6);

    controller.reset();
    for (let i = 0; i < 180; i += 1) {
      controller.update(1 / 60, false);
    }
    expect(controller.currentDistance).toBeCloseTo(landscapeFit, 1);
  });
});
