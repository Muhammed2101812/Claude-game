import * as THREE from 'three';
import type { Vec3 } from '../sim/vec3';

export const DEFAULT_ORBIT_SAMPLES = 180;
const TWO_PI = Math.PI * 2;
const MIN_CENTER_RADIUS_PX = 2;

export interface OrbitPickParams {
  readonly viewProjectionMatrix: THREE.Matrix4;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly orbitRadius: number;
}

export function positiveMod(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus;
}

/** İki açı arasındaki en kısa işaretli farkı (-π, π] aralığında döndürür. */
export function shortestAngleDiff(target: number, source: number): number {
  const diff = positiveMod(target - source + Math.PI, TWO_PI) - Math.PI;
  return diff <= -Math.PI ? diff + TWO_PI : diff;
}

/** Ekvator açısını (rad) birim yön vektörüne dönüştürür: (cos θ, 0, sin θ). */
export function equatorialAngleToDir(theta: number): Vec3 {
  return { x: Math.cos(theta), y: 0, z: Math.sin(theta) };
}

/** Ekvator birim yön vektöründen açıyı (rad) döndürür. */
export function equatorialDirToAngle(dir: Vec3): number {
  return Math.atan2(dir.z, dir.x);
}

/**
 * Kameranın güncel view-projection matrisini önceden ayrılmış `out` matrisine yazar.
 */
export function buildViewProjectionMatrix(camera: THREE.Camera, out: THREE.Matrix4): THREE.Matrix4 {
  camera.updateMatrixWorld();
  return out.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
}

/**
 * Ekvator yörüngesi için "kadran" (dial) tabanlı açı seçici.
 * Tüm geçici vektörler ve örnek dizileri önceden ayrılır; pointer handler içinde tahsis yapmaz.
 */
export class OrbitDialPicker {
  readonly sampleCount: number;
  private readonly stepAngle: number;
  private readonly cosTable: Float64Array;
  private readonly sinTable: Float64Array;
  private readonly psiTable: Float64Array;
  private readonly projVec = new THREE.Vector4();

  private dragOffset = 0;
  private dragActive = false;

  constructor(sampleCount: number = DEFAULT_ORBIT_SAMPLES) {
    this.sampleCount = Math.max(16, Math.floor(sampleCount));
    this.stepAngle = TWO_PI / this.sampleCount;
    this.cosTable = new Float64Array(this.sampleCount);
    this.sinTable = new Float64Array(this.sampleCount);
    this.psiTable = new Float64Array(this.sampleCount);

    for (let i = 0; i < this.sampleCount; i += 1) {
      const theta = i * this.stepAngle;
      this.cosTable[i] = Math.cos(theta);
      this.sinTable[i] = Math.sin(theta);
    }
  }

  private projectToScreen(
    x: number,
    y: number,
    z: number,
    vp: THREE.Matrix4,
    width: number,
    height: number,
  ): { sx: number; sy: number } {
    this.projVec.set(x, y, z, 1).applyMatrix4(vp);
    const invW = this.projVec.w !== 0 ? 1 / this.projVec.w : 1;
    const ndcX = this.projVec.x * invW;
    const ndcY = this.projVec.y * invW;
    return {
      sx: (ndcX * 0.5 + 0.5) * width,
      sy: (-ndcY * 0.5 + 0.5) * height,
    };
  }

  /**
   * Piksel uzayındaki (px, py) konumunu ekvator halkası açısına (θ, rad) eşler.
   * Gezegen merkezine çok yakınsa (< 2px) kararsızlığı önlemek için null döner.
   */
  pickAngle(px: number, py: number, params: OrbitPickParams): number | null {
    const {
      viewProjectionMatrix: vp,
      viewportWidth: width,
      viewportHeight: height,
      orbitRadius,
    } = params;

    // 1. Gezegen merkezinin (0, 0, 0) ekran konumu
    this.projVec.set(0, 0, 0, 1).applyMatrix4(vp);
    const invCenterW = this.projVec.w !== 0 ? 1 / this.projVec.w : 1;
    const cx = (this.projVec.x * invCenterW * 0.5 + 0.5) * width;
    const cy = (-this.projVec.y * invCenterW * 0.5 + 0.5) * height;

    const dpx = px - cx;
    const dpy = py - cy;
    if (dpx * dpx + dpy * dpy < MIN_CENTER_RADIUS_PX * MIN_CENTER_RADIUS_PX) {
      return null;
    }

    const phi = Math.atan2(dpy, dpx);

    // 2. Halkayı N noktada örnekle ve ekran açısı ψ_i dizisini doldur
    const n = this.sampleCount;
    for (let i = 0; i < n; i += 1) {
      const rx = orbitRadius * this.cosTable[i]!;
      const rz = orbitRadius * this.sinTable[i]!;
      this.projVec.set(rx, 0, rz, 1).applyMatrix4(vp);
      const invW = this.projVec.w !== 0 ? 1 / this.projVec.w : 1;
      const sx = (this.projVec.x * invW * 0.5 + 0.5) * width;
      const sy = (-this.projVec.y * invW * 0.5 + 0.5) * height;
      this.psiTable[i] = Math.atan2(sy - cy, sx - cx);
    }

    // 3. φ'yi içeren [ψ_i, ψ_{i+1}] aralığını bul (her iki sarma yönü için güvenli)
    let bestTheta = 0;
    let bestFallbackDist = Infinity;

    for (let i = 0; i < n; i += 1) {
      const psi0 = this.psiTable[i]!;
      const psi1 = this.psiTable[(i + 1) % n]!;
      const segDelta = shortestAngleDiff(psi1, psi0);

      if (Math.abs(segDelta) > 1e-12) {
        if (segDelta > 0) {
          const offset = positiveMod(phi - psi0, TWO_PI);
          if (offset <= segDelta + 1e-9) {
            const t = Math.min(1, Math.max(0, offset / segDelta));
            return positiveMod((i + t) * this.stepAngle, TWO_PI);
          }
        } else {
          const span = -segDelta;
          const offset = positiveMod(psi0 - phi, TWO_PI);
          if (offset <= span + 1e-9) {
            const t = Math.min(1, Math.max(0, offset / span));
            return positiveMod((i + t) * this.stepAngle, TWO_PI);
          }
        }
      }

      const dist = Math.abs(shortestAngleDiff(phi, psi0));
      if (dist < bestFallbackDist) {
        bestFallbackDist = dist;
        bestTheta = i * this.stepAngle;
      }
    }

    return positiveMod(bestTheta, TWO_PI);
  }

  /**
   * Göreli sürükleme başlatır: pointerdown anında offset = θ_ay - θ_pointer kaydeder.
   * İlk dokunuşta Ay zıplamaz.
   */
  beginRelativeDrag(px: number, py: number, moonAngle: number, params: OrbitPickParams): number {
    const pointerAngle = this.pickAngle(px, py, params);
    if (pointerAngle === null) {
      this.dragOffset = 0;
      this.dragActive = false;
      return positiveMod(moonAngle, TWO_PI);
    }
    this.dragOffset = shortestAngleDiff(moonAngle, pointerAngle);
    this.dragActive = true;
    return positiveMod(pointerAngle + this.dragOffset, TWO_PI);
  }

  /**
   * Göreli sürüklemeyi günceller: θ = θ_pointer + offset.
   */
  updateRelativeDrag(px: number, py: number, params: OrbitPickParams): number | null {
    if (!this.dragActive) {
      return null;
    }
    const pointerAngle = this.pickAngle(px, py, params);
    if (pointerAngle === null) {
      return null;
    }
    return positiveMod(pointerAngle + this.dragOffset, TWO_PI);
  }

  endRelativeDrag(): void {
    this.dragActive = false;
    this.dragOffset = 0;
  }

  /** Test ve yardımcı amaçlı: 3B noktayı piksel konumuna projekte eder. */
  projectWorldPoint(
    x: number,
    y: number,
    z: number,
    params: OrbitPickParams,
  ): { sx: number; sy: number } {
    return this.projectToScreen(
      x,
      y,
      z,
      params.viewProjectionMatrix,
      params.viewportWidth,
      params.viewportHeight,
    );
  }
}
