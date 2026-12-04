precision highp float;

// Liman dairesi köşe gölgelendiricisi: marker.vert + aInner (gerçek yanaşma yarıçapı / görsel yarıçap).
attribute float aParam;
attribute float aOpacity;
attribute float aInner;

varying vec2 vLocal;
varying float vParam;
varying float vOpacity;
varying float vInner;

void main() {
  vLocal = position.xz;
  vParam = aParam;
  vOpacity = aOpacity;
  vInner = aInner;
  vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
