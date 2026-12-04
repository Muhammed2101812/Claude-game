precision highp float;

// uv.x: 0 kuyruk … 1 baş; uv.y: şerit genişliği. uFade: doğuş/sönüş zarfı.
uniform float uFade;

varying vec2 vUv;

void main() {
  float across = 1.0 - abs(vUv.y - 0.5) * 2.0;
  float a = pow(vUv.x, 3.0) * pow(max(across, 0.0), 1.5) * uFade;
  gl_FragColor = vec4(vec3(0.85, 0.93, 1.0) * 1.6, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
