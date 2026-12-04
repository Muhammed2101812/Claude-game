precision highp float;

// Liman hedef dairesi. vParam = doluluk (0 boş … 1 yanaşmış).
// Boş: soluk, nabız gibi atan ince halka. Yanaşmış: sabit, sıcak amber dolu disk + halka
// (şekil farkı: boş = yalnızca çizgi, dolu = dolgulu).
uniform float uTime;

varying vec2 vLocal;
varying float vParam;
varying float vOpacity;

void main() {
  float r = length(vLocal);
  if (r > 1.0) discard;

  float pulse = 0.5 + 0.5 * sin(uTime * 2.4);
  float ringWidth = 0.09;
  float ring = smoothstep(1.0 - ringWidth - 0.03, 1.0 - ringWidth, r)
             * (1.0 - smoothstep(0.97, 1.0, r));

  vec3 idleColor = vec3(0.72, 0.95, 0.98);
  vec3 dockedColor = vec3(1.0, 0.71, 0.28);
  vec3 color = mix(idleColor, dockedColor, vParam);

  float idleAlpha = ring * (0.5 + 0.45 * pulse) + (1.0 - smoothstep(0.0, 1.0, r)) * 0.12 * pulse;
  float dockedAlpha = ring * 0.95 + (1.0 - smoothstep(0.1, 1.0, r)) * 0.32;
  float alpha = mix(idleAlpha, dockedAlpha, vParam) * vOpacity;
  if (alpha < 0.01) discard;

  gl_FragColor = vec4(color * mix(1.0, 1.7, vParam), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
