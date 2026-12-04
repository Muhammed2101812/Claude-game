precision highp float;

// Tek InstancedMesh ile çizilen gemi/iskele: köşe rengi + elle aydınlatma (Ay yönü + yarım küre).
attribute vec3 aColor;
attribute float aGlow;
attribute float aFlash;

uniform vec3 uMoonDir;

varying vec3 vColor;
varying float vGlow;
varying float vFlash;
varying float vLight;

void main() {
  mat4 m = modelMatrix * instanceMatrix;
  vec4 worldPos = m * vec4(position, 1.0);
  vec3 worldNormal = normalize(mat3(m) * normal);
  vec3 up = normalize(worldPos.xyz);

  float moonDiffuse = max(dot(worldNormal, normalize(uMoonDir)), 0.0);
  float hemi = 0.5 + 0.5 * dot(worldNormal, up);
  vLight = 0.34 + 0.3 * hemi + 0.8 * moonDiffuse;

  vColor = aColor;
  vGlow = aGlow;
  vFlash = aFlash;

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
