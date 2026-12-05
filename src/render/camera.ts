import * as THREE from 'three';

export interface OrbitCameraOptions {
  fov?: number;
  defaultAzimuth?: number;
  defaultElevation?: number;
  orbitRadius?: number;
  moonRadius?: number;
  fitMargin?: number;
  minDistance?: number;
}

const FIT_SAMPLE_COUNT = 72;

/**
 * Verilen viewport oranı, dikey görüş açısı, yörünge ve Ay yarıçapı için
 * halkanın tüm noktaları ve Ay diski kenar payıyla ekrana sığacak minimum kamera mesafesini hesaplar.
 *
 * `margin`, NDC kenar payıdır (ör. 0.04 => tüm noktalar |ndc| <= 0.96 içinde kalır).
 */
export function computeFitDistance(
  aspect: number,
  fovYDeg: number,
  orbitRadius: number,
  moonRadius: number,
  margin = 0.04,
  elevation = 0.42,
): number {
  const safeAspect = Math.max(0.2, aspect);
  const fovRad = THREE.MathUtils.degToRad(fovYDeg);
  const tanHalfFovY = Math.tan(fovRad * 0.5);
  const tanHalfFovX = tanHalfFovY * safeAspect;
  const maxNdcAllowed = Math.max(0.5, 1 - margin);

  const sinEl = Math.sin(elevation);
  const cosEl = Math.cos(elevation);

  const maxProjectedNdc = (distance: number): number => {
    let maxExtent = 0;
    for (let i = 0; i < FIT_SAMPLE_COUNT; i += 1) {
      const theta = (i / FIT_SAMPLE_COUNT) * Math.PI * 2;
      const vx = orbitRadius * Math.cos(theta);
      const vy = -orbitRadius * Math.sin(theta) * sinEl;
      const depth = distance - orbitRadius * Math.sin(theta) * cosEl;

      if (depth <= moonRadius + 0.1) {
        return Infinity;
      }

      const lx = Math.hypot(vx, depth);
      const ly = Math.hypot(vy, depth);
      const alphaX = Math.atan2(Math.abs(vx), depth) + Math.asin(Math.min(0.999, moonRadius / lx));
      const alphaY = Math.atan2(Math.abs(vy), depth) + Math.asin(Math.min(0.999, moonRadius / ly));

      if (alphaX >= Math.PI * 0.49 || alphaY >= Math.PI * 0.49) {
        return Infinity;
      }

      const ndcX = Math.tan(alphaX) / tanHalfFovX;
      const ndcY = Math.tan(alphaY) / tanHalfFovY;
      if (ndcX > maxExtent) maxExtent = ndcX;
      if (ndcY > maxExtent) maxExtent = ndcY;
    }
    return maxExtent;
  };

  let lo = orbitRadius * cosEl + moonRadius + 1;
  let hi = Math.max(lo * 2, 260);
  while (maxProjectedNdc(hi) > maxNdcAllowed && hi < 2000) {
    hi *= 2;
  }

  for (let iter = 0; iter < 40; iter += 1) {
    const mid = (lo + hi) * 0.5;
    if (maxProjectedNdc(mid) > maxNdcAllowed) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return hi;
}

/**
 * Gezegen etrafında ataletli yörünge kamera ve pinch/tekerlek zoom denetleyicisi.
 * Başlangıçta ve ekran boyutu/yönü değiştiğinde halkanın tamamını ve Ay yarıçapını
 * ekrana sığdıracak mesafeyi `computeFitDistance` ile hesaplar.
 */
export class OrbitCameraController {
  readonly camera: THREE.PerspectiveCamera;

  private readonly fov: number;
  private readonly defaultAzimuth: number;
  private readonly defaultElevation: number;
  private readonly orbitRadius: number;
  private readonly moonRadius: number;
  private readonly fitMargin: number;
  private readonly minDistance: number;

  private fitDistance: number;
  private maxDistance: number;

  private azimuth: number;
  private elevation: number;
  private distance: number;

  private targetAzimuth: number;
  private targetElevation: number;
  private targetDistance: number;

  private velAzimuth = 0;
  private velElevation = 0;
  private isResetting = false;
  /** Sıfırlama/odaklanma yumuşatma hızı (1/sn); odaklanma daha yavaştır. */
  private moveRate = 7;
  /** Kendiliğinden dönüş hızı (rad/sn); ana ekran arka planı için. 0 = kapalı. */
  autoRotate = 0;
  /** Azaltılmış hareket: sürükleme bırakılınca kamera süzülmez (atalet yok). */
  reducedMotion = false;

  private readonly minElevation = 0.2;
  private readonly maxElevation = 1.25;

  constructor(width: number, height: number, options: OrbitCameraOptions = {}) {
    const aspect = width / Math.max(1, height);
    this.fov = options.fov ?? 45;
    this.camera = new THREE.PerspectiveCamera(this.fov, aspect, 0.5, 600);

    this.defaultAzimuth = options.defaultAzimuth ?? 0.65;
    this.defaultElevation = options.defaultElevation ?? 0.42;
    this.orbitRadius = options.orbitRadius ?? 14;
    this.moonRadius = options.moonRadius ?? 1.65;
    this.fitMargin = options.fitMargin ?? 0.04;
    this.minDistance = options.minDistance ?? 20;

    this.fitDistance = computeFitDistance(
      aspect,
      this.fov,
      this.orbitRadius,
      this.moonRadius,
      this.fitMargin,
      this.defaultElevation,
    );
    this.maxDistance = Math.max(this.fitDistance * 1.5, this.minDistance + 10);

    this.azimuth = this.defaultAzimuth;
    this.elevation = this.defaultElevation;
    this.distance = this.fitDistance;

    this.targetAzimuth = this.azimuth;
    this.targetElevation = this.elevation;
    this.targetDistance = this.fitDistance;

    this.applyTransform();
  }

  get currentFitDistance(): number {
    return this.fitDistance;
  }

  get currentMaxDistance(): number {
    return this.maxDistance;
  }

  get currentDistance(): number {
    return this.distance;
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
    if (this.reducedMotion) {
      this.velAzimuth = 0;
      this.velElevation = 0;
      return;
    }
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

  /** Görünümü doğrudan ayarlar (mesafe sınırları atlanır); duman testi ve yakın çekim içindir. */
  setView(azimuth: number, elevation: number, distance: number): void {
    this.isResetting = false;
    this.velAzimuth = 0;
    this.velElevation = 0;
    this.azimuth = this.targetAzimuth = azimuth;
    this.elevation = this.targetElevation = elevation;
    this.distance = this.targetDistance = distance;
    this.applyTransform();
  }

  /** Çift dokunmada varsayılan açı ve fit mesafesine yumuşak dönüş. */
  reset(): void {
    this.isResetting = true;
    this.moveRate = 7;
    this.velAzimuth = 0;
    this.velElevation = 0;
    this.targetAzimuth = this.defaultAzimuth;
    this.targetElevation = this.defaultElevation;
    this.targetDistance = this.fitDistance;
  }

  /**
   * Yüzeydeki bir noktaya (birim yön) yumuşakça yaklaşır: kamera o noktaya bakan bir yöne süzülür ve
   * mesafe `zoom` (< 1) çarpanıyla kısalır. Bölüm sonu sahnesinde değişikliği göstermek içindir;
   * `reset()` ya da kullanıcı hareketi bunu bırakır.
   */
  focusOn(dir: { x: number; y: number; z: number }, zoom = 0.62): void {
    const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
    const az = Math.atan2(dir.x, dir.z);
    // Mevcut açıya en yakın eşdeğer azimut: kamera uzun yoldan dönmesin
    const turns = Math.round((this.azimuth - az) / (Math.PI * 2));
    this.targetAzimuth = az + turns * Math.PI * 2;
    this.targetElevation = THREE.MathUtils.clamp(
      Math.asin(THREE.MathUtils.clamp(dir.y / len, -1, 1)),
      this.minElevation,
      this.maxElevation,
    );
    this.targetDistance = THREE.MathUtils.clamp(
      this.fitDistance * zoom,
      this.minDistance,
      this.maxDistance,
    );
    this.isResetting = true;
    this.moveRate = 3.2;
    this.velAzimuth = 0;
    this.velElevation = 0;
  }

  resize(width: number, height: number): void {
    const aspect = width / Math.max(1, height);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    const prevFit = this.fitDistance;
    const zoomRatio = prevFit > 0 ? this.targetDistance / prevFit : 1;

    this.fitDistance = computeFitDistance(
      aspect,
      this.fov,
      this.orbitRadius,
      this.moonRadius,
      this.fitMargin,
      this.defaultElevation,
    );
    this.maxDistance = Math.max(this.fitDistance * 1.5, this.minDistance + 10);
    this.targetDistance = THREE.MathUtils.clamp(
      this.fitDistance * zoomRatio,
      this.minDistance,
      this.maxDistance,
    );
    this.distance = THREE.MathUtils.clamp(this.distance, this.minDistance, this.maxDistance);
    this.applyTransform();
  }

  update(dt: number, isUserDragging: boolean): void {
    const safeDt = Math.min(dt, 0.05);

    if (this.isResetting) {
      const k = 1 - Math.exp(-this.moveRate * safeDt);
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

    if (this.autoRotate !== 0 && !isUserDragging) this.azimuth += this.autoRotate * safeDt;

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
