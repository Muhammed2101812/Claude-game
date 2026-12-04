precision highp float;

// Deniz feneri lambası ve dönen huzme. Huzme yerel +Z yönünde yatay uzanır; yerel Y ekseni
// etrafında uTime ile döner. aKind: 0 = lamba küresi, 1 = huzme yelpazesi.
// aSide: yelpaze genişliği boyunca -1…1, aAlong: lambadan uca 0…1.
attribute float aKind;
attribute float aSide;
attribute float aAlong;

uniform float uTime;

varying float vKind;
varying float vSide;
varying float vAlong;

void main() {
  vKind = aKind;
  vSide = aSide;
  vAlong = aAlong;
  vec3 p = position;
  if (aKind > 0.5) {
    float phase = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453) * 6.2831853;
    float a = uTime * 0.9 + phase;
    float s = sin(a);
    float c = cos(a);
    p.xz = vec2(c * p.x + s * p.z, -s * p.x + c * p.z);
  }
  vec4 worldPos = modelMatrix * instanceMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
