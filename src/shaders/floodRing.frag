precision highp float;

// Dairesel ilerleme göstergesi: üstten başlayıp saat yönünde dolar.
// vParam > 0.5 iken halka nabız gibi atar ve kalınlaşır (renk dışında hareket ve kalınlık ipucu).
// vAux > 0: köy kaybedildi; halkanın içi dalgalı su diskiyle dolar.
uniform float uTime;

varying vec2 vLocal;
varying float vParam;
varying float vAux;

const float TAU = 6.28318530718;

void main() {
  float r = length(vLocal);
  if (r > 1.0) discard;

  float danger = smoothstep(0.5, 0.9, vParam);
  float pulse = vParam > 0.5 ? 0.5 + 0.5 * sin(uTime * (5.0 + 5.0 * danger)) : 0.0;
  float width = 0.10 + 0.05 * pulse * step(0.5, vParam);
  float inner = 1.0 - width;
  float band = smoothstep(inner - 0.03, inner, r) * (1.0 - smoothstep(0.97, 1.0, r));

  // Açı: üstten (yerel -z) saat yönünde 0…1
  float ang = atan(vLocal.x, -vLocal.y);
  float t = fract(ang / TAU);
  float filled = step(t, vParam);

  vec3 track = vec3(0.62, 0.78, 0.9);
  vec3 fillCool = vec3(0.3, 0.72, 1.0);
  vec3 fillHot = vec3(1.0, 0.45, 0.28);
  vec3 fillColor = mix(fillCool, fillHot, danger);

  float trackA = band * 0.28;
  float fillA = band * filled * (0.8 + 0.2 * pulse);
  vec3 color = mix(track, fillColor, filled);
  float alpha = max(trackA, fillA);
  vec3 outColor = color * (1.0 + 0.9 * pulse * step(0.5, vParam));

  // Kayıp: su diski içeri doğru yükselir, dalga çizgileriyle
  if (vAux > 0.0) {
    float reach = smoothstep(0.0, 1.0, vAux);
    float disc = 1.0 - smoothstep(reach * 0.96, reach * 0.96 + 0.06, r);
    float waves = 0.5 + 0.5 * sin(r * 22.0 - uTime * 7.0);
    vec3 water = mix(vec3(0.1, 0.45, 0.62), vec3(0.55, 0.9, 1.0), waves * 0.45);
    float da = disc * (0.4 + 0.3 * waves) * min(1.0, vAux * 2.0);
    outColor = mix(outColor, water, da / max(alpha + da, 0.001));
    alpha = max(alpha, da);
  }

  if (alpha < 0.01) discard;
  gl_FragColor = vec4(outColor, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
