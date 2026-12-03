precision highp float;

uniform float uTime;
uniform float uStarDensity;
uniform vec3 uZenithColor;
uniform vec3 uHorizonColor;
uniform vec3 uMoonDir;

varying vec3 vDir;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

float noise3D(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);

  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);

  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);

  return mix(nxy0, nxy1, f.z);
}

float starLayer(vec3 dir, float scale, float threshold, float sizeMul) {
  vec3 p = dir * scale;
  vec3 cell = floor(p);
  vec3 local = fract(p) - 0.5;

  vec3 rnd = hash33(cell);
  if (rnd.x < threshold) {
    return 0.0;
  }

  vec3 offset = (rnd - 0.5) * 0.58;
  float dist = length(local - offset);
  float radius = mix(0.075, 0.16, rnd.y) * sizeMul;
  float core = smoothstep(radius, 0.0, dist);
  core = pow(core, 1.7);

  float twinkle = 0.72 + 0.28 * sin(uTime * (1.1 + rnd.z * 2.4) + rnd.y * 62.83);
  return core * twinkle * mix(0.65, 1.45, rnd.z);
}

void main() {
  vec3 dir = normalize(vDir);

  // Üst gece laciverti <-> ufuk mor-mavi geçişi
  float horizonBand = 1.0 - abs(dir.y);
  vec3 col = mix(uZenithColor, uHorizonColor, pow(horizonBand, 2.4) * 0.72);

  // Pürüzsüz eğik galaksi bandı (interpolasyonlu 3B gürültü ile)
  vec3 galaxyNormal = normalize(vec3(0.32, 0.78, -0.54));
  float galDist = abs(dot(dir, galaxyNormal));
  float galBand = exp(-galDist * galDist * 14.0);
  float nebulaA = noise3D(dir * 5.0);
  float nebulaB = noise3D(dir * 11.5 + vec3(3.1, -1.7, 2.4));
  float galCloud = smoothstep(0.28, 0.85, nebulaA * 0.65 + nebulaB * 0.35);
  col += vec3(0.18, 0.22, 0.44) * galBand * (0.35 + galCloud * 0.85) * 0.42;

  // Ay etrafında yumuşak gece parıltısı
  float moonHalo = pow(max(dot(dir, normalize(uMoonDir)), 0.0), 8.0);
  col += vec3(0.22, 0.24, 0.36) * moonHalo * 0.32;

  // Çok katmanlı parlak + ince yıldızlar (mobil ekranlarda okunur boyutlarda)
  float d = clamp(uStarDensity, 0.0, 1.0);
  float starsBright = starLayer(dir, 34.0, mix(0.955, 0.91, d), 1.15);
  float starsMid = starLayer(dir + vec3(1.7, -2.3, 0.9), 62.0, mix(0.94, 0.87, d), 1.0) * 0.82;
  float starsFine = starLayer(dir + vec3(-3.1, 1.4, -2.2), 96.0, mix(0.96, 0.90, d), 0.95) * 0.55;

  float tintSeed = noise3D(dir * 18.0);
  vec3 starTint = mix(vec3(0.76, 0.86, 1.0), vec3(1.0, 0.93, 0.80), tintSeed);
  col += starTint * (starsBright + starsMid + starsFine);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
