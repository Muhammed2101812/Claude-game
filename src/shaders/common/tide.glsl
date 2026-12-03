#define MAX_TIDE_BODIES 3

uniform int uBodyCount;
uniform vec4 uBodies[MAX_TIDE_BODIES];       // xyz = etkin (gecikmeli) yön, w = genlik
uniform vec4 uBodyVel[MAX_TIDE_BODIES];      // xyz = teğet hız (m_dot), w = A_dot
uniform vec4 uTargetBodies[MAX_TIDE_BODIES]; // xyz = hedef yön, w = hedef genlik (önizleme için)

// Legendre P2 denge gelgit yüksekliği – src/sim/tide.ts ile birebir senkron
float tideHeight(vec3 p) {
  float h = 0.0;
  for (int i = 0; i < MAX_TIDE_BODIES; i++) {
    if (i >= uBodyCount) break;
    float c = dot(p, uBodies[i].xyz);
    h += uBodies[i].w * 0.5 * (3.0 * c * c - 1.0);
  }
  return h;
}

float targetTideHeight(vec3 p) {
  float h = 0.0;
  for (int i = 0; i < MAX_TIDE_BODIES; i++) {
    if (i >= uBodyCount) break;
    float c = dot(p, uTargetBodies[i].xyz);
    h += uTargetBodies[i].w * 0.5 * (3.0 * c * c - 1.0);
  }
  return h;
}

// Analitik yüzey gradyanı – src/sim/tide.ts ile birebir senkron
vec3 tideGradient(vec3 p) {
  vec3 g = vec3(0.0);
  for (int i = 0; i < MAX_TIDE_BODIES; i++) {
    if (i >= uBodyCount) break;
    float c = dot(p, uBodies[i].xyz);
    g += (3.0 * uBodies[i].w * c) * (uBodies[i].xyz - c * p);
  }
  return g;
}

// Analitik dh/dt – src/sim/tide.ts ile birebir senkron
float tideRate(vec3 p) {
  float r = 0.0;
  for (int i = 0; i < MAX_TIDE_BODIES; i++) {
    if (i >= uBodyCount) break;
    float c = dot(p, uBodies[i].xyz);
    r += 3.0 * uBodies[i].w * c * dot(p, uBodyVel[i].xyz)
       + 0.5 * (3.0 * c * c - 1.0) * uBodyVel[i].w;
  }
  return r;
}

// Birim yön vektörü -> equirectangular UV – src/sim/vec3.ts ile birebir senkron
vec2 dirToEquirectUV(vec3 p) {
  float u = atan(p.z, p.x) / 6.28318530718 + 0.5;
  float v = asin(clamp(p.y, -1.0, 1.0)) / 3.14159265359 + 0.5;
  return vec2(u, v);
}
