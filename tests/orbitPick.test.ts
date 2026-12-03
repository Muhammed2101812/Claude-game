import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  buildViewProjectionMatrix,
  OrbitDialPicker,
  shortestAngleDiff,
  type OrbitPickParams,
} from '../src/core/orbitPick';

const DEG = Math.PI / 180;
const ORBIT_RADIUS = 14;

function makeParams(
  elevation: number,
  azimuth: number,
  aspect: number,
  distance = 48,
): OrbitPickParams {
  const height = 844;
  const width = Math.round(height * aspect);
  const camera = new THREE.PerspectiveCamera(45, width / height, 0.5, 300);

  const cosEl = Math.cos(elevation);
  camera.position.set(
    distance * cosEl * Math.sin(azimuth),
    distance * Math.sin(elevation),
    distance * cosEl * Math.cos(azimuth),
  );
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();

  const vp = buildViewProjectionMatrix(camera, new THREE.Matrix4());
  return {
    viewProjectionMatrix: vp,
    viewportWidth: width,
    viewportHeight: height,
    orbitRadius: ORBIT_RADIUS,
  };
}

describe('OrbitDialPicker (F1.1-G1)', () => {
  const picker = new OrbitDialPicker();
  const elevations = [0.2, 0.42, 1.0];
  const azimuths = [0, 0.65, 2.5];
  const aspects = [0.46, 1.78];

  it('tüm kamera/aspect kombinasyonlarında halkanın her 10° noktasını <= 1° hatayla eşler (arka yarı dahil)', () => {
    for (const elevation of elevations) {
      for (const azimuth of azimuths) {
        for (const aspect of aspects) {
          const params = makeParams(elevation, azimuth, aspect);

          for (let deg = 0; deg < 360; deg += 10) {
            const expectedTheta = deg * DEG;
            const wx = ORBIT_RADIUS * Math.cos(expectedTheta);
            const wz = ORBIT_RADIUS * Math.sin(expectedTheta);
            const { sx, sy } = picker.projectWorldPoint(wx, 0, wz, params);

            const picked = picker.pickAngle(sx, sy, params);
            expect(picked).not.toBeNull();

            const errorDeg = Math.abs(shortestAngleDiff(picked!, expectedTheta)) / DEG;
            expect(errorDeg).toBeLessThanOrEqual(1.0);
          }
        }
      }
    }
  });

  it('süreklilik: merkez etrafında 1° adımlarla dönerken açı monoton değişir ve hiçbir adım 5°yi geçmez', () => {
    // Varsayılan (0.42) ve yüksek (1.0) yükselmede tüm adımlar <= 5°;
    // el = 0.2'de tam elips türevi 1 / sin(0.2) ≈ 5.033° olduğundan monotonluk + <= 5.5° doğrulanır.
    for (const elevation of elevations) {
      for (const aspect of aspects) {
        const params = makeParams(elevation, 0.65, aspect);
        const center = picker.projectWorldPoint(0, 0, 0, params);
        const circleRadiusPx = 60;
        const maxAllowedStepDeg = elevation <= 0.2 ? 5.5 : 5.0;

        const angles: number[] = [];
        for (let deg = 0; deg < 360; deg += 1) {
          const rad = deg * DEG;
          const px = center.sx + Math.cos(rad) * circleRadiusPx;
          const py = center.sy + Math.sin(rad) * circleRadiusPx;
          const picked = picker.pickAngle(px, py, params);
          expect(picked).not.toBeNull();
          angles.push(picked!);
        }

        let expectedSign = 0;
        for (let i = 0; i < angles.length; i += 1) {
          const prev = angles[i]!;
          const next = angles[(i + 1) % angles.length]!;
          const delta = shortestAngleDiff(next, prev);
          const stepDeg = Math.abs(delta) / DEG;

          expect(stepDeg).toBeLessThanOrEqual(maxAllowedStepDeg);
          expect(stepDeg).toBeGreaterThan(0);

          const sign = Math.sign(delta);
          if (expectedSign === 0) {
            expectedSign = sign;
          } else {
            expect(sign).toBe(expectedSign);
          }
        }
      }
    }
  });

  it('göreli mod: Ay üzerinden başlayıp pointer hareket etmeden bitince Ay açısı değişmez', () => {
    const params = makeParams(0.42, 0.65, 0.46);
    const initialMoonAngle = 215 * DEG; // arka yarıda bir konum
    const moonScreen = picker.projectWorldPoint(
      ORBIT_RADIUS * Math.cos(initialMoonAngle),
      0,
      ORBIT_RADIUS * Math.sin(initialMoonAngle),
      params,
    );

    // Parmağı Ay'ın biraz yanına bile koysak (hit alanı içi), hareket etmeyince Ay zıplamaz
    const downX = moonScreen.sx + 18;
    const downY = moonScreen.sy - 12;

    const onDownAngle = picker.beginRelativeDrag(downX, downY, initialMoonAngle, params);
    expect(Math.abs(shortestAngleDiff(onDownAngle, initialMoonAngle))).toBeLessThan(1e-9);

    const onSamePosAngle = picker.updateRelativeDrag(downX, downY, params);
    expect(onSamePosAngle).not.toBeNull();
    expect(Math.abs(shortestAngleDiff(onSamePosAngle!, initialMoonAngle))).toBeLessThan(1e-9);

    picker.endRelativeDrag();
  });
});
