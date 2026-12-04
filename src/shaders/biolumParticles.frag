precision highp float;

uniform vec3 uColor;

varying float vLife;

void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q) * 2.0;
  if (d > 1.0) discard;
  float soft = pow(1.0 - d, 1.7);
  // Kısa ömür: hızlı doğuş, yavaş sönüş
  float env = smoothstep(0.0, 0.12, vLife) * pow(1.0 - clamp(vLife, 0.0, 1.0), 1.4);
  gl_FragColor = vec4(uColor * 1.5, soft * env * 0.9);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
