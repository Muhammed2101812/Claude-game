precision highp float;

// Yüzeye yassı yatan işaretçiler (derinlik halkası, liman dairesi): yerel xz düzleminde disk.
attribute float aParam;
attribute float aOpacity;

varying vec2 vLocal;
varying float vParam;
varying float vOpacity;

void main() {
  vLocal = position.xz;
  vParam = aParam;
  vOpacity = aOpacity;
  vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
