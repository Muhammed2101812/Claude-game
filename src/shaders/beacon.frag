precision highp float;

// Soluk, additive ışık sütunu; tepeye doğru söner. vParam = liman doluluğu (soğuk beyaz → amber).
uniform float uTime;

varying float vH;
varying float vParam;

void main() {
  float fade = pow(1.0 - vH, 1.6);
  float shimmer = 0.85 + 0.15 * sin(uTime * 1.6 + vH * 9.0);
  float a = fade * 0.42 * shimmer;
  vec3 color = mix(vec3(0.62, 0.93, 1.0), vec3(1.0, 0.71, 0.28), vParam);
  gl_FragColor = vec4(color * (1.0 + 0.8 * fade), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
