import type { MapChapter, MapSlot } from '../game/levelSelect';
import { STAR_SLOT_COUNT } from '../game/starSlots';
import { el } from './dom';

export interface MenusCallbacks {
  /** "Başla" / "Devam et": oyuna gir. */
  onStart: () => void;
  /** Ana ekrandan "Bölümler". */
  onOpenLevels: () => void;
  /** Bölüm kartına dokunuldu (yalnızca açık bölümler). */
  onPickLevel: (id: string) => void;
  /** Bölümler ekranından ana ekrana dönüş. */
  onBack: () => void;
}

export interface MainMenuInfo {
  /** Kayıtlı ilerleme varsa "Başla" yerine "Devam et" yazar. */
  readonly canContinue: boolean;
}

export interface Menus {
  showMain(info: MainMenuInfo): void;
  /** Bölüm seçimi ekranını verilen haritayla gösterir. */
  showLevels(map: readonly MapChapter[]): void;
  /** Tüm menü ekranlarını gizler (oyuna geçerken). */
  hide(): void;
  readonly isOpen: boolean;
  dispose(): void;
}

/** DOM tabanlı Türkçe menüler: ana ekran. Arkada oyun render'ı (etkileşimsiz) döner. */
export function createMenus(parent: HTMLElement, callbacks: MenusCallbacks): Menus {
  const main = el('div', 'menu menu-main', parent);
  main.hidden = true;
  main.setAttribute('role', 'region');
  main.setAttribute('aria-label', 'Ana ekran');

  const title = el('h1', 'menu-title', main);
  title.textContent = 'Gelgit';

  const buttons = el('div', 'menu-main-buttons', main);
  const start = el('button', 'menu-btn is-primary', buttons);
  start.type = 'button';
  start.addEventListener('click', callbacks.onStart);
  const secondary = el('div', 'menu-secondary', buttons);
  const levelsBtn = el('button', 'menu-btn', secondary);
  levelsBtn.type = 'button';
  levelsBtn.textContent = 'Bölümler';
  levelsBtn.addEventListener('click', callbacks.onOpenLevels);

  // --- Bölüm seçimi ---
  const levelsScreen = el('div', 'menu menu-levels', parent);
  levelsScreen.hidden = true;
  levelsScreen.setAttribute('role', 'region');
  levelsScreen.setAttribute('aria-label', 'Bölümler');
  const levelsHeader = el('div', 'menu-header', levelsScreen);
  const backBtn = el('button', 'menu-back', levelsHeader);
  backBtn.type = 'button';
  backBtn.setAttribute('aria-label', 'Geri');
  backBtn.textContent = '←';
  backBtn.addEventListener('click', callbacks.onBack);
  const levelsTitle = el('h2', 'menu-heading', levelsHeader);
  levelsTitle.textContent = 'Bölümler';
  const scroll = el('div', 'menu-scroll', levelsScreen);

  const renderSlot = (slot: MapSlot, parentEl: HTMLElement): void => {
    const card = el('button', `level-card is-${slot.status}`, parentEl);
    card.type = 'button';
    const code = el('span', 'level-code', card);
    code.textContent = slot.id;
    const name = el('span', 'level-name', card);
    const stars = el('span', 'level-stars', card);
    if (slot.status === 'open') {
      name.textContent = slot.name;
      stars.textContent = '★'.repeat(slot.stars) + '☆'.repeat(STAR_SLOT_COUNT - slot.stars);
      stars.setAttribute('aria-label', `${slot.stars} / ${STAR_SLOT_COUNT} yıldız`);
      card.setAttribute('aria-label', `${slot.id} ${slot.name}, ${slot.stars} yıldız`);
      card.addEventListener('click', () => callbacks.onPickLevel(slot.id));
    } else {
      // Bilgi yalnızca renkle verilmez: kilit simgesi ve metin etiketi.
      const locked = slot.status === 'locked';
      name.textContent = slot.name === '' ? '' : '???';
      stars.textContent = locked ? '🔒 Kilitli' : 'Yakında';
      card.disabled = true;
      card.setAttribute('aria-label', `${slot.id} ${locked ? 'kilitli' : 'yakında'}`);
    }
  };

  return {
    showMain(info: MainMenuInfo): void {
      start.textContent = info.canContinue ? 'Devam et' : 'Başla';
      levelsScreen.hidden = true;
      main.hidden = false;
    },
    showLevels(map: readonly MapChapter[]): void {
      scroll.replaceChildren();
      for (const chapter of map) {
        const section = el('section', 'level-chapter', scroll);
        const heading = el('h3', 'level-chapter-title', section);
        heading.textContent = `Bölüm ${chapter.chapter}`;
        const grid = el('div', 'level-grid', section);
        for (const slot of chapter.slots) renderSlot(slot, grid);
      }
      main.hidden = true;
      levelsScreen.hidden = false;
      scroll.scrollTop = 0;
    },
    hide(): void {
      main.hidden = true;
      levelsScreen.hidden = true;
    },
    get isOpen(): boolean {
      return !main.hidden || !levelsScreen.hidden;
    },
    dispose(): void {
      main.remove();
      levelsScreen.remove();
    },
  };
}
