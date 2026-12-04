import * as THREE from 'three';
import { createRng } from '../../core/rng';
import fragmentShader from '../../shaders/shootingStar.frag?raw';
import vertexShader from '../../shaders/shootingStar.vert?raw';

export interface ShootingStar {
  readonly mesh: THREE.Mesh;
  update(frameDt: number, camera: THREE.Camera): void;
  /** Bir sonraki kayan yıldızı hemen başlatır (test ve teşhis). */
  trigger(): void;
  dispose(): void;
}

const SKY_RADIUS = 235;
const TRAIL_LENGTH = 26;
const TRAIL_WIDTH = 0.7;
const DURATION = 1.0;
/** Açısal yol (radyan). */
const SPAN = 0.42;
const MIN_GAP = 14;
const MAX_GAP = 32;

/**
 * Ara sıra gökyüzünde kayan tek bir yıldız: tek bir additive şerit (aktifken 1 draw call, aksi halde 0).
 * Zamanlama kare süresi birikimiyle ve tohumlu üreteçle çalışır; sim'le ilgisi yoktur.
 */
export function createShootingStar(seed = 0x57a2): ShootingStar {
  const rng = createRng(seed);
  const geometry = new THREE.PlaneGeometry(1, 1);
  geometry.translate(-0.5, 0, 0); // baş x = 0, kuyruk x = -1
  const uniforms = { uFade: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'shooting-star';
  mesh.frustumCulled = false;
  mesh.renderOrder = -9;
  mesh.visible = false;
  mesh.scale.set(TRAIL_LENGTH, TRAIL_WIDTH, 1);

  let wait = rng.range(MIN_GAP * 0.4, MAX_GAP * 0.6);
  let t = -1; // < 0: etkin değil
  const start = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const head = new THREE.Vector3();
  const side = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const camRight = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  const camFwd = new THREE.Vector3();
  const yAxis = new THREE.Vector3();
  const basis = new THREE.Matrix4();

  const launch = (camera: THREE.Camera): void => {
    // Başlangıç noktası kameranın görüş alanının üst yarısında; yön ekranda çapraz bir çizgi
    camera.updateMatrixWorld();
    camRight.setFromMatrixColumn(camera.matrixWorld, 0);
    camUp.setFromMatrixColumn(camera.matrixWorld, 1);
    camera.getWorldDirection(camFwd);
    start
      .copy(camFwd)
      .addScaledVector(camRight, rng.range(-0.3, 0.3))
      .addScaledVector(camUp, rng.range(0.12, 0.4))
      .normalize();
    const slope = rng.range(0.15, 0.6);
    const sign = rng.next() < 0.5 ? -1 : 1;
    tangent.copy(camRight).multiplyScalar(sign).addScaledVector(camUp, -slope);
    tangent.addScaledVector(start, -tangent.dot(start)).normalize();
    t = 0;
    mesh.visible = true;
  };

  const place = (u: number): void => {
    // Büyük daire yayında ilerle: head = start·cos + tangent·sin
    const ang = u * SPAN;
    head.copy(start).multiplyScalar(Math.cos(ang)).addScaledVector(tangent, Math.sin(ang));
    radial.copy(head);
    // Hız yönü (başın ilerlediği yön)
    side.copy(start).multiplyScalar(-Math.sin(ang)).addScaledVector(tangent, Math.cos(ang));
    // z = radial (içe/dışa), x = hız, y = x × z ... ortonormal çerçeve
    yAxis.crossVectors(radial, side).normalize();
    basis.makeBasis(side, yAxis, radial);
    mesh.quaternion.setFromRotationMatrix(basis);
    mesh.position.copy(head).multiplyScalar(SKY_RADIUS);
  };

  return {
    mesh,
    update(frameDt: number, camera: THREE.Camera): void {
      if (t < 0) {
        wait -= frameDt;
        if (wait <= 0) launch(camera);
        else return;
      }
      t += frameDt;
      const u = t / DURATION;
      if (u >= 1) {
        t = -1;
        mesh.visible = false;
        wait = rng.range(MIN_GAP, MAX_GAP);
        return;
      }
      place(u);
      uniforms.uFade.value = Math.min(1, u / 0.15) * Math.min(1, (1 - u) / 0.35);
    },
    trigger(): void {
      wait = 0;
    },
    dispose(): void {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
