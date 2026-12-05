import type { QualitySetting } from '../core/save';
import type { MapChapter, MapSlot } from '../game/levelSelect';
import { STAR_SLOT_COUNT } from '../game/starSlots';
import { el } from './dom';

/** Ayarlar ekranının gösterdiği değerler (azaltılmış hareket etkin değeriyle). */
export interface SettingsView {
  readonly music: boolean;
  readonly sfx: boolean;
  readonly quality: QualitySetting;
  readonly reducedMotion: boolean;
}

export interface MenusCallbacks {
  /** "Başla" / "Devam et": oyuna gir. */
  onStart: () => void;
  /** Ana ekrandan "Bölümler". */
  onOpenLevels: () => void;
  /** Bölüm kartına dokunuldu (yalnızca açık bölümler). */
  onPickLevel: (id: string) => void;
  /** Bölümler ekranından ana ekrana dönüş. */
  onBack: () => void;
  /** Ayarlar ekranı açıldı: güncel değerler. */
  onOpenSettings: () => SettingsView;
  /** Bir ayar değişti; güncel değerler döner. */
  onChangeSetting: (patch: Partial<SettingsView>) => SettingsView;
  /** "İlerlemeyi sıfırla" onaylandı. */
  onResetProgress: () => void;
}

export interface MainMenuInfo {
  /** Kayıtlı ilerleme varsa "Başla" yerine "Devam et" yazar. */
  readonly canContinue: boolean;
}

export interface Menus {
  showMain(info: MainMenuInfo): void;
  /** Bölüm seçimi ekranını verilen haritayla gösterir. */
  showLevels(map: readonly MapChapter[]): void;
  /** Ayarlar ekranını gösterir. */
  showSettings(view: SettingsView): void;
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
  const settingsBtn = el('button', 'menu-btn', secondary);
  settingsBtn.type = 'button';
  settingsBtn.textContent = 'Ayarlar';
  settingsBtn.addEventListener('click', () => api.showSettings(callbacks.onOpenSettings()));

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

  // --- Ayarlar ---
  const settingsScreen = el('div', 'menu menu-levels menu-settings', parent);
  settingsScreen.hidden = true;
  settingsScreen.setAttribute('role', 'region');
  settingsScreen.setAttribute('aria-label', 'Ayarlar');
  const settingsHeader = el('div', 'menu-header', settingsScreen);
  const settingsBack = el('button', 'menu-back', settingsHeader);
  settingsBack.type = 'button';
  settingsBack.setAttribute('aria-label', 'Geri');
  settingsBack.textContent = '←';
  settingsBack.addEventListener('click', callbacks.onBack);
  const settingsTitle = el('h2', 'menu-heading', settingsHeader);
  settingsTitle.textContent = 'Ayarlar';
  const settingsBody = el('div', 'menu-scroll settings-body', settingsScreen);

  const QUALITY_LABELS: readonly [QualitySetting, string][] = [
    ['auto', 'Otomatik'],
    ['low', 'Düşük'],
    ['medium', 'Orta'],
    ['high', 'Yüksek'],
  ];

  const renderSettings = (view: SettingsView): void => {
    settingsBody.replaceChildren();
    const change = (patch: Partial<SettingsView>): void => {
      renderSettings(callbacks.onChangeSetting(patch));
    };
    // Açık/kapalı anahtarı: durum metinle de yazılır (yalnızca renk değil).
    const toggleRow = (
      label: string,
      on: boolean,
      patch: (next: boolean) => Partial<SettingsView>,
    ): void => {
      const row = el('div', 'setting-row', settingsBody);
      const text = el('span', 'setting-label', row);
      text.textContent = label;
      const btn = el('button', `setting-toggle${on ? ' is-on' : ''}`, row);
      btn.type = 'button';
      btn.setAttribute('role', 'switch');
      btn.setAttribute('aria-checked', String(on));
      btn.setAttribute('aria-label', label);
      btn.textContent = on ? '✓ Açık' : '✕ Kapalı';
      btn.addEventListener('click', () => change(patch(!on)));
    };
    toggleRow('Müzik', view.music, (v) => ({ music: v }));
    toggleRow('Efektler', view.sfx, (v) => ({ sfx: v }));

    const qRow = el('div', 'setting-row is-column', settingsBody);
    const qLabel = el('span', 'setting-label', qRow);
    qLabel.textContent = 'Kalite';
    const seg = el('div', 'setting-segment', qRow);
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', 'Kalite');
    for (const [value, label] of QUALITY_LABELS) {
      const active = view.quality === value;
      const b = el('button', `setting-seg-btn${active ? ' is-active' : ''}`, seg);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(active));
      b.textContent = active ? `✓ ${label}` : label;
      b.addEventListener('click', () => change({ quality: value }));
    }

    toggleRow('Azaltılmış hareket', view.reducedMotion, (v) => ({ reducedMotion: v }));

    const resetRow = el('div', 'setting-row is-column', settingsBody);
    const resetBtn = el('button', 'menu-btn is-danger', resetRow);
    resetBtn.type = 'button';
    resetBtn.textContent = 'İlerlemeyi sıfırla';
    const confirm = el('div', 'setting-confirm', resetRow);
    confirm.hidden = true;
    confirm.setAttribute('role', 'alertdialog');
    const question = el('p', 'setting-confirm-text', confirm);
    question.textContent = 'Tüm ilerleme ve yıldızlar silinsin mi?';
    const confirmButtons = el('div', 'menu-secondary', confirm);
    const yes = el('button', 'menu-btn is-danger', confirmButtons);
    yes.type = 'button';
    yes.textContent = 'Evet, sil';
    const no = el('button', 'menu-btn', confirmButtons);
    no.type = 'button';
    no.textContent = 'Vazgeç';
    resetBtn.addEventListener('click', () => {
      confirm.hidden = false;
      resetBtn.hidden = true;
    });
    no.addEventListener('click', () => {
      confirm.hidden = true;
      resetBtn.hidden = false;
    });
    yes.addEventListener('click', () => {
      callbacks.onResetProgress();
      confirm.hidden = true;
      resetBtn.hidden = false;
      resetBtn.textContent = '✓ İlerleme sıfırlandı';
    });
  };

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

  const api: Menus = {
    showMain(info: MainMenuInfo): void {
      start.textContent = info.canContinue ? 'Devam et' : 'Başla';
      levelsScreen.hidden = true;
      settingsScreen.hidden = true;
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
      settingsScreen.hidden = true;
      levelsScreen.hidden = false;
      scroll.scrollTop = 0;
    },
    showSettings(view: SettingsView): void {
      renderSettings(view);
      main.hidden = true;
      levelsScreen.hidden = true;
      settingsScreen.hidden = false;
      settingsBody.scrollTop = 0;
    },
    hide(): void {
      main.hidden = true;
      levelsScreen.hidden = true;
      settingsScreen.hidden = true;
    },
    get isOpen(): boolean {
      return !main.hidden || !levelsScreen.hidden || !settingsScreen.hidden;
    },
    dispose(): void {
      main.remove();
      levelsScreen.remove();
      settingsScreen.remove();
    },
  };
  return api;
}
