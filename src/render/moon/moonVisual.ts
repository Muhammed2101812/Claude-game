import * as THREE from 'three';

export const GHOST_MAX_OPACITY = 0.35;
export const GHOST_FADE_DURATION = 0.15;

export interface MoonVisual {
  readonly group: THREE.Group;
  readonly moonMesh: THREE.Mesh;
  readonly ghostMesh: THREE.Mesh;
  readonly orbitRadius: number;
  readonly moonRadius: number;
  readonly worldPos: THREE.Vector3;
  readonly renderDir: THREE.Vector3;
  update(
    targetDirX: number,
    targetDirY: number,
    targetDirZ: number,
    dragging: boolean,
    cameraPos: THREE.Vector3,
    occluderRadius: number,
    dt: number,
  ): void;
  setColor(hex: string): void;
  dispose(): void;
}

/**
 * Kameradan Ay'a giden doğru parçasının orijindeki gezegen küresini (yarıçap = occluderRadius)
 * kesip kesmediğini CPU'da tek ışın-küre testiyle hesaplar. Tahsis yapmaz.
 */
export function isMoonOccluded(
  cameraPos: { readonly x: number; readonly y: number; readonly z: number },
  moonPos: { readonly x: number; readonly y: number; readonly z: number },
  occluderRadius: number,
): boolean {
  const dx = moonPos.x - cameraPos.x;
  const dy = moonPos.y - cameraPos.y;
  const dz = moonPos.z - cameraPos.z;
  const lenSq = dx * dx + dy * dy + dz * dz;
  if (lenSq <= 1e-10) {
    return false;
  }

  // En yakın nokta parametresi t ∈ [0, 1]
  let t = -(cameraPos.x * dx + cameraPos.y * dy + cameraPos.z * dz) / lenSq;
  if (t <= 0) {
    t = 0;
  } else if (t >= 1) {
    t = 1;
  }

  const cx = cameraPos.x + t * dx;
  const cy = cameraPos.y + t * dy;
  const cz = cameraPos.z + t * dz;
  const distSq = cx * cx + cy * cy + cz * cz;

  return distSq < occluderRadius * occluderRadius;
}

/** Hayalet opaklık geçiş faktörünü [0, 1] aralığında ~0.15 sn'de yumuşakça ilerletir. */
export function stepGhostFade(current: number, occluded: boolean, dt: number): number {
  const safeDt = Math.max(0, dt);
  const step = safeDt / GHOST_FADE_DURATION;
  if (occluded) {
    return Math.min(1, current + step);
  }
  return Math.max(0, current - step);
}

const MOON_VERT = /* glsl */ `
precision highp float;
varying vec3 vNormalDir;
varying vec3 vWorldPos;
varying vec3 vLocalPos;

void main() {
  vLocalPos = normalize(position);
  vNormalDir = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const MOON_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uMoonColor;
uniform float uDragBoost;

varying vec3 vNormalDir;
varying vec3 vWorldPos;
varying vec3 vLocalPos;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3D(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);

  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);
  return mix(nxy0, nxy1, f.z);
}

void main() {
  vec3 p = normalize(vLocalPos);
  vec3 N = normalize(vNormalDir);
  vec3 V = normalize(cameraPosition - vWorldPos);

  // Stilize ay denizleri (maria) ve çok ölçekli krater kontrastı
  float maria = noise3D(p * 2.5 + vec3(0.4, -0.7, 1.1));
  float cratersBig = noise3D(p * 6.2 + vec3(-1.3, 0.9, 0.5));
  float cratersFine = noise3D(p * 13.5 + vec3(2.1, -1.6, -0.8));

  float mariaShade = mix(0.46, 0.96, smoothstep(0.28, 0.74, maria));
  float craterBowl = smoothstep(0.58, 0.82, cratersBig) * 0.30
                   + smoothstep(0.62, 0.86, cratersFine) * 0.14;
  float surfaceShade = clamp(mariaShade - craterBowl, 0.28, 1.0);

  // Hafif 3B küre hacmi (düz disk hissini kırar)
  float ndotv = clamp(dot(N, V), 0.0, 1.0);
  float sphereForm = 0.76 + 0.24 * pow(ndotv, 0.65);

  // Gövdeyi ACES altında kraterler ve sıcak ton seçilecek seviyede tut (~0.78),
  // bloom'u ağırlıklı olarak kenar parıltısı (rim) ve hale sprite'ı beslesin.
  vec3 mariaTint = mix(vec3(0.86, 0.76, 0.62), vec3(1.0, 0.98, 0.94), smoothstep(0.35, 0.75, maria));
  float bodyLevel = 0.80 + uDragBoost * 0.24;
  float rim = pow(1.0 - ndotv, 2.7);
  vec3 bodyCol = uMoonColor * mariaTint * surfaceShade * sphereForm * bodyLevel;
  vec3 rimGlow = uMoonColor * rim * (1.28 + uDragBoost * 0.48);

  gl_FragColor = vec4(bodyCol + rimGlow, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function createGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 244, 214, 0.75)');
    grad.addColorStop(0.22, 'rgba(255, 244, 214, 0.30)');
    grad.addColorStop(0.48, 'rgba(200, 220, 248, 0.09)');
    grad.addColorStop(0.75, 'rgba(180, 205, 245, 0.02)');
    grad.addColorStop(1.0, 'rgba(180, 205, 245, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createMoonVisual(
  orbitRadius: number,
  moonRadius: number,
  moonColorHex = '#FFF4D6',
): MoonVisual {
  const group = new THREE.Group();
  group.name = 'moon-system';

  const moonUniforms = {
    uMoonColor: { value: new THREE.Color(moonColorHex) },
    uDragBoost: { value: 0 },
  };

  const moonGeo = new THREE.SphereGeometry(moonRadius, 32, 24);
  const moonMat = new THREE.ShaderMaterial({
    vertexShader: MOON_VERT,
    fragmentShader: MOON_FRAG,
    uniforms: moonUniforms,
  });

  const moonMesh = new THREE.Mesh(moonGeo, moonMat);
  moonMesh.name = 'moon-body';
  group.add(moonMesh);

  // Ay gezegenin arkasında örtülüyken aynı geometriyi kullanan soluk hayalet mesh
  const ghostMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(moonColorHex),
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
    toneMapped: true,
  });
  const ghostMesh = new THREE.Mesh(moonGeo, ghostMat);
  ghostMesh.name = 'moon-ghost';
  ghostMesh.renderOrder = 20;
  ghostMesh.visible = false;
  moonMesh.add(ghostMesh);

  // Ay etrafında yumuşak parıltı halesi
  const glowTex = createGlowTexture();
  const glowMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: new THREE.Color(moonColorHex),
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glowSprite = new THREE.Sprite(glowMat);
  glowSprite.scale.setScalar(moonRadius * 4.4);
  moonMesh.add(glowSprite);

  // İnce ekvator yörünge halkası (Ay'ın sürüklenebilir yolunu sezdirir)
  const ringGeo = new THREE.TorusGeometry(orbitRadius, 0.038, 8, 128);
  ringGeo.rotateX(Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xc8dcf0),
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const orbitRing = new THREE.Mesh(ringGeo, ringMat);
  orbitRing.name = 'moon-orbit-ring';
  group.add(orbitRing);

  // Ay'dan gezegene gelen yönlü ışık + okyanusla tutarlı soğuk gece taban ışığı
  const moonLight = new THREE.DirectionalLight(new THREE.Color(moonColorHex), 1.75);
  group.add(moonLight);

  const ambientLight = new THREE.AmbientLight(0x9eb8de, 2.1);
  group.add(ambientLight);

  const hemiLight = new THREE.HemisphereLight(0xb5cbf0, 0x637da8, 1.55);
  group.add(hemiLight);

  const worldPos = new THREE.Vector3(orbitRadius, 0, 0);
  const renderDir = new THREE.Vector3(1, 0, 0);
  let dragBlend = 0;
  let ghostFade = 0;

  return {
    group,
    moonMesh,
    ghostMesh,
    orbitRadius,
    moonRadius,
    worldPos,
    renderDir,
    update(
      targetDirX: number,
      targetDirY: number,
      targetDirZ: number,
      dragging: boolean,
      cameraPos: THREE.Vector3,
      occluderRadius: number,
      dt: number,
    ): void {
      renderDir.set(targetDirX, targetDirY, targetDirZ).normalize();
      worldPos.copy(renderDir).multiplyScalar(orbitRadius);

      moonMesh.position.copy(worldPos);
      moonLight.position.copy(worldPos);

      dragBlend += ((dragging ? 1 : 0) - dragBlend) * 0.2;
      moonUniforms.uDragBoost.value = dragBlend;
      glowSprite.scale.setScalar(moonRadius * (4.4 + dragBlend * 0.85));
      ringMat.opacity = 0.2 + dragBlend * 0.28;

      const occluded = isMoonOccluded(cameraPos, worldPos, occluderRadius);
      ghostFade = stepGhostFade(ghostFade, occluded, dt);
      const smooth = ghostFade * ghostFade * (3 - 2 * ghostFade);
      ghostMat.opacity = smooth * GHOST_MAX_OPACITY;
      ghostMesh.visible = ghostFade > 0.001;
    },
    setColor(hex: string): void {
      moonUniforms.uMoonColor.value.set(hex);
      ghostMat.color.set(hex);
      glowMat.color.set(hex);
      moonLight.color.set(hex);
    },
    dispose(): void {
      moonGeo.dispose();
      moonMat.dispose();
      ghostMat.dispose();
      glowTex.dispose();
      glowMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
    },
  };
}
