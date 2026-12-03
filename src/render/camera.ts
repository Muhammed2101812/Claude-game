import * as THREE from 'three';

export interface OrbitCameraOptions {
  fov?: number;
  defaultAzimuth?: number;
  defaultElevation?: number;
  baseDistance?: number;
  minDistance?: number;
  maxDistance?: number;
}

/**
 * Gezegen etrafında ataletli yörünge kamera ve pinch/tekerlek zoom denetleyicisi.
 * Dikey mobil ekranlarda (aspect < 1) gezegen + Ay yörüngesini kadraja sığdırmak için
 * başlangıç mesafesini otomatik uyarlar.
 */
export class OrbitCameraController {
  readonly camera: THREE.PerspectiveCamera;

  private readonly defaultAzimuth: number;
  private readonly defaultElevation: number;
  private readonly baseDistance: number;
  private readonly minDistance: number;
  private readonly maxDistance: number;

  private azimuth: number;
  private elevation: number;
  private distance: number;

  private targetAzimuth: number;
  private targetElevation: number;
  private targetDistance: number;

  private velAzimuth = 0;
  private velElevation = 0;
  private isResetting = false;

  private readonly minElevation = -1.25;
  private readonly maxElevation = 1.25;

  constructor(width: number, height: number, options: OrbitCameraOptions = {}) {
    const aspect = width / Math.max(1, height);
    this.camera = new THREE.PerspectiveCamera(options.fov ?? 45, aspect, 0.5, 300);

    this.defaultAzimuth = options.defaultAzimuth ?? 0.55;
    this.defaultElevation = options.defaultElevation ?? 0.42;
    this.baseDistance = options.baseDistance ?? 36;
    this.minDistance = options.minDistance ?? 20;
    this.maxDistance = options.maxDistance ?? 78;

    const initialDist = this.computeResponsiveDistance(aspect);
    this.azimuth = this.defaultAzimuth;
    this.elevation = this.defaultElevation;
    this.distance = initialDist;

    this.targetAzimuth = this.azimuth;
    this.targetElevation = this.elevation;
    this.targetDistance = initialDist;

    this.applyTransform();
  }

  private computeResponsiveDistance(aspect: number): number {
    // Dikey telefonda (ör. aspect = 0.48) tüm yörünge halkasının sığması için mesafeyi ölçekle
    const portraitScale = aspect < 1 ? Math.min(1.92, 1.06 / Math.max(aspect, 0.48)) : 1;
    return THREE.MathUtils.clamp(
      this.baseDistance * portraitScale,
      this.minDistance,
      this.maxDistance,
    );
  }

  /** Sürükleme hareketi (piksel cinsinden delta). */
  orbitBy(deltaX: number, deltaY: number, viewportMinDim: number): void {
    this.isResetting = false;
    const scale = (Math.PI * 1.15) / Math.max(viewportMinDim, 320);
    const dAz = -deltaX * scale;
    const dEl = deltaY * scale;

    this.azimuth += dAz;
    this.elevation = THREE.MathUtils.clamp(
      this.elevation + dEl,
      this.minElevation,
      this.maxElevation,
    );

    // Atalet hızını yumuşatarak kaydet
    this.velAzimuth = THREE.MathUtils.lerp(this.velAzimuth, dAz * 60, 0.45);
    this.velElevation = THREE.MathUtils.lerp(this.velElevation, dEl * 60, 0.45);
  }

  /** Zoom çarpanı (> 1 uzaklaştırır, < 1 yakınlaştırır). */
  zoomBy(factor: number): void {
    this.isResetting = false;
    this.targetDistance = THREE.MathUtils.clamp(
      this.targetDistance * factor,
      this.minDistance,
      this.maxDistance,
    );
  }

  /** Çift dokunmada varsayılan açı ve mesafeye yumuşak dönüş. */
  reset(): void {
    this.isResetting = true;
    this.velAzimuth = 0;
    this.velElevation = 0;
    this.targetAzimuth = this.defaultAzimuth;
    this.targetElevation = this.defaultElevation;
    this.targetDistance = this.computeResponsiveDistance(this.camera.aspect);
  }

  resize(width: number, height: number): void {
    const aspect = width / Math.max(1, height);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, isUserDragging: boolean): void {
    const safeDt = Math.min(dt, 0.05);

    if (this.isResetting) {
      const k = 1 - Math.exp(-7 * safeDt);
      this.azimuth = THREE.MathUtils.lerp(this.azimuth, this.targetAzimuth, k);
      this.elevation = THREE.MathUtils.lerp(this.elevation, this.targetElevation, k);
      if (
        Math.abs(this.azimuth - this.targetAzimuth) < 0.002 &&
        Math.abs(this.elevation - this.targetElevation) < 0.002
      ) {
        this.isResetting = false;
      }
    } else if (!isUserDragging) {
      this.azimuth += this.velAzimuth * safeDt;
      this.elevation = THREE.MathUtils.clamp(
        this.elevation + this.velElevation * safeDt,
        this.minElevation,
        this.maxElevation,
      );
      const damp = Math.exp(-5.5 * safeDt);
      this.velAzimuth *= damp;
      this.velElevation *= damp;
    }

    const zoomLerp = 1 - Math.exp(-10 * safeDt);
    this.distance = THREE.MathUtils.lerp(this.distance, this.targetDistance, zoomLerp);

    this.applyTransform();
  }

  private applyTransform(): void {
    const cosEl = Math.cos(this.elevation);
    const x = this.distance * cosEl * Math.sin(this.azimuth);
    const y = this.distance * Math.sin(this.elevation);
    const z = this.distance * cosEl * Math.cos(this.azimuth);

    this.camera.position.set(x, y, z);
    this.camera.lookAt(0, 0, 0);
  }
}
