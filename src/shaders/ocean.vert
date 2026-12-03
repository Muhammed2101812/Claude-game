precision highp float;

// @include tide

uniform float uPlanetRadius;
uniform float uTideScale;
uniform float uTime;
uniform int uWaveSines;

varying vec3 vUnitDir;
varying vec3 vWorldPos;
varying float vTideHeight;
varying float vTargetHeight;
varying vec3 vTideGrad;
varying float vDhDt;

void main() {
  vec3 unitDir = normalize(position);

  float h = tideHeight(unitDir);
  float targetH = targetTideHeight(unitDir);
  vec3 grad = tideGradient(unitDir);
  float dhdt = tideRate(unitDir);

  float ripple = 0.0;
  if (uWaveSines >= 1) {
    ripple += sin(unitDir.x * 16.0 + unitDir.z * 11.0 + uTime * 1.6) * 0.018;
  }
  if (uWaveSines >= 2) {
    ripple += sin(unitDir.y * 19.0 - unitDir.x * 13.0 + uTime * 1.25) * 0.014;
  }
  if (uWaveSines >= 3) {
    ripple += sin(unitDir.z * 23.0 + unitDir.y * 15.0 - uTime * 1.9) * 0.010;
  }

  float displacedRadius = uPlanetRadius + (h + ripple) * uTideScale;
  vec3 displacedPos = unitDir * displacedRadius;
  vec4 worldPos = modelMatrix * vec4(displacedPos, 1.0);

  vUnitDir = unitDir;
  vWorldPos = worldPos.xyz;
  vTideHeight = h;
  vTargetHeight = targetH;
  vTideGrad = grad;
  vDhDt = dhdt;

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
