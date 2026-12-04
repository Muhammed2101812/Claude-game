precision highp float;

// Biyolüminesans parçacıkları: aLife 0…1 (yaş oranı), < 0 = ölü (çizilmez).
attribute float aLife;

uniform float uSize;
uniform float uScale;

varying float vLife;

void main() {
  vLife = aLife;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float grow = 0.55 + 0.45 * sin(clamp(aLife, 0.0, 1.0) * 3.14159265);
  gl_PointSize = aLife < 0.0 ? 0.0 : max(1.5, uSize * uScale * grow / max(0.001, -mv.z));
  if (aLife < 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
