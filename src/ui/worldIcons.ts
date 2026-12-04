import * as THREE from 'three';
import { isMoonOccluded } from '../render/moon/moonVisual';

/**
 * Dünyaya sabitlenmiş küçük DOM simgeleri (ör. karaya oturmuş gemi için "!").
 * Her simge için bir eleman havuzda tutulur; kare başına yalnızca konum güncellenir.
 */
export interface WorldIcons {
  /** `i`. simgeyi dünya konumunda göster (gezegen arkasındaysa gizler). */
  show(i: number, worldPos: THREE.Vector3, camera: THREE.Camera, occluderRadius: number): void;
  hide(i: number): void;
  dispose(): void;
}

export interface WorldIconsOptions {
  readonly parent: HTMLElement;
  readonly count: number;
  readonly label: string;
  readonly glyph: string;
  /** Ek CSS sınıfı (`world-icon` sınıfına eklenir). */
  readonly className?: string;
  /** Verilirse düz metin yerine bu (güvenilir, sabit) SVG/HTML kullanılır. */
  readonly html?: string;
}

export function createWorldIcons(options: WorldIconsOptions): WorldIcons {
  const elements: HTMLDivElement[] = [];
  const visible: boolean[] = [];
  const ndc = new THREE.Vector3();

  for (let i = 0; i < options.count; i += 1) {
    const el = document.createElement('div');
    el.className = options.className ? `world-icon ${options.className}` : 'world-icon';
    if (options.html) el.innerHTML = options.html;
    else el.textContent = options.glyph;
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', options.label);
    el.style.display = 'none';
    options.parent.appendChild(el);
    elements.push(el);
    visible.push(false);
  }

  const setVisible = (i: number, on: boolean): void => {
    if (visible[i] === on) return;
    visible[i] = on;
    elements[i]!.style.display = on ? '' : 'none';
  };

  return {
    show(i, worldPos, camera, occluderRadius): void {
      const el = elements[i];
      if (!el) return;
      if (isMoonOccluded(camera.position, worldPos, occluderRadius)) {
        setVisible(i, false);
        return;
      }
      ndc.copy(worldPos).project(camera);
      if (ndc.z > 1 || ndc.z < -1) {
        setVisible(i, false);
        return;
      }
      const x = Math.round(((ndc.x + 1) / 2) * window.innerWidth);
      const y = Math.round(((1 - ndc.y) / 2) * window.innerHeight);
      el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -100%)`;
      setVisible(i, true);
    },
    hide(i: number): void {
      setVisible(i, false);
    },
    dispose(): void {
      for (const el of elements) el.remove();
      elements.length = 0;
    },
  };
}
