import GUI from 'lil-gui';
import * as THREE from 'three';
import type { GameHost } from '../game/game';
import { getLevel, listDevLevels, listLevels } from '../levels/loader';
import type { Level } from '../levels/schema';
import { latLonToDir } from '../sim/vec3';
import {
  addEdge,
  addItem,
  addSandbar,
  createBlankDraft,
  type Draft,
  dirToLatLon,
  draftToJson,
  type ItemRef,
  type LL,
  levelToDraft,
  listPins,
  moveItem,
  nearestNode,
  type Pin,
  removeItem,
  sameRef,
  TOOLS,
  type ToolId,
  validateDraft,
} from './draft';

/** Arazi yeniden bake edilirken (~yüzlerce ms) art arda değişiklikleri birleştiren bekleme (ms). */
const REBUILD_DEBOUNCE_MS = 250;
const PIN_HIT_PX = 24;
const TAP_MAX_MOVE_PX = 8;
const TAP_MAX_MS = 500;

const EDITOR_CSS = `
.ed-toolbar{position:fixed;left:0;right:0;bottom:0;display:flex;flex-wrap:wrap;gap:6px;justify-content:center;padding:8px 8px max(10px,env(safe-area-inset-bottom));background:rgba(11,16,38,.82);border-top:1px solid rgba(232,241,242,.16);pointer-events:auto;z-index:40}
.ed-tool{min-width:44px;min-height:44px;padding:0 10px;border-radius:10px;border:1px solid rgba(232,241,242,.2);background:rgba(232,241,242,.08);color:#e8f1f2;font:inherit;font-size:.8125rem;cursor:pointer}
.ed-tool.is-active{background:#ffb547;border-color:#ffb547;color:#0b1026;font-weight:700}
.ed-hint{position:fixed;left:50%;bottom:132px;transform:translateX(-50%);max-width:92vw;padding:6px 12px;border-radius:999px;background:rgba(11,16,38,.82);border:1px solid rgba(232,241,242,.16);color:#e8f1f2;font-size:.8125rem;text-align:center;pointer-events:none;z-index:40}
.ed-pins{position:fixed;inset:0;pointer-events:none;z-index:30}
.ed-pin{position:absolute;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;border:2px solid #0b1026;color:#0b1026;font-size:11px;font-weight:800;line-height:18px;text-align:center;will-change:transform}
.ed-pin.is-selected{outline:3px solid #ffffff;outline-offset:1px}
.ed-pin.is-pending{outline:3px dashed #ffb547;outline-offset:1px}
.ed-pin[data-kind=stamp]{background:#8fd18f}
.ed-pin[data-kind=ship]{background:#f4e3b5}
.ed-pin[data-kind=harbor]{background:#7fe3ff}
.ed-pin[data-kind=village]{background:#ffb547}
.ed-pin[data-kind=node]{background:#e0c9ff}
.ed-pin[data-kind=pearl]{background:#ffffff}
.ed-errors{position:fixed;left:8px;right:8px;top:60px;max-height:40vh;overflow:auto;padding:10px 12px;border-radius:12px;background:rgba(60,12,20,.92);border:1px solid #ff6a6a;color:#ffd7d7;font-size:.8125rem;line-height:1.5;z-index:60;pointer-events:auto}
.ed-errors[hidden],.ed-back[hidden],.ed-toolbar[hidden],.ed-hint[hidden],.ed-pins[hidden]{display:none}
.ed-errors ul{margin:4px 0 0;padding-left:18px}
.ed-errors button{margin-top:6px}
.ed-back{position:fixed;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);min-height:44px;padding:0 18px;border-radius:12px;border:1px solid #ffb547;background:#ffb547;color:#0b1026;font:inherit;font-weight:700;z-index:70;cursor:pointer}
.ed-toast{position:fixed;left:50%;top:60px;transform:translateX(-50%);padding:8px 14px;border-radius:999px;background:rgba(11,16,38,.92);border:1px solid #7fe3ff;color:#e8f1f2;font-size:.8125rem;z-index:60;pointer-events:none}
`;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  parent: HTMLElement,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  parent.appendChild(node);
  return node;
}

/** Editörün sınama kancası (`window.__editor`): yalnızca dev'de, editör açıkken vardır. */
export interface EditorHooks {
  readonly draft: Draft;
  setTool(tool: ToolId): void;
  /** Aracı enlem/boylamda "dokunmuş" gibi uygular. */
  tapAt(lat: number, lon: number): void;
  /** Taslağın doğrulayıcıdan geçen JSON'u (veya hata listesi). */
  exportJson(): { ok: true; json: string } | { ok: false; errors: readonly string[] };
  /** Enlem/boylamın ekran konumu (CSS px). */
  screenOf(lat: number, lon: number): { x: number; y: number };
  rebuildNow(): void;
  play(): void;
  backToEditor(): void;
}

declare global {
  interface Window {
    __editor?: EditorHooks;
  }
}

/** Bölüm editörünü başlatır (yalnızca `npm run dev`, `?editor`). */
export function startEditor(host: GameHost, uiRoot: HTMLElement): void {
  const style = document.createElement('style');
  style.textContent = EDITOR_CSS;
  document.head.appendChild(style);

  let draft: Draft = createBlankDraft();
  let tool: ToolId = 'select';
  let selection: ItemRef | null = null;
  /** Kum dili / kenar aracı için bekleyen ilk dokunuş. */
  let pendingSandbarFrom: LL | null = null;
  let pendingEdgeFrom: number | null = null;
  let mode: 'edit' | 'play' = 'edit';
  let rebuildTimer: number | null = null;
  let toastTimer: number | null = null;

  // --- DOM ---
  const pinsLayer = el('div', 'ed-pins', uiRoot);
  const hint = el('div', 'ed-hint', uiRoot);
  const toolbar = el('div', 'ed-toolbar', uiRoot);
  const errors = el('div', 'ed-errors', uiRoot);
  errors.hidden = true;
  const back = el('button', 'ed-back', uiRoot);
  back.type = 'button';
  back.textContent = 'Editöre dön';
  back.hidden = true;

  const toolButtons = new Map<ToolId, HTMLButtonElement>();
  for (const t of TOOLS) {
    const b = el('button', 'ed-tool', toolbar);
    b.type = 'button';
    b.textContent = t.label;
    b.addEventListener('click', () => setTool(t.id));
    toolButtons.set(t.id, b);
  }

  const toast = (message: string): void => {
    const node = el('div', 'ed-toast', uiRoot);
    node.textContent = message;
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => node.remove(), 3500);
  };

  const showErrors = (title: string, list: readonly string[]): void => {
    errors.replaceChildren();
    const h = el('strong', '', errors);
    h.textContent = title;
    const ul = el('ul', '', errors);
    for (const e of list) {
      const li = el('li', '', ul);
      li.textContent = e;
    }
    const close = el('button', 'ed-tool', errors);
    close.type = 'button';
    close.textContent = 'Kapat';
    close.addEventListener('click', () => {
      errors.hidden = true;
    });
    errors.hidden = false;
  };

  // --- Taslak → sahne ---
  const buildLevel = (): Level | null => {
    const result = validateDraft(draft);
    if (!result.ok) {
      showErrors('Bölüm doğrulanamadı', result.errors);
      return null;
    }
    errors.hidden = true;
    return result.level;
  };

  const rebuildNow = (): void => {
    if (rebuildTimer !== null) {
      window.clearTimeout(rebuildTimer);
      rebuildTimer = null;
    }
    const level = buildLevel();
    if (level) host.loadLevel(level, { paused: true, keepCamera: true });
    refreshPins();
  };

  /** Arazi her değişiklikte yeniden bake edilir; art arda değişiklikler `debounce` ile birleşir. */
  const scheduleRebuild = (): void => {
    if (rebuildTimer !== null) window.clearTimeout(rebuildTimer);
    rebuildTimer = window.setTimeout(rebuildNow, REBUILD_DEBOUNCE_MS);
  };

  // --- İşaretler (DOM) ---
  let pins: Pin[] = [];
  const pinEls: HTMLDivElement[] = [];
  const ndc = new THREE.Vector3();

  function refreshPins(): void {
    pins = listPins(draft);
    while (pinEls.length > pins.length) pinEls.pop()!.remove();
    while (pinEls.length < pins.length) pinEls.push(el('div', 'ed-pin', pinsLayer));
    pins.forEach((pin, i) => {
      const node = pinEls[i]!;
      node.dataset['kind'] = pin.ref.kind;
      node.textContent = pin.label;
      node.classList.toggle('is-selected', sameRef(pin.ref, selection));
      node.classList.toggle(
        'is-pending',
        pin.ref.kind === 'node' && pin.ref.index === pendingEdgeFrom,
      );
    });
  }

  const pinScreenPos = (pin: Pin, out: { x: number; y: number; visible: boolean }): void => {
    const d = latLonToDir(pin.at[0], pin.at[1]);
    const h = Math.max(0, host.terrainHeight(d));
    const r = host.planetRadius + h * host.tideScale() + 0.4;
    ndc.set(d.x * r, d.y * r, d.z * r);
    // Gezegenin arkasındaki işaret gizlenir (kamera yönüne göre)
    const cam = host.camera.position;
    out.visible = d.x * cam.x + d.y * cam.y + d.z * cam.z > host.planetRadius * 0.99;
    ndc.project(host.camera);
    out.x = ((ndc.x + 1) / 2) * window.innerWidth;
    out.y = ((1 - ndc.y) / 2) * window.innerHeight;
  };

  const scratchPos = { x: 0, y: 0, visible: true };
  const unsubscribeFrame = host.onFrame(() => {
    if (mode !== 'edit') return;
    for (let i = 0; i < pins.length; i += 1) {
      pinScreenPos(pins[i]!, scratchPos);
      const node = pinEls[i]!;
      node.style.display = scratchPos.visible ? '' : 'none';
      node.style.transform = `translate3d(${Math.round(scratchPos.x)}px, ${Math.round(scratchPos.y)}px, 0)`;
    }
  });

  // --- Gezegen üzerinde nokta seçimi ---
  const raycaster = new THREE.Raycaster();
  const sphere = new THREE.Sphere(new THREE.Vector3(), host.planetRadius);
  const hitPoint = new THREE.Vector3();
  const ndc2 = new THREE.Vector2();

  const pickPlanet = (clientX: number, clientY: number): LL | null => {
    const rect = host.canvas.getBoundingClientRect();
    ndc2.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(ndc2, host.camera);
    if (!raycaster.ray.intersectSphere(sphere, hitPoint)) return null;
    return dirToLatLon(hitPoint.x, hitPoint.y, hitPoint.z);
  };

  const pickPin = (clientX: number, clientY: number, only?: ItemRef['kind']): Pin | null => {
    let best: Pin | null = null;
    let bestDist = PIN_HIT_PX;
    for (const pin of pins) {
      if (only && pin.ref.kind !== only) continue;
      pinScreenPos(pin, scratchPos);
      if (!scratchPos.visible) continue;
      const dist = Math.hypot(scratchPos.x - clientX, scratchPos.y - clientY);
      if (dist <= bestDist) {
        bestDist = dist;
        best = pin;
      }
    }
    return best;
  };

  // --- Araçlar ---
  function setTool(next: ToolId): void {
    tool = next;
    pendingSandbarFrom = null;
    pendingEdgeFrom = null;
    for (const [id, b] of toolButtons) b.classList.toggle('is-active', id === tool);
    hint.textContent = TOOLS.find((t) => t.id === tool)?.hint ?? '';
    refreshPins();
  }

  const changed = (structural: boolean): void => {
    refreshPins();
    if (structural) rebuildSelectionFolder();
    scheduleRebuild();
  };

  const select = (ref: ItemRef | null): void => {
    selection = ref;
    refreshPins();
    rebuildSelectionFolder();
  };

  /** Dokunuşu aktif araca göre uygular. `at` gezegen noktası (yoksa null); `pin` isabet eden işaret. */
  const applyTap = (at: LL | null, pin: Pin | null): void => {
    switch (tool) {
      case 'select':
        select(pin ? pin.ref : null);
        return;
      case 'delete':
        if (pin) {
          removeItem(draft, pin.ref);
          select(null);
          scheduleRebuild();
        }
        return;
      case 'move':
        if (pin && !selection) select(pin.ref);
        else if (selection && at) {
          moveItem(draft, selection, at);
          changed(true);
        }
        return;
      case 'sandbar':
        if (!at) return;
        if (!pendingSandbarFrom) {
          pendingSandbarFrom = at;
          hint.textContent = 'Kum dili: şimdi bitiş noktasına dokun.';
        } else {
          select(addSandbar(draft, pendingSandbarFrom, at));
          pendingSandbarFrom = null;
          hint.textContent = TOOLS.find((t) => t.id === 'sandbar')?.hint ?? '';
          scheduleRebuild();
        }
        return;
      case 'edge': {
        const node =
          pin && pin.ref.kind === 'node' ? pin.ref.index : at ? nearestNode(draft, at) : -1;
        if (node < 0) return;
        if (pendingEdgeFrom === null) {
          pendingEdgeFrom = node;
          refreshPins();
        } else {
          if (!addEdge(draft, pendingEdgeFrom, node))
            toast('Kenar eklenemedi (aynı düğüm ya da zaten var).');
          pendingEdgeFrom = null;
          changed(true);
        }
        return;
      }
      default: {
        if (!at) return;
        const ref = addItem(draft, tool, at);
        if (ref) {
          select(ref);
          scheduleRebuild();
        }
      }
    }
  };

  // Dokunma: kısa ve az hareketli pointerdown→pointerup (kamera sürüklemesi dokunuş sayılmaz)
  let downAt: { x: number; y: number; t: number; id: number } | null = null;
  host.canvas.addEventListener('pointerdown', (e) => {
    downAt =
      downAt === null
        ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }
        : null;
  });
  host.canvas.addEventListener('pointerup', (e) => {
    const d = downAt;
    downAt = null;
    if (mode !== 'edit' || !d || d.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_MAX_MOVE_PX) return;
    if (performance.now() - d.t > TAP_MAX_MS) return;
    const only = tool === 'edge' ? 'node' : undefined;
    const pin = pickPin(e.clientX, e.clientY, only);
    applyTap(pickPlanet(e.clientX, e.clientY), pin);
  });
  host.canvas.addEventListener('pointercancel', () => {
    downAt = null;
  });

  // --- lil-gui ---
  const gui = new GUI({ title: 'Bölüm Editörü', width: 280 });
  gui.domElement.style.zIndex = '50';

  const meta = gui.addFolder('Bölüm');
  const bind = (folder: GUI, obj: object, key: string, label: string, ...range: number[]): void => {
    const ctrl = (
      folder as unknown as { add(o: object, k: string, ...r: number[]): ReturnType<GUI['add']> }
    ).add(obj, key, ...range);
    ctrl.name(label).onChange(() => changed(false));
  };
  bind(meta, draft, 'id', 'Kimlik');
  bind(meta, draft, 'name', 'Ad');
  bind(meta, draft, 'chapter', 'Bölüm no', 1, 12, 1);
  bind(meta, draft, 'seed', 'Tohum', 0, 99999, 1);

  const metaFolders: GUI[] = [];
  const buildMetaFolders = (): void => {
    for (const f of metaFolders.splice(0)) f.destroy();
    const seabed = meta.addFolder('Deniz tabanı');
    metaFolders.push(seabed);
    bind(seabed, draft.seabed, 'depth', 'Derinlik', -4, -0.5, 0.05);
    bind(seabed, draft.seabed, 'noiseAmp', 'Gürültü genliği', 0, 1, 0.01);
    bind(seabed, draft.seabed, 'noiseFreq', 'Gürültü sıklığı', 0.2, 4, 0.05);
    const moon = meta.addFolder('Ay');
    metaFolders.push(moon);
    bind(moon, draft.moon, 'amp', 'Genlik', 0.3, 2, 0.05);
    bind(moon, draft.moon, 'start', 'Başlangıç boylamı', -180, 180, 1);
    bind(moon, draft.moon, 'response', 'Tepki hızı', 0.5, 6, 0.1);
    const stars = meta.addFolder('Yıldız hedefleri');
    metaFolders.push(stars);
    bind(stars, draft.stars, 'noFlood', 'Sel yok (köy varsa)');
    bind(stars, draft.stars, 'collect', 'İnci topla (inci varsa)');
    bind(stars, draft.stars, 'moonTravelMax', 'Ay yolu üst sınırı (° · 0 = kapalı)', 0, 1440, 10);
  };

  const villagersFolder = gui.addFolder('Köylüler');
  const buildVillagersFolder = (): void => {
    for (const c of [...villagersFolder.children]) c.destroy();
    draft.villagers.forEach((g, i) => {
      const f = villagersFolder.addFolder(`Grup ${i + 1}`);
      bind(f, g, 'from', 'Başlangıç düğümü', 0, Math.max(0, draft.nodes.length - 1), 1);
      bind(f, g, 'to', 'Hedef düğümü', 0, Math.max(0, draft.nodes.length - 1), 1);
      bind(f, g, 'count', 'Köylü sayısı', 1, 12, 1);
      f.add(
        {
          sil: () => {
            draft.villagers.splice(i, 1);
            changed(true);
          },
        },
        'sil',
      ).name('Grubu sil');
    });
    villagersFolder
      .add(
        {
          ekle: () => {
            if (draft.nodes.length < 2) {
              toast('Önce en az iki yol düğümü ve bir kenar ekle.');
              return;
            }
            draft.villagers.push({ from: 0, to: draft.nodes.length - 1, count: 3 });
            changed(true);
          },
        },
        'ekle',
      )
      .name('Köylü grubu ekle');
  };

  let selFolder: GUI | null = null;
  function rebuildSelectionFolder(): void {
    selFolder?.destroy();
    selFolder = null;
    buildVillagersFolder();
    if (!selection) return;
    const ref = selection;
    selFolder = gui.addFolder('Seçili öğe');
    selFolder.open();
    const latLon = (name: string, get: () => LL, set: (p: LL) => void): void => {
      const proxy = { lat: get()[0], lon: get()[1] };
      const apply = (): void => {
        set([proxy.lat, proxy.lon]);
        changed(false);
      };
      selFolder!.add(proxy, 'lat', -90, 90, 0.1).name(`${name} enlem`).onChange(apply);
      selFolder!.add(proxy, 'lon', -180, 180, 0.1).name(`${name} boylam`).onChange(apply);
    };
    const f = selFolder;
    switch (ref.kind) {
      case 'stamp': {
        const s = draft.stamps[ref.index];
        if (!s) return;
        f.title(s.type === 'island' ? 'Ada' : s.type === 'reef' ? 'Resif' : 'Kum dili');
        if (s.type === 'sandbar') {
          latLon(
            'Başlangıç',
            () => s.from,
            (p) => (s.from = p),
          );
          latLon(
            'Bitiş',
            () => s.to,
            (p) => (s.to = p),
          );
          bind(f, s, 'width', 'Genişlik (°)', 1, 30, 0.5);
        } else {
          latLon(
            'Merkez',
            () => s.at,
            (p) => (s.at = p),
          );
          bind(f, s, 'radius', 'Yarıçap (°)', 2, 45, 0.5);
        }
        bind(f, s, 'height', 'Yükseklik', -2, 3, 0.05);
        bind(f, s, 'softness', 'Yumuşaklık', 0.05, 1, 0.05);
        break;
      }
      case 'ship': {
        const s = draft.ships[ref.index];
        if (!s) return;
        f.title('Gemi');
        latLon(
          'Konum',
          () => s.at,
          (p) => (s.at = p),
        );
        bind(f, s, 'draft', 'Draft', 0.1, 2, 0.05);
        bind(f, s, 'radius', 'Yarıçap (°)', 0.5, 4, 0.1);
        break;
      }
      case 'harbor': {
        const h = draft.harbors[ref.index];
        if (!h) return;
        f.title('Liman');
        latLon(
          'Konum',
          () => h.at,
          (p) => (h.at = p),
        );
        bind(f, h, 'radius', 'Yarıçap (°)', 1, 15, 0.5);
        break;
      }
      case 'village': {
        const v = draft.villages[ref.index];
        if (!v) return;
        f.title('Köy');
        latLon(
          'Konum',
          () => v.at,
          (p) => (v.at = p),
        );
        bind(f, v, 'base', 'Taban (base)', -0.5, 1.5, 0.05);
        bind(f, v, 'floodTime', 'Sel süresi (sn)', 2, 60, 1);
        break;
      }
      case 'node': {
        const n = draft.nodes[ref.index];
        if (!n) return;
        f.title(`Yol düğümü ${ref.index}`);
        latLon(
          'Konum',
          () => n,
          (p) => (draft.nodes[ref.index] = p),
        );
        break;
      }
      case 'pearl': {
        const p = draft.pearls[ref.index];
        if (!p) return;
        f.title('İnci');
        latLon(
          'Konum',
          () => p.at,
          (q) => (p.at = q),
        );
        bind(f, p, 'id', 'Kimlik');
        break;
      }
    }
  }

  // --- Oyna / Dışa aktar / İçe aktar / Yeni ---
  const play = (): void => {
    const level = buildLevel();
    if (!level) return;
    mode = 'play';
    gui.hide();
    toolbar.hidden = true;
    hint.hidden = true;
    pinsLayer.hidden = true;
    back.hidden = false;
    host.setHudVisible(true);
    host.loadLevel(level, { paused: false, keepCamera: true });
  };
  const backToEditor = (): void => {
    mode = 'edit';
    gui.show();
    toolbar.hidden = false;
    hint.hidden = false;
    pinsLayer.hidden = false;
    back.hidden = true;
    host.setHudVisible(false);
    rebuildNow();
  };
  back.addEventListener('click', backToEditor);

  const exportJson = (): ReturnType<EditorHooks['exportJson']> => {
    const result = validateDraft(draft);
    if (!result.ok) return { ok: false, errors: result.errors };
    return { ok: true, json: `${JSON.stringify(draftToJson(draft), null, 2)}\n` };
  };

  const exportLevel = (): void => {
    const result = exportJson();
    if (!result.ok) {
      showErrors('Dışa aktarılamadı: doğrulama hataları', result.errors);
      return;
    }
    errors.hidden = true;
    const text = result.json;
    // Pano (izin verilmezse sessizce atlanır) ve dosya indirme
    void navigator.clipboard?.writeText(text).catch(() => undefined);
    const blob = new Blob([text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${draft.id}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast(`Panoya kopyalandı ve indirildi: ${draft.id}.json (src/levels/data/ içine koy)`);
  };

  const importable = [...listLevels(), ...listDevLevels()].map((l) => l.id);
  const state = { importId: importable[0] ?? '' };
  const actions = gui.addFolder('Dosya');
  actions.add({ oyna: play }, 'oyna').name('▶ Oyna');
  actions.add({ disa: exportLevel }, 'disa').name('Dışa aktar (JSON)');
  actions.add(state, 'importId', importable).name('Mevcut bölüm');
  actions
    .add(
      {
        ice: () => {
          const level = getLevel(state.importId);
          if (!level) return;
          loadDraft(levelToDraft(level));
          toast(`İçe aktarıldı: ${level.id} (ana hedefler öğelerden yeniden türetilir)`);
        },
      },
      'ice',
    )
    .name('İçe aktar');
  actions.add({ yeni: () => loadDraft(createBlankDraft()) }, 'yeni').name('Yeni boş bölüm');

  function loadDraft(next: Draft): void {
    // lil-gui denetleyicileri eski nesneleri tuttuğu için bölüm klasörleri yeniden kurulur
    draft = next;
    selection = null;
    pendingSandbarFrom = null;
    pendingEdgeFrom = null;
    for (const c of [...meta.controllers]) c.destroy();
    bind(meta, draft, 'id', 'Kimlik');
    bind(meta, draft, 'name', 'Ad');
    bind(meta, draft, 'chapter', 'Bölüm no', 1, 12, 1);
    bind(meta, draft, 'seed', 'Tohum', 0, 99999, 1);
    buildMetaFolders();
    rebuildSelectionFolder();
    rebuildNow();
  }

  buildMetaFolders();
  rebuildSelectionFolder();
  setTool('select');
  host.setHudVisible(false);
  rebuildNow();

  window.__editor = {
    get draft(): Draft {
      return draft;
    },
    setTool,
    tapAt(lat, lon) {
      const pin = pickPinAt([lat, lon]);
      applyTap([lat, lon], pin);
    },
    exportJson,
    screenOf(lat, lon) {
      const d = latLonToDir(lat, lon);
      const h = Math.max(0, host.terrainHeight(d));
      const r = host.planetRadius + h * host.tideScale();
      const v = new THREE.Vector3(d.x * r, d.y * r, d.z * r);
      host.camera.updateMatrixWorld();
      v.project(host.camera);
      return { x: ((v.x + 1) / 2) * window.innerWidth, y: ((1 - v.y) / 2) * window.innerHeight };
    },
    rebuildNow,
    play,
    backToEditor,
  };

  /** Sınama kancası için: enlem/boylama en yakın işaret (ekran uzaklığıyla). */
  function pickPinAt(at: LL): Pin | null {
    const p = window.__editor?.screenOf(at[0], at[1]);
    return p ? pickPin(p.x, p.y, tool === 'edge' ? 'node' : undefined) : null;
  }

  window.addEventListener('beforeunload', () => {
    unsubscribeFrame();
  });
}
