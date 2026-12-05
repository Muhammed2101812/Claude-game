import { bulgeAnchors, handPhase, pointAlongPath, type ScreenXY } from '../game/tutorial';
import type { TutorialId } from '../levels/schema';
import type { Vec3 } from '../sim/vec3';
import { el } from './dom';

/** Öğreticinin başladığı bölüme özgü veriler (oyun tarafından verilir). */
export interface TutorialSetup {
  readonly id: TutorialId;
  /** `drag-moon`: elin Ay'ı tuttuğu ve bıraktığı yörünge boylamları (derece). */
  readonly startLon: number;
  readonly endLon: number;
  /** `sand-walk`: köylü hayaletinin izlediği yol (birim yönler). */
  readonly pathNodes: readonly Vec3[];
}

/** Ekran konumlarını sağlayan oyun tarafı; çağrılar kare başına yeniden tahsis yapmaz. */
export interface TutorialProbe {
  /** Ekvator yörüngesinde `lonDeg` boylamındaki noktanın ekran konumu. */
  orbitPoint(lonDeg: number, out: ScreenXY): void;
  /** Gezegenin ekran merkezi ve siluet yarıçapı (px). */
  planet(out: ScreenXY & { r: number }): void;
  /** Ay'ın (hedef konum) ekran konumu. */
  moon(out: ScreenXY): void;
  /** Yüzey noktasının ekran konumu; gezegenin arkasındaysa false. */
  ground(dir: Vec3, out: ScreenXY): boolean;
  /** İlk köyün sel halkasının ekran merkezi ve çapı (px); köy yoksa false. */
  village(out: ScreenXY & { px: number }): boolean;
}

export interface TutorialOverlay {
  /** Öğreticiyi (yeniden) başlatır. */
  show(setup: TutorialSetup): void;
  /** Yumuşakça gizler. */
  hide(): void;
  readonly visible: boolean;
  /** `seconds`: öğretici başlayalı animasyon saati (azaltılmış harekette yavaşlatılmış). */
  update(seconds: number, probe: TutorialProbe): void;
  dispose(): void;
}

const HAND_SVG = `<svg viewBox="0 0 32 32" width="56" height="56" aria-hidden="true" focusable="false"><path d="M13 3.5a2 2 0 0 1 4 0V15l3-.8a2 2 0 0 1 2.4 1.4l.2.8 2-.5a2 2 0 0 1 2.3 1.6l.4 4.4c.3 3.3-1.2 6.2-3.7 7.4H15c-1.4-.1-2.6-.9-3.4-2l-5.3-7a2 2 0 0 1 3.1-2.5L13 20z" fill="rgba(255,255,255,0.78)" stroke="rgba(11,16,38,0.7)" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
const ARROW_SVG = `<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true" focusable="false"><path d="M4 12h13M12 5l7 7-7 7" fill="none" stroke="rgba(255,255,255,0.85)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const WALKER_SVG = `<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" focusable="false"><circle cx="12" cy="6" r="3.2" fill="rgba(255,255,255,0.8)"/><path d="M12 10c-3.6 0-5.5 2.4-5.5 6v5h11v-6c0-3.6-1.9-5-5.5-5z" fill="rgba(255,255,255,0.8)"/></svg>`;
const WAVE_SVG = `<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" focusable="false"><path d="M2 9c2.5-3 5-3 7.5 0s5 3 7.5 0 3-2 5-1M2 16c2.5-3 5-3 7.5 0s5 3 7.5 0 3-2 5-1" fill="none" stroke="rgba(255,255,255,0.9)" stroke-width="2.2" stroke-linecap="round"/></svg>`;

const TRAIL_DOTS = 8;

/**
 * Metinsiz öğretici katmanı: yarı saydam el, ok, hayalet ve halka ikonları (DOM/CSS); metin yok.
 * Konumlar kare başına `update` ile oyun tarafından verilen ekran noktalarına yerleştirilir.
 */
export function createTutorialOverlay(parent: HTMLElement): TutorialOverlay {
  const root = el('div', 'tut is-hidden', parent);
  root.setAttribute('aria-hidden', 'true');
  let setup: TutorialSetup | null = null;
  let hideTimer: ReturnType<typeof setTimeout> | null = null;

  // Her güncellemede yeniden tahsisi önlemek için yeniden kullanılan geçici nesneler
  const p1: ScreenXY = { x: 0, y: 0 };
  const p2: ScreenXY = { x: 0, y: 0 };
  const planet = { x: 0, y: 0, r: 0 };
  const village = { x: 0, y: 0, px: 0 };

  /** Bir ikon kabı: dış kap konumu, iç kap CSS animasyonunu taşır. */
  const icon = (cls: string, html: string): HTMLElement => {
    const pos = el('div', `tut-pos ${cls}`, root);
    const inner = el('div', 'tut-anim', pos);
    inner.innerHTML = html;
    return pos;
  };
  const place = (node: HTMLElement, x: number, y: number, rot = 0, scale = 1): void => {
    node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) rotate(${rot.toFixed(3)}rad) scale(${scale.toFixed(3)})`;
  };

  let hand: HTMLElement | null = null;
  let ghostMoon: HTMLElement | null = null;
  let dots: HTMLElement[] = [];
  let arrows: HTMLElement[] = [];
  let ghostRing: HTMLElement | null = null;
  let walker: HTMLElement | null = null;
  let floodRing: HTMLElement | null = null;

  const clear = (): void => {
    root.replaceChildren();
    hand = ghostMoon = ghostRing = walker = floodRing = null;
    dots = [];
    arrows = [];
  };

  const build = (s: TutorialSetup): void => {
    clear();
    switch (s.id) {
      case 'drag-moon':
        for (let i = 0; i < TRAIL_DOTS; i += 1) dots.push(icon('tut-dot', ''));
        ghostMoon = icon('tut-ghost-moon', '');
        hand = icon('tut-hand', HAND_SVG);
        break;
      case 'double-bulge':
        ghostRing = icon('tut-ghost-ring', '');
        arrows.push(icon('tut-arrow', ARROW_SVG), icon('tut-arrow', ARROW_SVG));
        break;
      case 'sand-walk':
        for (let i = 0; i < TRAIL_DOTS; i += 1) dots.push(icon('tut-dot', ''));
        walker = icon('tut-walker', WALKER_SVG);
        break;
      case 'flood-ring':
        floodRing = icon('tut-flood-ring', WAVE_SVG);
        break;
    }
  };

  const setVisible = (node: HTMLElement | null, on: boolean): void => {
    if (node) node.style.visibility = on ? 'visible' : 'hidden';
  };

  return {
    show(next: TutorialSetup): void {
      if (hideTimer !== null) clearTimeout(hideTimer);
      hideTimer = null;
      setup = next;
      build(next);
      root.classList.remove('is-hidden');
    },
    hide(): void {
      if (!setup) return;
      setup = null;
      root.classList.add('is-hidden'); // CSS geçişi ile yumuşakça söner
      hideTimer = setTimeout(clear, 600);
    },
    get visible(): boolean {
      return setup !== null;
    },
    update(seconds: number, probe: TutorialProbe): void {
      if (!setup) return;
      switch (setup.id) {
        case 'drag-moon': {
          const { startLon, endLon } = setup;
          for (let i = 0; i < dots.length; i += 1) {
            const u = (i + 1) / (dots.length + 1);
            probe.orbitPoint(startLon + (endLon - startLon) * u, p1);
            place(dots[i]!, p1.x, p1.y);
          }
          const h = handPhase(seconds);
          probe.orbitPoint(startLon + (endLon - startLon) * h.progress, p1);
          if (ghostMoon) {
            place(ghostMoon, p1.x, p1.y, 0, 0.9 + 0.1 * h.grip);
            ghostMoon.style.opacity = String(0.55 * h.alpha);
          }
          if (hand) {
            // Parmak ucu Ay'ın üstünde: ikon kabı merkezden biraz aşağı-sağa kaydırılır.
            place(hand, p1.x + 14, p1.y + 22, 0, 1 - 0.14 * h.grip);
            hand.style.opacity = String(h.alpha);
          }
          break;
        }
        case 'double-bulge': {
          probe.planet(planet);
          probe.moon(p2);
          const [a, b] = bulgeAnchors(planet, planet.r, p2);
          const pulse = 0.5 + 0.5 * Math.sin(seconds * 4.2);
          const reach = 6 + 10 * pulse;
          const anchors = [a, b];
          for (let i = 0; i < arrows.length; i += 1) {
            const an = anchors[i]!;
            place(
              arrows[i]!,
              an.x + Math.cos(an.angle) * reach,
              an.y + Math.sin(an.angle) * reach,
              an.angle,
            );
          }
          if (ghostRing) {
            place(ghostRing, b.x, b.y, 0, 0.92 + 0.12 * pulse);
          }
          break;
        }
        case 'sand-walk': {
          const nodes = setup.pathNodes;
          for (let i = 0; i < dots.length; i += 1) {
            const vis = probe.ground(pointAlongPath(nodes, (i + 1) / (dots.length + 1)), p1);
            setVisible(dots[i]!, vis);
            if (vis) place(dots[i]!, p1.x, p1.y);
          }
          const u = (seconds / 4.5) % 1;
          const vis = probe.ground(pointAlongPath(nodes, u), p1);
          if (walker) {
            setVisible(walker, vis);
            if (vis) {
              place(walker, p1.x, p1.y - 14);
              walker.style.opacity = String(Math.min(1, u * 6, (1 - u) * 6) * 0.8);
            }
          }
          break;
        }
        case 'flood-ring': {
          const vis = probe.village(village);
          if (floodRing) {
            setVisible(floodRing, vis);
            if (vis) {
              const size = Math.max(54, village.px * 1.25);
              floodRing.style.width = `${size.toFixed(0)}px`;
              floodRing.style.height = `${size.toFixed(0)}px`;
              place(floodRing, village.x, village.y, 0, 1 + 0.08 * Math.sin(seconds * 3.4));
            }
          }
          break;
        }
      }
    },
    dispose(): void {
      if (hideTimer !== null) clearTimeout(hideTimer);
      root.remove();
    },
  };
}
