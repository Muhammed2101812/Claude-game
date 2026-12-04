import * as THREE from 'three';

/**
 * Yüzeye oturan çerçeve kurucusu: `up` birim normal, `forward` yaklaşık yön (normale dik düzleme
 * izdüşürülür). Y = up, Z = forward, X = Y × Z. Tahsis yapmaz; çağıran nesneleri yeniden kullanır.
 */
export class SurfaceFrame {
  readonly up = new THREE.Vector3();
  readonly fwd = new THREE.Vector3();
  readonly right = new THREE.Vector3();
  readonly east = new THREE.Vector3();
  readonly north = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly scaleVec = new THREE.Vector3();

  /** `up` ve yerel doğu/kuzey eksenlerini birim konumdan kurar. */
  setUp(x: number, y: number, z: number): this {
    this.up.set(x, y, z).normalize();
    this.east.set(0, 1, 0).cross(this.up);
    if (this.east.lengthSq() < 1e-8) this.east.set(0, 0, 1);
    this.east.normalize();
    this.north.crossVectors(this.up, this.east);
    return this;
  }

  /** Yerel (doğu, kuzey) bileşenleriyle yön verir: `fwd = north·n + east·e`, normale dik. */
  setHeadingFromEastNorth(e: number, n: number): this {
    this.fwd.copy(this.north).multiplyScalar(n).addScaledVector(this.east, e);
    this.fwd.addScaledVector(this.up, -this.fwd.dot(this.up));
    if (this.fwd.lengthSq() < 1e-10) this.fwd.copy(this.north);
    this.fwd.normalize();
    return this;
  }

  /** Dünya uzayı yönü (teğete izdüşürülerek) kullanılır. */
  setHeadingFromVector(dx: number, dy: number, dz: number): this {
    this.fwd.set(dx, dy, dz);
    this.fwd.addScaledVector(this.up, -this.fwd.dot(this.up));
    if (this.fwd.lengthSq() < 1e-14) this.fwd.copy(this.north);
    this.fwd.normalize();
    return this;
  }

  /** `radius` uzaklıkta, `scale` ölçekli matris; çerçeve `up` ve `fwd`'den kurulur. */
  compose(out: THREE.Matrix4, scale: number, radius: number, extraUp = 0): THREE.Matrix4 {
    this.right.crossVectors(this.up, this.fwd);
    out.makeBasis(this.right, this.up, this.fwd);
    out.scale(this.scaleVec.setScalar(scale));
    out.setPosition(this.pos.copy(this.up).multiplyScalar(radius + extraUp));
    return out;
  }
}
