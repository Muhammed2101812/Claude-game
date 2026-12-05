/** Küçük DOM yardımcısı: sınıf adıyla eleman yaratır ve (varsa) ebeveyne ekler. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  parent?: HTMLElement,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  parent?.appendChild(node);
  return node;
}
