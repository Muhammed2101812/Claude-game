precision highp float;

// @include tide

uniform sampler2D uTerrainTex;
uniform float uPlanetRadius;
uniform float uTideScale;
uniform float uTime;
uniform float uDepthFalloff;
uniform float uBiolumIntensity;
uniform float uPreviewAlpha;

uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uFoamColor;
uniform vec3 uBiolumColor;
uniform vec3 uSkyHorizonColor;
uniform vec3 uMoonColor;
uniform vec3 uMoonDir;

varying vec3 vUnitDir;
varying vec3 vWorldPos;
varying float vTideHeight;
varying float vTargetHeight;
varying vec3 vTideGrad;
varying float vDhDt;

// Hafif 3B değer gürültüsü (kıyı köpüğü ve dalgacıklar için, ek texture gerektirmez)
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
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

// Plankton gürültü alanını döndürmek için sabit dönüşler (sütun-öncelikli, ortonormal)
const mat3 ROT_A = mat3(
  0.7071, 0.4082, -0.5774,
  -0.7071, 0.4082, -0.5774,
  0.0, 0.8165, 0.5774
);
const mat3 ROT_B = mat3(
  0.5774, -0.5774, 0.5774,
  0.7887, 0.2113, -0.5774,
  0.2113, 0.7887, 0.5774
);

void main() {
  vec3 unitDir = normalize(vUnitDir);
  vec2 uv = dirToEquirectUV(unitDir);
  float terrainH = texture2D(uTerrainTex, uv).r;

  float depth = vTideHeight - terrainH;

  // Derinlik tabanlı renk karışımı (sığ turkuaz <-> derin petrol)
  float shallowFactor = exp(-max(depth, 0.0) * uDepthFalloff);
  vec3 waterColor = mix(uDeepColor, uShallowColor, shallowFactor);

  // Çift kabarma tepelerinde hafif parlaklık -> iki kabarmanın da okunabilirliğini güçlendirir
  float bulgeTint = smoothstep(0.1, 1.0, vTideHeight);
  waterColor = mix(waterColor, uShallowColor * 0.82, bulgeTint * 0.24);

  // Küre üzerinde teğet eksenleri kur ve gelgit eğimi + kayan dalgacıklarla normal üret
  vec3 refAxis = abs(unitDir.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 tangent = normalize(cross(refAxis, unitDir));
  vec3 bitangent = cross(unitDir, tangent);

  vec3 waveSampleA = unitDir * 19.0 + vec3(uTime * 0.24, -uTime * 0.16, uTime * 0.20);
  vec3 waveSampleB = unitDir * 39.0 + vec3(-uTime * 0.34, uTime * 0.28, -uTime * 0.22);
  float wA = noise3D(waveSampleA) - 0.5;
#ifdef OCEAN_LOW
  // Düşük kademe: tek dalgacık gürültüsü (ikinci gürültü kalktı)
  float wB = 0.0;
#else
  float wB = noise3D(waveSampleB) - 0.5;
#endif

  float slopeScale = (uTideScale / max(uPlanetRadius, 1.0)) * 1.25;
  vec3 normal = normalize(
    unitDir
    - vTideGrad * slopeScale
    + tangent * (wA * 0.08 + wB * 0.055)
    + bitangent * (wB * 0.08 - wA * 0.055)
  );

  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  vec3 moonDir = normalize(uMoonDir);

  // Gece ışığı + yumuşak arka yüz dolgu ışığı (arka kabarmayı da görünür kılar)
  float moonDiffuse = max(dot(normal, moonDir), 0.0);
  float backFill = max(dot(normal, -moonDir), 0.0) * 0.25;
  float ambient = 0.42;
  vec3 litColor = waterColor * (ambient + moonDiffuse * 0.72 + backFill);

  // Fresnel ve gece gökyüzü yansıması
  float ndotv = clamp(dot(normal, viewDir), 0.0, 1.0);
  float fresnel = pow(1.0 - ndotv, 3.3);
  vec3 skyReflect = mix(uSkyHorizonColor, uMoonColor * 0.78, 0.24 + 0.46 * moonDiffuse);
  litColor = mix(litColor, skyReflect, fresnel * 0.58);

  // Ay parıltı yolu: hafif yansıma tonu + dalga kırılımlarıyla maskelenmiş ayrık küçük ışıltılar
  vec3 halfVec = normalize(moonDir + viewDir);
  float ndoth = max(dot(normal, halfVec), 0.0);
  float specSheen = pow(ndoth, 38.0) * 0.055;
  float glitterEnv = pow(ndoth, 185.0);
  float sparkleWave =
    sin(unitDir.x * 84.0 + unitDir.z * 62.0 + uTime * 2.1 + wA * 7.0) *
    sin(unitDir.y * 76.0 - unitDir.x * 54.0 - uTime * 1.7 + wB * 7.0);
  float sparkleMask = smoothstep(0.35, 0.88, sparkleWave * 0.5 + 0.5 + (wA + wB) * 0.42);
  float specGlint = glitterEnv * (0.18 + 0.82 * sparkleMask) * 0.92;
  litColor += uMoonColor * (specGlint + specSheen);

  // Arka yüz kabarmasında çok ince ay-beyazı kenar parıltısı (çift kabarma ipucu)
  float antipodeGlow = pow(max(dot(unitDir, -moonDir), 0.0), 4.0) * fresnel;
  litColor += uShallowColor * antipodeGlow * 0.35;

  // Kıyı köpüğü (depth ≈ 0 bandı + kayan organik gürültü + kıyı dalga çizgisi)
  float foamNoise = noise3D(unitDir * 24.0 + vec3(uTime * 0.28, uTime * 0.16, -uTime * 0.22));
  float shoreEdge = 1.0 - smoothstep(0.0, 0.16 + foamNoise * 0.08, max(depth, 0.0));
  float waveBand = smoothstep(0.55, 0.85, sin(depth * 24.0 - uTime * 2.5 + foamNoise * 4.5));
  float outerRipple = waveBand * (1.0 - smoothstep(0.04, 0.36, max(depth, 0.0))) * 0.55;
  float foamMask = clamp((shoreEdge * 0.92 + outerRipple) * step(-0.04, depth), 0.0, 1.0);
  litColor = mix(litColor, uFoamColor * 1.08, foamMask);

#ifndef OCEAN_LOW
  // Biyolüminesans: |dh/dt| yüksekken (su hızla değişen bölgelerde) seyrek turkuaz plankton benekleri.
  // Gürültü alanı döndürülür ve iki oktav toplanır (eksen hizalı blok görünümü kırılır); eşik dar
  // ve yoğunluk sınırlı tutulur. Düşük kademede bu gürültü hiç hesaplanmaz.
  float speed = abs(vDhDt);
  vec3 planktonP = ROT_A * (unitDir * 34.0) + vec3(0.0, uTime * 0.35, uTime * 0.2);
  vec3 planktonQ = ROT_B * (unitDir * 71.0) + vec3(uTime * 0.23, 0.0, -uTime * 0.31);
  float planktonNoise = noise3D(planktonP) * 0.6 + noise3D(planktonQ) * 0.4;
  float speckle = smoothstep(0.6, 0.78, planktonNoise);
  float biolum = smoothstep(0.35, 1.9, speed) * speckle * 0.62;
  litColor += uBiolumColor * biolum * uBiolumIntensity;
#endif

  // Su seviyesi önizleme konturu (Ay sürüklenirken varış kıyı çizgisini gösterir)
  if (uPreviewAlpha > 0.001) {
    float targetDepth = vTargetHeight - terrainH;
    float contourLine = 1.0 - smoothstep(0.0, 0.045, abs(targetDepth));
    litColor += uFoamColor * contourLine * uPreviewAlpha * 0.95;
  }

  // Kenarlarda çok hafif sığ saydamlık hissi ama derinlik bütünlüğünü koruyarak opak render
  gl_FragColor = vec4(litColor, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
