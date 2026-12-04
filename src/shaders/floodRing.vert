precision highp float;

// Köy sel halkası: yüzeye yassı disk. aParam = sel sayacı (0…1), aAux = kayıp animasyonu (0…1).
attribute float aParam;
attribute float aAux;

varying vec2 vLocal;
varying float vParam;
varying float vAux;

void main() {
  vLocal = position.xz;
  vParam = aParam;
  vAux = aAux;
  vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
