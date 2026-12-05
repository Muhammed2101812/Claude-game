import { el } from './dom';

export interface MenusCallbacks {
  /** "Başla" / "Devam et": oyuna gir. */
  onStart: () => void;
}

export interface MainMenuInfo {
  /** Kayıtlı ilerleme varsa "Başla" yerine "Devam et" yazar. */
  readonly canContinue: boolean;
}

export interface Menus {
  showMain(info: MainMenuInfo): void;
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

  return {
    showMain(info: MainMenuInfo): void {
      start.textContent = info.canContinue ? 'Devam et' : 'Başla';
      main.hidden = false;
    },
    hide(): void {
      main.hidden = true;
    },
    get isOpen(): boolean {
      return !main.hidden;
    },
    dispose(): void {
      main.remove();
    },
  };
}
