precision highp float;

// Kameraya dönük parıltı kartı (köylü lambası, inci parıltısı). Boyut = instanceMatrix ölçeği
// (dünya birimi); konum = instanceMatrix çevirisi. Opaklık örnek başına `aOpacity`.
attribute float aOpacity;

varying vec2 vUv;
varying float vOpacity;

void main() {
  vUv = position.xy * 2.0;
  vOpacity = aOpacity;
  float size = length(instanceMatrix[0].xyz);
  vec4 center = viewMatrix * modelMatrix * vec4(instanceMatrix[3].xyz, 1.0);
  center.xy += position.xy * size;
  gl_Position = projectionMatrix * center;
}
