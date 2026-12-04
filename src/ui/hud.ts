import type { StarSlot } from '../game/starSlots';

export interface HudCallbacks {
  onRestart: () => void;
  onAgain: () => void;
  onNext: () => void;
}

export interface WinInfo {
  readonly levelLabel: string;
  readonly slots: readonly StarSlot[];
  readonly earnedCount: number;
}

export interface Hud {
  /** Bölüm başlığı ve (varsa) sürükleme ipucu görünürlüğü. */
  setLevel(label: string, showHint: boolean): void;
  setHint(visible: boolean): void;
  /** Hedef göstergesi: gemi ikonu + `docked/count`. `count <= 0` ise gösterge gizlenir. */
  setGoal(docked: number, count: number): void;
  showWin(info: WinInfo): void;
  hideWin(): void;
  readonly isWinVisible: boolean;
  /** lil-gui paneli HUD'un üstüne binmesin diye üst kenar boşluğunu artırır. */
  setDebugOffset(on: boolean): void;
  dispose(): void;
}

const SHIP_ICON = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="M3 15h18l-3 5H6z" fill="currentColor"/><path d="M12 3v10M12 4l6 9h-6z" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
const RESTART_ICON = `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M19 12a7 7 0 1 1-2.2-5.1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M19.5 3.5v4.6h-4.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  parent?: HTMLElement,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  parent?.appendChild(node);
  return node;
}

/** DOM tabanlı Türkçe HUD: üst çubuk (hedef, bölüm adı, yeniden başlat), ipucu ve kazanma kartı. */
export function createHud(parent: HTMLElement, callbacks: HudCallbacks): Hud {
  const top = el('div', 'hud-top', parent);

  const goal = el('div', 'hud-goal', top);
  goal.setAttribute('role', 'status');
  goal.setAttribute('aria-live', 'polite');
  const goalIcon = el('span', 'hud-goal-icon', goal);
  goalIcon.innerHTML = SHIP_ICON;
  const goalText = el('span', 'hud-goal-text', goal);
  goalText.textContent = '0/1';

  const title = el('div', 'hud-title', top);

  const restart = el('button', 'hud-btn', top);
  restart.type = 'button';
  restart.setAttribute('aria-label', 'Yeniden başlat');
  restart.title = 'Yeniden başlat';
  restart.innerHTML = RESTART_ICON;
  restart.addEventListener('click', callbacks.onRestart);

  const hint = el('div', 'hint-pill is-hidden', parent);
  hint.textContent = "Ay'ı sürükle";

  // Kazanma kartı
  const card = el('div', 'win-card', parent);
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Bölüm tamamlandı');
  const cardTitle = el('h2', 'win-title', card);
  cardTitle.textContent = 'Bölüm tamam!';
  const cardLevel = el('div', 'win-level', card);
  const starRow = el('div', 'win-stars', card);
  const starLabels = el('ul', 'win-star-labels', card);
  const buttons = el('div', 'win-buttons', card);
  const againBtn = el('button', 'win-btn', buttons);
  againBtn.type = 'button';
  againBtn.textContent = 'Tekrar';
  againBtn.addEventListener('click', callbacks.onAgain);
  const nextBtn = el('button', 'win-btn is-primary', buttons);
  nextBtn.type = 'button';
  nextBtn.textContent = 'Sonraki';
  nextBtn.addEventListener('click', callbacks.onNext);

  let lastGoal = '';
  let goalVisible = true;

  return {
    setLevel(label: string, showHint: boolean): void {
      title.textContent = label;
      hint.classList.toggle('is-hidden', !showHint);
    },
    setHint(visible: boolean): void {
      hint.classList.toggle('is-hidden', !visible);
    },
    setGoal(docked: number, count: number): void {
      const visible = count > 0;
      if (visible !== goalVisible) {
        goalVisible = visible;
        goal.hidden = !visible;
      }
      const text = `${docked}/${count}`;
      if (text !== lastGoal) {
        lastGoal = text;
        goalText.textContent = text;
        goal.classList.toggle('is-done', count > 0 && docked >= count);
        goal.setAttribute('aria-label', `Limandaki gemi: ${docked} / ${count}`);
      }
    },
    showWin(info: WinInfo): void {
      cardLevel.textContent = info.levelLabel;
      starRow.replaceChildren();
      starLabels.replaceChildren();
      info.slots.forEach((slot, i) => {
        const star = el('span', `win-star${slot.earned ? ' is-earned' : ''}`, starRow);
        star.textContent = slot.earned ? '★' : '☆';
        star.setAttribute(
          'aria-label',
          slot.earned ? `Yıldız ${i + 1} kazanıldı` : `Yıldız ${i + 1} kazanılmadı`,
        );
        if (slot.label !== '') {
          const li = el('li', `win-star-label${slot.earned ? ' is-earned' : ''}`, starLabels);
          const mark = el('span', 'win-star-mark', li);
          mark.textContent = slot.earned ? '★' : '☆';
          li.append(slot.active ? slot.label : `${slot.label} (yakında)`);
        }
      });
      starRow.setAttribute('aria-label', `${info.earnedCount} / ${info.slots.length} yıldız`);
      card.hidden = false;
    },
    hideWin(): void {
      card.hidden = true;
    },
    get isWinVisible(): boolean {
      return !card.hidden;
    },
    setDebugOffset(on: boolean): void {
      top.classList.toggle('has-debug', on);
    },
    dispose(): void {
      top.remove();
      hint.remove();
      card.remove();
    },
  };
}
