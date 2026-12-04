precision highp float;

uniform vec3 uLanternColor;

varying vec3 vColor;
varying float vGlow;
varying float vFlash;
varying float vLight;

void main() {
  vec3 lit = vColor * vLight;
  // Fener HDR değerle çizilir (bloom eşiği 0.9'u aşar); yanaşınca bir kez daha parlar.
  vec3 lantern = uLanternColor * vGlow * (1.8 + 3.2 * vFlash);
  gl_FragColor = vec4(lit + lantern, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
