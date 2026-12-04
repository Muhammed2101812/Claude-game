precision highp float;

// Gemi altı derinlik halkası. vParam = tehlike 0…1 (CPU'da `dangerOfMargin(depth − draft)`).
// 0: kalın, soğuk beyaz-turkuaz, tam çizgi. 1: incelir, kırmızıya döner ve kesikli olur
// (bilgi yalnızca renkle verilmez).
uniform float uTime;

varying vec2 vLocal;
varying float vParam;
varying float vOpacity;

void main() {
  float danger = clamp(vParam, 0.0, 1.0);
  float r = length(vLocal);

  float outer = 0.96;
  float thickness = mix(0.12, 0.035, danger);
  float ring = smoothstep(outer - thickness - 0.025, outer - thickness, r)
             * (1.0 - smoothstep(outer, outer + 0.025, r));

  float ang = atan(vLocal.y, vLocal.x);
  float dash = step(0.0, sin(ang * 9.0 + uTime * 1.2));
  float pattern = mix(1.0, dash, step(0.45, danger));

  vec3 safeColor = vec3(0.62, 0.95, 1.0);
  vec3 warnColor = vec3(1.0, 0.24, 0.18);
  vec3 color = mix(safeColor, warnColor, danger);

  float alpha = ring * pattern * mix(0.5, 0.95, danger) * vOpacity;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(color * mix(1.0, 1.6, danger), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
