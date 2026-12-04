precision highp float;

uniform float uTime;

varying float vKind;
varying float vSide;
varying float vAlong;

void main() {
  if (vKind < 0.5) {
    // Lamba: sıcak, emissive; bloom'a girer.
    float flicker = 0.94 + 0.06 * sin(uTime * 7.0);
    gl_FragColor = vec4(vec3(1.0, 0.92, 0.62) * 1.8 * flicker, 1.0);
  } else {
    // Huzme: yumuşak kenarlı, uca doğru sönen additive yelpaze.
    float edge = pow(clamp(1.0 - abs(vSide), 0.0, 1.0), 1.6);
    float fade = pow(clamp(1.0 - vAlong, 0.0, 1.0), 1.3) * smoothstep(0.0, 0.05, vAlong);
    float a = edge * fade * 0.5;
    gl_FragColor = vec4(vec3(1.0, 0.9, 0.58) * 1.3, a);
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
