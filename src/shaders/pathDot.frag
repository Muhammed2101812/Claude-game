precision highp float;

// Yol noktası (marker.vert ile). vParam: 1 = geçilebilir (kum rengi, dolu nokta),
// 0 = ıslak (çok soluk). Bilgi yalnızca renkle verilmez: ıslak kenarda noktaların çoğu CPU'da
// gizlenir (seyrelir) ve kalanlar küçülür.
uniform vec3 uSandColor;

varying vec2 vLocal;
varying float vParam;
varying float vOpacity;

void main() {
  float r = length(vLocal);
  if (r > 1.0) discard;
  float edge = 1.0 - smoothstep(0.7, 1.0, r);
  float alpha = edge * mix(0.2, 0.95, vParam) * vOpacity;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(uSandColor * mix(0.7, 1.15, vParam), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
