precision highp float;

// Liman ışık sütunu: yerel +Y yönünde uzayan açık silindir. vH = yükseklik oranı (0 taban, 1 tepe).
attribute float aParam;

varying float vH;
varying float vParam;

void main() {
  vH = clamp(position.y, 0.0, 1.0);
  vParam = aParam;
  vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
