import type { StarSlot } from '../game/starSlots';
import { el } from './dom';

export interface HudCallbacks {
  onRestart: () => void;
  onAgain: () => void;
  onNext: () => void;
  onRetry: () => void;
  /** Ana menüye dön. */
  onMenu: () => void;
}

export interface WinInfo {
  readonly levelLabel: string;
  readonly slots: readonly StarSlot[];
  readonly earnedCount: number;
}

/** Bir bölüm hedefinin sayaç göstergesi. */
export interface GoalCounter {
  readonly kind: 'ship' | 'villager';
  readonly current: number;
  readonly target: number;
}

export interface LoseInfo {
  readonly levelLabel: string;
}

export interface Hud {
  /** Bölüm başlığı ve (varsa) sürükleme ipucu görünürlüğü. */
  setLevel(label: string, showHint: boolean): void;
  setHint(visible: boolean): void;
  /**
   * Hedef göstergeleri: her biri ikon + `current/target`. Bölümde olmayan hedefler listede
   * yer almaz (boş liste = gösterge yok).
   */
  setGoals(goals: readonly GoalCounter[]): void;
  showWin(info: WinInfo): void;
  hideWin(): void;
  readonly isWinVisible: boolean;
  /** Başarısızlık kartı ("Köy sular altında kaldı" + büyük "Tekrar dene"). */
  showLose(info: LoseInfo): void;
  hideLose(): void;
  readonly isLoseVisible: boolean;
  /** lil-gui paneli HUD'un üstüne binmesin diye üst kenar boşluğunu artırır. */
  setDebugOffset(on: boolean): void;
  /** Üst çubuğu (hedefler, başlık, yeniden başlat) göster/gizle; kartlar etkilenmez. */
  setVisible(visible: boolean): void;
  dispose(): void;
}

const SHIP_ICON = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="M3 15h18l-3 5H6z" fill="currentColor"/><path d="M12 3v10M12 4l6 9h-6z" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
const VILLAGER_ICON = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><circle cx="12" cy="6" r="3.2" fill="currentColor"/><path d="M12 10c-3.6 0-5.5 2.4-5.5 6v5h11v-6c0-3.6-1.9-5-5.5-5z" fill="currentColor"/><circle cx="19" cy="13" r="1.8" fill="#ffb547"/></svg>`;
const MENU_ICON = `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;
const RESTART_ICON = `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M19 12a7 7 0 1 1-2.2-5.1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M19.5 3.5v4.6h-4.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/** DOM tabanlı Türkçe HUD: üst çubuk (hedef, bölüm adı, yeniden başlat), ipucu ve kazanma kartı. */
export function createHud(parent: HTMLElement, callbacks: HudCallbacks): Hud {
  const top = el('div', 'hud-top', parent);

  const menuBtn = el('button', 'hud-btn', top);
  menuBtn.type = 'button';
  menuBtn.setAttribute('aria-label', 'Ana menü');
  menuBtn.title = 'Ana menü';
  menuBtn.innerHTML = MENU_ICON;
  menuBtn.addEventListener('click', callbacks.onMenu);

  const goalsBox = el('div', 'hud-goals', top);
  goalsBox.setAttribute('role', 'status');
  goalsBox.setAttribute('aria-live', 'polite');
  interface GoalPill {
    readonly root: HTMLDivElement;
    readonly icon: HTMLSpanElement;
    readonly text: HTMLSpanElement;
    kind: string;
    last: string;
  }
  const pills: GoalPill[] = [];
  const pillFor = (i: number): GoalPill => {
    let pill = pills[i];
    if (!pill) {
      const root = el('div', 'hud-goal', goalsBox);
      const icon = el('span', 'hud-goal-icon', root);
      const text = el('span', 'hud-goal-text', root);
      pill = { root, icon, text, kind: '', last: '' };
      pills.push(pill);
    }
    return pill;
  };

  const restart = el('button', 'hud-btn', top);
  restart.type = 'button';
  restart.setAttribute('aria-label', 'Yeniden başlat');
  restart.title = 'Yeniden başlat';
  restart.innerHTML = RESTART_ICON;
  restart.addEventListener('click', callbacks.onRestart);

  // Uzun bölüm adı dar ekranda kesilmesin: başlık ikinci satıra geçer ve gerekirse sarılır.
  const title = el('div', 'hud-title', top);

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

  // Başarısızlık kartı
  const loseCard = el('div', 'win-card lose-card', parent);
  loseCard.hidden = true;
  loseCard.setAttribute('role', 'dialog');
  loseCard.setAttribute('aria-label', 'Bölüm başarısız');
  const loseTitle = el('h2', 'win-title', loseCard);
  loseTitle.textContent = 'Köy sular altında kaldı';
  const loseLevel = el('div', 'win-level', loseCard);
  const retryBtn = el('button', 'win-btn is-primary lose-retry', loseCard);
  retryBtn.type = 'button';
  retryBtn.textContent = 'Tekrar dene';
  retryBtn.addEventListener('click', callbacks.onRetry);

  return {
    setLevel(label: string, showHint: boolean): void {
      title.textContent = label;
      hint.classList.toggle('is-hidden', !showHint);
    },
    setHint(visible: boolean): void {
      hint.classList.toggle('is-hidden', !visible);
    },
    setGoals(goals: readonly GoalCounter[]): void {
      goalsBox.hidden = goals.length === 0;
      for (let i = 0; i < Math.max(goals.length, pills.length); i += 1) {
        const g = goals[i];
        if (!g) {
          const pill = pills[i];
          if (pill) pill.root.hidden = true;
          continue;
        }
        const pill = pillFor(i);
        pill.root.hidden = false;
        if (pill.kind !== g.kind) {
          pill.kind = g.kind;
          pill.icon.innerHTML = g.kind === 'ship' ? SHIP_ICON : VILLAGER_ICON;
          pill.last = '';
        }
        const text = `${g.current}/${g.target}`;
        if (text !== pill.last) {
          pill.last = text;
          pill.text.textContent = text;
          pill.root.classList.toggle('is-done', g.target > 0 && g.current >= g.target);
          const what = g.kind === 'ship' ? 'Limandaki gemi' : 'Varan köylü';
          pill.root.setAttribute('aria-label', `${what}: ${g.current} / ${g.target}`);
        }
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
    showLose(info: LoseInfo): void {
      loseLevel.textContent = info.levelLabel;
      loseCard.hidden = false;
    },
    hideLose(): void {
      loseCard.hidden = true;
    },
    get isLoseVisible(): boolean {
      return !loseCard.hidden;
    },
    setDebugOffset(on: boolean): void {
      top.classList.toggle('has-debug', on);
    },
    setVisible(visible: boolean): void {
      top.hidden = !visible;
    },
    dispose(): void {
      top.remove();
      hint.remove();
      card.remove();
      loseCard.remove();
    },
  };
}
