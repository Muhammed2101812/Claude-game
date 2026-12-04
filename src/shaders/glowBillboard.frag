precision highp float;

// Yumuşak, additive radyal parıltı (HDR; bloom eşiğini aşar).
uniform vec3 uColor;
uniform float uBoost;

varying vec2 vUv;
varying float vOpacity;

void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  float core = 1.0 - smoothstep(0.0, 0.35, r);
  float halo = pow(1.0 - r, 2.2);
  float a = (core * 0.9 + halo * 0.55) * vOpacity;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor * uBoost * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
