import * as THREE from 'three';
import type { PrototypeTuningState } from '../core/debug';
import { createAudioEngine } from '../core/audio';
import { createSave } from '../core/save';
import { createSfx } from '../core/sfx';
import { createSoundscape } from '../core/soundscape';
import { createInputController } from '../core/input';
import { createGameLoop } from '../core/loop';
import { getQualityPreset, resolveQualityTier, type QualityTier } from '../core/quality';
import { createQualityGovernor } from '../core/qualityGovernor';
import { getLevel, listDevLevels, listLevels } from '../levels/loader';
import type { Level } from '../levels/schema';
import { OrbitCameraController } from '../render/camera';
import { pickPearl } from '../core/pearlPick';
import { createMoonVisual, isMoonOccluded } from '../render/moon/moonVisual';
import { createPostPipeline } from '../render/post';
import { GameRenderer } from '../render/renderer';
import { createShootingStar } from '../render/fx/shootingStar';
import { createSkyDome } from '../render/sky/skyDome';
import { DEFAULT_SHIP_TUNING, type ShipTuning } from '../sim/ship';
import { countArrived } from '../sim/villager';
import {
  LOST_ANIM_TICKS,
  PEARL_RADIUS,
  VILLAGE_RING_RADIUS,
  VILLAGER_VISUAL_HEIGHT,
} from '../render/village/villageVisuals';
import { harborVisualRadius } from '../render/ships/shipPlacement';
import { SHIP_SCALE } from '../render/ships/worldVisuals';
import { SHIP_LENGTH } from '../render/ships/shipGeometry';
import { latLonToDir, type Vec3 } from '../sim/vec3';
import { createHud, type GoalCounter, type WinInfo } from '../ui/hud';
import { createMenus, type SettingsView } from '../ui/menus';
import { createTutorialOverlay, type TutorialProbe, type TutorialSetup } from '../ui/tutorial';
import {
  REDUCED_MOTION_SLOWDOWN,
  isTutorialDone,
  planetScreenRadius,
  tutorialOf,
  type TutorialEvents,
} from './tutorial';
import { createAudioDirector, tideActivity } from './audioDirector';
import { buildLevelMap, chooseLevel, nextLevelInOrder } from './levelSelect';
import { buildStarSlots } from './starSlots';
import { createLevelSession, type LevelSession } from './session';

const PLANET_RADIUS = 10;
const MOON_ORBIT_RADIUS = 14;
const MOON_RADIUS = 1.65;
const MOON_HIT_RADIUS = MOON_RADIUS * 2.8;
const FILL_LIGHT_COLOR = 0xb4c8ee;
const FILL_LIGHT_INTENSITY = 0.75;

/** `?hooks` ile açılan, duman testi ve bellek ölçümü için salt-okunur/teşhis kancaları. */
export interface GameHooks {
  info(): { geometries: number; textures: number; programs: number };
  sceneDrawCalls(): number;
  loadLevel(id: string): void;
  restart(): void;
  setView(azimuth: number, elevation: number, distance: number): void;
  /** Ekvatorda Ay hedefini (boylam, derece) bir sonraki tick'te verir; ışık ölçümü içindir. */
  setMoonLon(lonDeg: number): void;
  levelId(): string;
  /** Etkin ekran: ana menü ya da oyun. */
  mode(): 'menu' | 'playing';
  worldStatus(): string;
  /** Sim zamanı (sn): tick × dt. */
  simTime(): number;
  /** Ay hedefinin ekvator boylamı (derece). */
  moonLon(): number;
  /** Ekvator yörüngesinde `lonDeg` boylamındaki noktanın ekran konumu (CSS px). */
  orbitScreenPos(lonDeg: number): { x: number; y: number };
  /** Gemilerin durumu (teşhis). */
  ships(): { state: string; lat: number; lon: number }[];
  /** Toplanmış toplanabilir kimlikleri (teşhis). */
  collected(): string[];
  /** Sahne geçişinin draw call ve üçgen sayısı. */
  sceneStats(): { calls: number; triangles: number };
  /** `n` sim tick'ini render beklemeden hemen çalıştırır (hızlı ileri sarma). */
  advance(ticks: number): void;
  /** Nesnelerin ekran konumu ve görsel boyutu (CSS px); okunabilirlik ölçümü içindir. */
  screenInfo(): ScreenInfo;
  /** Yüzeydeki (enlem, boylam, arazi yüksekliği) noktasının ekran konumu (CSS px); ışık ölçümü içindir. */
  groundScreenPos(latDeg: number, lonDeg: number, height: number): { x: number; y: number };
  /** Kalite kademesini değiştirir (test); otomatik ayarlayıcıyı kapatır. */
  setQualityTier(tier: QualityTier): void;
  /** `WEBGL_lose_context` ile bağlamı yapay olarak kaybettirir / geri getirir (test). */
  loseContext(): void;
  restoreContext(): void;
  /** Durum bandı görünür mü ve metni (teşhis). */
  statusBanner(): { visible: boolean; text: string };
  /** Etkin kalite kademesi ve otomatik ayarlayıcının durumu (teşhis). */
  qualityState(): { tier: QualityTier; auto: boolean };
  /** Bir sonraki kare kayan yıldızı başlatır (test). */
  triggerShootingStar(): void;
  /** Ses durumu ve ayarları (teşhis). */
  audioState(): { available: boolean; running: boolean; music: boolean; sfx: boolean };
  /** Müzik/efekt ayarını değiştirir (test). */
  setAudio(music: boolean, sfx: boolean): void;
}

export interface ScreenPoint {
  x: number;
  y: number;
  /** Nesnenin ekrandaki görsel boyutu (CSS px, uzun kenar). */
  px: number;
  /** Gezegenin arkasında (görünmez) mi? */
  hidden: boolean;
}

export interface ScreenInfo {
  ships: ScreenPoint[];
  harbors: ScreenPoint[];
  villagers: ScreenPoint[];
  villages: ScreenPoint[];
  pearls: ScreenPoint[];
}

declare global {
  interface Window {
    __gelgit?: GameHooks;
  }
}

/**
 * Oyunun dışarıya açtığı küçük "ev sahibi" arayüzü. Bölüm editörü (yalnızca dev) bunu kullanır;
 * oyun kodu editörü hiç bilmez ve editör prod pakete girmez.
 */
export interface GameHost {
  readonly canvas: HTMLCanvasElement;
  readonly camera: THREE.PerspectiveCamera;
  readonly planetRadius: number;
  tideScale(): number;
  /** Verilen bölüm nesnesinden oturumu baştan kurar (HUD ve sim sıfırlanır). */
  loadLevel(level: Level, options?: { paused?: boolean; keepCamera?: boolean }): void;
  /** Sim'i durdurur/sürdürür (render sürer); editörde bölüm donuk görünür. */
  setPaused(paused: boolean): void;
  /** Etkin oturumdaki arazi yüksekliği (gelgit genliği birimi). */
  terrainHeight(dir: Vec3): number;
  /** Her render karesinden sonra çağrılır; döndürülen fonksiyon aboneliği bırakır. */
  onFrame(listener: () => void): () => void;
  /** Bu bölümde HUD'u (hedef/başlık/yeniden başlat) göster/gizle. */
  setHudVisible(visible: boolean): void;
}

export function startGame(canvas: HTMLCanvasElement, uiRoot: HTMLElement): GameHost | null {
  const params = new URLSearchParams(window.location.search);
  const isDebug = params.has('debug');
  const wantsHooks = params.has('hooks');

  let fpsBadge: HTMLDivElement | null = null;
  if (isDebug) {
    fpsBadge = document.createElement('div');
    fpsBadge.className = 'fps-badge';
    fpsBadge.textContent = '-- FPS';
    uiRoot.appendChild(fpsBadge);
  }

  const statusBanner = document.createElement('div');
  statusBanner.className = 'status-banner';
  statusBanner.hidden = true;
  uiRoot.appendChild(statusBanner);

  const showStatus = (message: string): void => {
    statusBanner.textContent = message;
    statusBanner.hidden = false;
  };
  const hideStatus = (): void => {
    statusBanner.hidden = true;
  };

  // Bölüm listesi (geçersiz bölüm verisi ekranda açık hata olarak gösterilir)
  let levels: readonly Level[];
  let firstLevel: Level;
  try {
    levels = listLevels();
    // Geliştirme bölümleri yalnızca `?level=` ile açılır; bölüm sırasına girmez.
    const choice = chooseLevel(window.location.search, [...levels, ...listDevLevels()]);
    firstLevel = choice.level;
    if (choice.warning) {
      console.warn(choice.warning);
    }
  } catch (error) {
    showStatus(
      `Bölüm verisi yüklenemedi: ${error instanceof Error ? error.message : 'bilinmeyen hata'}`,
    );
    return null;
  }

  // Tek kayıt (ilerleme + ayarlar); depolama yoksa bellekte çalışır.
  const save = createSave();

  const tuning: PrototypeTuningState = {
    amp: 1.0,
    tideScale: 0.85,
    response: 2.6,
    depthFalloff: 1.45,
    biolumIntensity: 0.72,
    bloomIntensity: 0.68,
    qualityTier: resolveQualityTier(save.settings().quality),
    deepColor: '#0E3B5C',
    shallowColor: '#3FC1C9',
    foamColor: '#E8F1F2',
    biolumColor: '#5CFFE1',
    skyZenith: '#0B1026',
    skyHorizon: '#2A2F5B',
    moonColor: '#FFF4D6',
  };
  // Canlı değiştirilebilir gemi fiziği (lil-gui); oturumlar bu nesneyi paylaşır.
  const shipTuning: { -readonly [K in keyof ShipTuning]: ShipTuning[K] } = {
    ...DEFAULT_SHIP_TUNING,
  };

  const shipVisual = { showDepthRings: true };
  let showDepthRings = true;

  const quality = getQualityPreset(tuning.qualityTier);
  // Otomatik kalite: yalnızca ayar "otomatik" iken çalışır. Test kancaları (`?hooks`) kare hızını
  // yazılım çiziciyle ölçtüğü için ayarlayıcı orada `?governor` verilmedikçe kapalıdır.
  const governor = createQualityGovernor(
    tuning.qualityTier,
    save.settings().quality === 'auto' && (!wantsHooks || params.has('governor')),
  );
  let gameRenderer: GameRenderer;

  try {
    gameRenderer = new GameRenderer({
      canvas,
      quality,
      onContextLost: () => {
        loop.stop();
        showStatus('Grafik bağlantısı kesildi, yeniden kuruluyor...');
      },
      onContextRestored: () => {
        governor.grace();
        hideStatus();
        post.resize(window.innerWidth, Math.max(1, window.innerHeight));
        loop.start();
      },
    });
  } catch {
    if (fpsBadge) {
      fpsBadge.hidden = true;
    }
    showStatus('Bu tarayıcıda WebGL2 başlatılamadı.');
    return null;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(tuning.skyZenith);

  const orbitCamera = new OrbitCameraController(window.innerWidth, window.innerHeight, {
    fov: 45,
    defaultAzimuth: 0.65,
    defaultElevation: 0.42,
    orbitRadius: MOON_ORBIT_RADIUS,
    moonRadius: MOON_RADIUS,
    fitMargin: 0.04,
    minDistance: 20,
  });

  // Oturumlar arasında paylaşılan render kaynakları
  const sky = createSkyDome(quality, tuning.skyZenith, tuning.skyHorizon);
  scene.add(sky.mesh);
  const shootingStar = createShootingStar();
  scene.add(shootingStar.mesh);

  // Gece tarafı dolgu ışığı: kameradan gelen zayıf yönlü ışık; Ay'a dönük olmayan kara ve dekor
  // (MeshStandardMaterial) siyaha düşmesin. Okyanus kendi gölgelendiricisiyle aydınlanır.
  const fillLight = new THREE.DirectionalLight(FILL_LIGHT_COLOR, FILL_LIGHT_INTENSITY);
  scene.add(fillLight);

  const moonVisual = createMoonVisual(MOON_ORBIT_RADIUS, MOON_RADIUS, tuning.moonColor);
  scene.add(moonVisual.group);

  const post = createPostPipeline(gameRenderer.renderer, scene, orbitCamera.camera, quality);
  post.setBloomIntensity(tuning.bloomIntensity);
  post.resize(window.innerWidth, window.innerHeight);

  // --- Ses: tek AudioContext, ilk dokunuşta kurulur (iOS); sim'den yalnızca okur ---
  const audio = createAudioEngine({
    settings: { music: save.settings().music, sfx: save.settings().sfx },
    onSettingsChange: (s) => save.updateSettings({ music: s.music, sfx: s.sfx }),
  });
  const soundscape = createSoundscape(audio);
  const sfx = createSfx(audio);
  const audioDirector = createAudioDirector((event) => sfx.play(event));

  // --- HUD ve ilerleme ---
  const hud = createHud(uiRoot, {
    onRestart: () => restartLevel(),
    onAgain: () => {
      orbitCamera.reset(); // kazanma sahnesinin yakın çekiminden çık
      restartLevel();
    },
    onRetry: () => restartLevel(),
    onNext: () => {
      const next = nextLevelInOrder(levels, session.level);
      if (next) startLevel(next);
      else {
        // Son bölümden sonra: bölüm haritası
        enterMenu();
        openLevels();
      }
    },
    onMenu: () => enterMenu(),
  });
  hud.setDebugOffset(isDebug);
  const tutorial = createTutorialOverlay(uiRoot);

  // --- Ekran modu: `?level=` / `?editor` menüyü atlar; aksi halde ana ekranla açılır ---
  type Mode = 'menu' | 'playing';
  let mode: Mode = params.has('level') || params.has('editor') ? 'playing' : 'menu';
  /** Ana ekran arka planında Ay'ın yavaşça gezindiği boylam (derece). */
  let menuMoonLon = 10;
  const MENU_MOON_SPEED = 5; // derece/sn
  const MENU_CAMERA_SPIN = 0.07; // rad/sn
  const MENU_ZOOM = 0.78;
  const menus = createMenus(uiRoot, {
    onStart: () => {
      audio.unlock();
      startLevel(continueLevel());
    },
    onOpenLevels: () => openLevels(),
    onPickLevel: (id) => {
      audio.unlock();
      const level = levels.find((l) => l.id === id);
      if (level) startLevel(level);
    },
    onBack: () => menus.showMain({ canContinue: hasProgress() }),
    onOpenSettings: () => settingsView(),
    onChangeSetting: (patch) => {
      if (patch.music !== undefined) {
        audio.setMusicEnabled(patch.music); // kayda onSettingsChange yazar
      }
      if (patch.sfx !== undefined) {
        audio.setSfxEnabled(patch.sfx);
      }
      if (patch.quality !== undefined) {
        save.updateSettings({ quality: patch.quality });
        tuning.qualityTier = resolveQualityTier(patch.quality);
        // "Otomatik": Orta ile başlar ve yeniden ölçülür; elle seçilen kademe sabit kalır
        if (patch.quality === 'auto') governor.reset(tuning.qualityTier, true);
        else governor.setManual(tuning.qualityTier);
        applyQualityTier(tuning.qualityTier);
      }
      if (patch.reducedMotion !== undefined) {
        save.updateSettings({ reducedMotion: patch.reducedMotion });
        applyReducedMotion();
      }
      return settingsView();
    },
    onResetProgress: () => save.resetProgress(),
  });
  /** Azaltılmış hareket: oyuncu seçtiyse o, seçmediyse sistem tercihi. */
  const effectiveReducedMotion = (): boolean => {
    const chosen = save.settings().reducedMotion;
    if (chosen !== null) return chosen;
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  };
  const settingsView = (): SettingsView => {
    const st = save.settings();
    return {
      music: st.music,
      sfx: st.sfx,
      quality: st.quality,
      reducedMotion: effectiveReducedMotion(),
    };
  };
  const applyReducedMotion = (): void => {
    const on = effectiveReducedMotion();
    orbitCamera.reducedMotion = on;
    reducedMotionOn = on;
    shootingStar.mesh.visible = false;
    document.documentElement.classList.toggle('reduce-motion', on);
  };
  const openLevels = (): void => {
    menus.showLevels(
      buildLevelMap(
        levels,
        (id) => save.getBest(id),
        (id) => save.isCleared(id),
        isDebug,
      ),
    );
  };

  // --- Oturum yönetimi ---
  let session!: LevelSession;
  let elapsedSec = 0;
  let previewAlpha = 0;
  // Pointer olayından gelen Ay hedefi; sonraki sim tick'inde World'e girdi olarak verilir.
  let pendingMoonTarget: Vec3 | null = null;
  // Dokunmayla toplanmak istenen inciler; sonraki sim tick'inde girdi olarak verilir.
  const pendingCollect: string[] = [];
  let loseHandled = false;
  // Kazanma: değişiklik sahnesi (kamera yaklaşır), ardından kart açılır
  let winHandled = false;
  let winRevealIn = 0;
  let pendingWin: WinInfo | null = null;
  /** Kamera, bölüm sonu değişikliğine bu kadar sürede yaklaşır (sn). */
  const WIN_SCENE_SECONDS = 1.5;

  const buildSession = (level: Level): LevelSession =>
    createLevelSession(level, {
      planetRadius: PLANET_RADIUS,
      quality: getQualityPreset(tuning.qualityTier),
      tideScale: tuning.tideScale,
      palette: {
        deepColor: tuning.deepColor,
        shallowColor: tuning.shallowColor,
        foamColor: tuning.foamColor,
        biolumColor: tuning.biolumColor,
        skyHorizonColor: tuning.skyHorizon,
        moonColor: tuning.moonColor,
      },
      depthFalloff: tuning.depthFalloff,
      biolumIntensity: tuning.biolumIntensity,
      biolumColor: tuning.biolumColor,
      shipTuning,
      iconParent: uiRoot,
      cleared: new Set(levels.filter((l) => save.isCleared(l.id)).map((l) => l.id)),
    });

  // --- Metinsiz öğretici: bölümün `tutorial` alanı belirler; kaybolunca kayda "görüldü" yazılır ---
  const tutorialEvents: { dragged: boolean; villagerWalked: boolean } = {
    dragged: false,
    villagerWalked: false,
  };
  let tutorialId: ReturnType<typeof tutorialOf> = null;
  let tutorialSeconds = 0;
  let tutorialAnim = 0;
  let reducedMotionOn = false;

  const stopTutorial = (): void => {
    tutorialId = null;
    tutorial.hide();
  };
  const startTutorial = (): void => {
    const id = mode === 'playing' ? tutorialOf(session.level) : null;
    if (id === null || save.tutorialSeen(id)) {
      stopTutorial();
      return;
    }
    const level = session.level;
    const startLon = level.bodies[0]?.start ?? 0;
    let endLon = level.harbors[0]?.at[1] ?? startLon + 60;
    if (Math.abs(endLon - startLon) > 120) endLon = startLon + 90 * Math.sign(endLon - startLon);
    const setup: TutorialSetup = {
      id,
      startLon,
      endLon,
      pathNodes: (level.paths?.nodes ?? []).map((n) => latLonToDir(n[0], n[1])),
    };
    tutorialId = id;
    tutorialSeconds = 0;
    tutorialAnim = 0;
    tutorialEvents.dragged = false;
    tutorialEvents.villagerWalked = false;
    tutorial.show(setup);
  };

  // Ekran konumu yardımcıları (kare başına tahsis yapmaz)
  const tutV = new THREE.Vector3();
  const tutR = new THREE.Vector3();
  const tutEdge = { x: 0, y: 0 };
  const toScreen = (v: THREE.Vector3, out: { x: number; y: number }): void => {
    v.project(orbitCamera.camera);
    out.x = ((v.x + 1) / 2) * window.innerWidth;
    out.y = ((1 - v.y) / 2) * window.innerHeight;
  };
  const tutorialProbe: TutorialProbe = {
    orbitPoint(lonDeg, out) {
      const lon = (lonDeg * Math.PI) / 180;
      tutV.set(Math.cos(lon), 0, Math.sin(lon)).multiplyScalar(MOON_ORBIT_RADIUS);
      toScreen(tutV, out);
    },
    planet(out) {
      tutV.set(0, 0, 0);
      toScreen(tutV, out);
      out.r = planetScreenRadius(
        orbitCamera.camera.position.length(),
        PLANET_RADIUS,
        45,
        window.innerHeight,
      );
    },
    moon(out) {
      const t = session.world.bodies[0]!.target;
      tutV.set(t.x, t.y, t.z).multiplyScalar(MOON_ORBIT_RADIUS);
      toScreen(tutV, out);
    },
    ground(dir, out) {
      tutV.set(dir.x, dir.y, dir.z).multiplyScalar(PLANET_RADIUS + 0.2);
      if (isMoonOccluded(orbitCamera.camera.position, tutV, PLANET_RADIUS * 0.99)) return false;
      toScreen(tutV, out);
      return true;
    },
    village(out) {
      const v = session.world.villages[0];
      if (!v) return false;
      tutV.set(v.pos.x, v.pos.y, v.pos.z).multiplyScalar(PLANET_RADIUS + 0.2);
      if (isMoonOccluded(orbitCamera.camera.position, tutV, PLANET_RADIUS * 0.99)) return false;
      const cam = orbitCamera.camera;
      cam.updateMatrixWorld();
      tutR.setFromMatrixColumn(cam.matrixWorld, 0).multiplyScalar(VILLAGE_RING_RADIUS).add(tutV);
      toScreen(tutV, out);
      toScreen(tutR, tutEdge);
      out.px = 2 * Math.hypot(tutEdge.x - out.x, tutEdge.y - out.y);
      return true;
    },
  };

  /** HUD'u bölümün başlangıç durumuna getirir (kart kapalı, sayaç sıfır, ipucu). */
  const resetHud = (): void => {
    hud.hideWin();
    hud.hideLose();
    loseHandled = false;
    winHandled = false;
    pendingWin = null;
    pendingCollect.length = 0;
    input.setMoonDragEnabled(true);
    hud.setLevel(`${session.level.id} · ${session.level.name}`);
    updateGoalCounter();
    startTutorial();
  };

  /** Bölümün ana hedeflerinden sayaç göstergeleri (yalnızca bölümde bulunan türler). */
  const goalCounters: GoalCounter[] = [];
  const updateGoalCounter = (): void => {
    const world = session.world;
    goalCounters.length = 0;
    let shipsTarget = 0;
    let villagersTarget = 0;
    for (const g of world.goals.primary) {
      if (!g.supported) continue;
      if (g.goal.type === 'shipsDocked') shipsTarget = Math.max(shipsTarget, g.goal.count);
      if (g.goal.type === 'villagersArrived') {
        villagersTarget = Math.max(villagersTarget, g.goal.count);
      }
    }
    if (shipsTarget > 0) {
      let docked = 0;
      for (const ship of world.ships) if (ship.state === 'docked') docked += 1;
      goalCounters.push({ kind: 'ship', current: docked, target: shipsTarget });
    }
    if (villagersTarget > 0) {
      goalCounters.push({
        kind: 'villager',
        current: countArrived(world.villagers),
        target: villagersTarget,
      });
    }
    hud.setGoals(goalCounters);
  };

  let paused = false;
  const frameListeners = new Set<() => void>();

  const loadLevel = (level: Level, keepCamera = false): void => {
    session?.dispose();
    session = buildSession(level);
    soundscape.setChapter(level.chapter);
    audioDirector.reset(session.world);
    scene.add(session.group);
    session.setDepthRingsVisible(showDepthRings);
    pendingMoonTarget = null;
    elapsedSec = 0;
    if (!keepCamera) orbitCamera.reset();
    resetHud();
  };

  /** Kayıtlı ilerleme var mı? (Varsa ana ekranda "Başla" yerine "Devam et" yazar.) */
  const hasProgress = (): boolean =>
    save.lastLevel() !== null || levels.some((l) => save.isCleared(l.id));
  /** "Devam et": son oynanan bölüm; kazanılmışsa sıradaki. Kayıt yoksa ilk kazanılmamış bölüm. */
  const continueLevel = (): Level => {
    const last = levels.find((l) => l.id === save.lastLevel());
    if (last) return save.isCleared(last.id) ? (nextLevelInOrder(levels, last) ?? last) : last;
    return levels.find((l) => !save.isCleared(l.id)) ?? levels[levels.length - 1] ?? firstLevel;
  };

  /** Menüden (ya da bölümler arası) oyuna geçer ve bölümü baştan yükler. */
  const startLevel = (level: Level): void => {
    mode = 'playing';
    menus.hide();
    hud.setVisible(true);
    orbitCamera.autoRotate = 0;
    save.setLastLevel(level.id);
    loadLevel(level);
  };

  /** Ana ekrana döner: arkada yavaş dönen gezegen ve Ay, etkileşimsiz. */
  const enterMenu = (): void => {
    mode = 'menu';
    stopTutorial();
    loadLevel(firstLevel);
    hud.setVisible(false);
    input.setMoonDragEnabled(false);
    menuMoonLon = 10;
    orbitCamera.autoRotate = MENU_CAMERA_SPIN;
    orbitCamera.zoomBy(MENU_ZOOM);
    menus.showMain({ canContinue: hasProgress() });
  };

  const restartLevel = (): void => {
    session.restart();
    audioDirector.reset(session.world);
    pendingMoonTarget = null;
    resetHud();
  };

  const onWon = (): void => {
    winHandled = true;
    const world = session.world;
    const slots = buildStarSlots(world.goals);
    const earned = world.stars ?? 0;
    save.submit(session.level.id, earned);
    stopTutorial();
    soundscape.playResolve();
    input.setMoonDragEnabled(false);
    const info: WinInfo = {
      levelLabel: `${session.level.id} · ${session.level.name}`,
      slots,
      earnedCount: earned,
      afterScene: false,
    };
    // Bölüm sonu sahnesi: gezegende kalıcı değişiklik; kart açılmadan önce kamera ona yaklaşır
    const change = session.applyClear(session.level.id);
    if (change) {
      orbitCamera.focusOn(change.dir);
      pendingWin = { ...info, afterScene: true };
      winRevealIn = WIN_SCENE_SECONDS;
    } else {
      hud.showWin(info);
    }
  };

  // Girdi: Pointer Events (Ay sürükleme + yörünge kamera + pinch zoom)
  const input = createInputController({
    canvas,
    camera: orbitCamera.camera,
    orbitRadius: MOON_ORBIT_RADIUS,
    moonHitRadius: MOON_HIT_RADIUS,
    callbacks: {
      getMoonWorldPos: () => moonVisual.worldPos,
      getMoonTargetDir: () => session.world.bodies[0]!.target,
      onMoonTarget: (dir) => {
        // Kazanma kartı açıkken Ay sürüklemesi kapalıdır
        if (mode === 'playing' && !winHandled && session.world.status !== 'lost') {
          pendingMoonTarget = dir;
        }
      },
      onMoonDragChange: (dragging) => {
        sfx.play(dragging ? 'moonGrab' : 'moonRelease');
        if (dragging) tutorialEvents.dragged = true;
      },
      onCameraOrbit: (dx, dy, minDim) => {
        orbitCamera.orbitBy(dx, dy, minDim);
      },
      onCameraZoom: (factor) => {
        orbitCamera.zoomBy(factor);
      },
      onCameraReset: () => {
        orbitCamera.reset();
      },
      onTapTarget: (x, y) => {
        const world = session.world;
        if (world.status !== 'playing') return false;
        const id = pickPearl(
          world,
          orbitCamera.camera,
          x,
          y,
          window.innerWidth,
          window.innerHeight,
          PLANET_RADIUS,
          tuning.tideScale,
        );
        if (id === null) return false;
        pendingCollect.push(id);
        return true;
      },
    },
  });

  loadLevel(firstLevel);
  applyReducedMotion();
  if (mode === 'menu') enterMenu();

  const applyQualityTier = (tier: QualityTier): void => {
    const preset = getQualityPreset(tier);
    gameRenderer.setQuality(preset);
    session.setQuality(preset);
    sky.setQuality(preset);
    post.setQuality(preset);
    post.resize(window.innerWidth, window.innerHeight);
  };

  // Canlı parametre ayarı (lil-gui) yalnızca ?debug parametresiyle ve dinamik import ile yüklenir
  if (isDebug) {
    void import('../core/debug').then(({ createDebugGui }) => {
      createDebugGui(
        tuning,
        {
          onAmpChange: (amp) => {
            for (const body of session.world.bodies) body.targetAmp = amp;
          },
          onTideScaleChange: (scale) => {
            session.setTideScale(scale);
          },
          onResponseChange: (response) => {
            for (const body of session.world.bodies) body.response = response;
          },
          onDepthFalloffChange: (falloff) => {
            session.ocean.setDepthFalloff(falloff);
          },
          onBiolumIntensityChange: (intensity) => {
            session.ocean.setBiolumIntensity(intensity);
          },
          onBloomIntensityChange: (intensity) => {
            post.setBloomIntensity(intensity);
          },
          onQualityTierChange: (tier) => {
            governor.setManual(tier);
            applyQualityTier(tier);
          },
          onColorsChange: (state) => {
            scene.background = new THREE.Color(state.skyZenith);
            sky.setColors(state.skyZenith, state.skyHorizon);
            moonVisual.setColor(state.moonColor);
            session.ocean.setPalette({
              deepColor: state.deepColor,
              shallowColor: state.shallowColor,
              foamColor: state.foamColor,
              biolumColor: state.biolumColor,
              skyHorizonColor: state.skyHorizon,
              moonColor: state.moonColor,
            });
          },
          onResetCamera: () => {
            orbitCamera.reset();
          },
          onShowDepthRingsChange: (show) => {
            showDepthRings = show;
            session.setDepthRingsVisible(show);
          },
        },
        { tuning: shipTuning, visual: shipVisual },
      );
    });
  }

  const handleResize = (): void => {
    const width = window.innerWidth;
    const height = Math.max(1, window.innerHeight);
    orbitCamera.resize(width, height);
    gameRenderer.resize(width, height);
    post.resize(width, height);
  };

  window.addEventListener('resize', handleResize);

  const loopCallbacks = {
    onTick: (dt: number): void => {
      if (paused) {
        pendingMoonTarget = null;
        pendingCollect.length = 0;
        return;
      }
      elapsedSec += dt;
      if (mode === 'menu') {
        menuMoonLon += MENU_MOON_SPEED * dt;
        pendingMoonTarget = latLonToDir(0, menuMoonLon);
        pendingCollect.length = 0;
      }
      const target = pendingMoonTarget;
      pendingMoonTarget = null;
      session.tick(dt, target, pendingCollect);
      pendingCollect.length = 0;
      if (mode === 'menu') return;
      if (tutorialId === 'sand-walk' && !tutorialEvents.villagerWalked) {
        for (const v of session.world.villagers) {
          if (v.state === 'walking') tutorialEvents.villagerWalked = true;
        }
      }
      audioDirector.observe(session.world);
      updateGoalCounter();
      const world = session.world;
      if (world.status === 'won' && !winHandled) onWon();
      if (world.status === 'lost') {
        if (!loseHandled) {
          loseHandled = true;
          stopTutorial();
          input.setMoonDragEnabled(false);
        }
        // Kısa sel animasyonu (~0.8 sn) bittikten sonra kart açılır
        if (
          !hud.isLoseVisible &&
          world.lostAtTick !== null &&
          world.tick - world.lostAtTick >= LOST_ANIM_TICKS
        ) {
          hud.showLose({ levelLabel: `${session.level.id} · ${session.level.name}` });
        }
      }
    },
    onRender: (alpha: number, frameDt: number): void => {
      const droppedTo = governor.update(frameDt);
      if (droppedTo !== null) {
        tuning.qualityTier = droppedTo;
        applyQualityTier(droppedTo);
      }
      orbitCamera.update(frameDt, input.isDraggingCamera);

      // Ay görseli oyuncunun sürüklediği hedef konumu takip ederken,
      // okyanus ve gemiler gecikmeli body.dir yönünü takip eder.
      const moonBody = session.world.bodies[0]!;
      moonVisual.update(
        moonBody.target.x,
        moonBody.target.y,
        moonBody.target.z,
        input.isDraggingMoon,
        orbitCamera.camera.position,
        PLANET_RADIUS + tuning.tideScale * moonBody.amp,
        frameDt,
      );

      const targetPreview = input.isDraggingMoon ? 1 : 0;
      previewAlpha += (targetPreview - previewAlpha) * Math.min(1, frameDt * 10);

      fillLight.position.copy(orbitCamera.camera.position);
      sky.update(elapsedSec, moonVisual.renderDir);
      if (!orbitCamera.reducedMotion) shootingStar.update(frameDt, orbitCamera.camera);
      soundscape.update(tideActivity(session.world.bodies));
      session.render({
        elapsedSec,
        alpha,
        frameDt,
        moonRenderDir: moonVisual.renderDir,
        previewAlpha,
        camera: orbitCamera.camera,
      });
      if (pendingWin) {
        winRevealIn -= frameDt;
        if (winRevealIn <= 0) {
          hud.showWin(pendingWin);
          pendingWin = null;
        }
      }
      if (tutorialId !== null && mode === 'playing') {
        tutorialSeconds += frameDt;
        tutorialAnim += reducedMotionOn ? frameDt / REDUCED_MOTION_SLOWDOWN : frameDt;
        if (isTutorialDone(tutorialId, tutorialSeconds, tutorialEvents as TutorialEvents)) {
          save.markTutorialSeen(tutorialId);
          stopTutorial();
        } else {
          tutorial.update(tutorialAnim, tutorialProbe);
        }
      }
      post.render();
      for (const listener of frameListeners) listener();
    },
    ...(fpsBadge
      ? {
          onFps: (fps: number): void => {
            if (fpsBadge) {
              fpsBadge.textContent = `${fps} FPS`;
            }
          },
        }
      : {}),
  };

  const loop = createGameLoop(loopCallbacks);

  if (wantsHooks) {
    const renderer = gameRenderer.renderer;
    const loseContextExt = renderer.getContext().getExtension('WEBGL_lose_context');
    window.__gelgit = {
      info: () => ({
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        programs: renderer.info.programs?.length ?? 0,
      }),
      sceneDrawCalls: () => {
        // Post hattı birden çok geçiş çizdiği için yalnızca sahne geçişini ölçeriz.
        renderer.info.autoReset = false;
        renderer.info.reset();
        renderer.render(scene, orbitCamera.camera);
        const calls = renderer.info.render.calls;
        renderer.info.autoReset = true;
        return calls;
      },
      loadLevel: (id) => {
        const level = getLevel(id);
        if (level) startLevel(level);
      },
      restart: restartLevel,
      setView: (az, el, dist) => orbitCamera.setView(az, el, dist),
      setMoonLon: (lonDeg) => {
        pendingMoonTarget = latLonToDir(0, lonDeg);
      },
      levelId: () => session.level.id,
      mode: () => mode,
      worldStatus: () => session.world.status,
      simTime: () => session.world.tick / 60,
      moonLon: () => {
        const t = session.world.bodies[0]!.target;
        return (Math.atan2(t.z, t.x) * 180) / Math.PI;
      },
      orbitScreenPos: (lonDeg) => {
        const p = latLonToDir(0, lonDeg);
        const v = new THREE.Vector3(p.x, p.y, p.z).multiplyScalar(MOON_ORBIT_RADIUS);
        orbitCamera.camera.updateMatrixWorld();
        v.project(orbitCamera.camera);
        return {
          x: ((v.x + 1) / 2) * window.innerWidth,
          y: ((1 - v.y) / 2) * window.innerHeight,
        };
      },
      collected: () => session.world.collectibles.filter((c) => c.collected).map((c) => c.id),
      sceneStats: () => {
        renderer.info.autoReset = false;
        renderer.info.reset();
        renderer.render(scene, orbitCamera.camera);
        const stats = {
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
        };
        renderer.info.autoReset = true;
        return stats;
      },
      advance: (ticks) => {
        for (let i = 0; i < ticks; i += 1) loopCallbacks.onTick(1 / 60);
      },
      triggerShootingStar: () => shootingStar.trigger(),
      audioState: () => ({
        available: audio.available,
        running: audio.isRunning(),
        music: audio.settings().music,
        sfx: audio.settings().sfx,
      }),
      setAudio: (music, sfx) => {
        audio.setMusicEnabled(music);
        audio.setSfxEnabled(sfx);
      },
      setQualityTier: (tier) => {
        tuning.qualityTier = tier;
        governor.setManual(tier);
        applyQualityTier(tier);
      },
      // Eklenti nesnesi baştan alınır: bağlam kayıpken `getExtension` null dönebilir
      loseContext: () => loseContextExt?.loseContext(),
      restoreContext: () => loseContextExt?.restoreContext(),
      statusBanner: () => ({ visible: !statusBanner.hidden, text: statusBanner.textContent ?? '' }),
      qualityState: () => ({ tier: tuning.qualityTier, auto: governor.enabled }),
      groundScreenPos: (latDeg, lonDeg, height) => {
        const d = latLonToDir(latDeg, lonDeg);
        const p = new THREE.Vector3(d.x, d.y, d.z).multiplyScalar(
          PLANET_RADIUS + height * tuning.tideScale,
        );
        orbitCamera.camera.updateMatrixWorld();
        p.project(orbitCamera.camera);
        return { x: ((p.x + 1) / 2) * window.innerWidth, y: ((1 - p.y) / 2) * window.innerHeight };
      },
      screenInfo: () => {
        const cam = orbitCamera.camera;
        cam.updateMatrixWorld();
        const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
        const world = session.world;
        const R = PLANET_RADIUS;
        const project = (d: Vec3, lift: number, size: number): ScreenPoint => {
          const p = new THREE.Vector3(d.x, d.y, d.z).multiplyScalar(R + lift);
          const edge = p.clone().addScaledVector(right, size);
          const hidden = isMoonOccluded(cam.position, p, R * 0.99);
          p.project(cam);
          edge.project(cam);
          const sx = ((p.x + 1) / 2) * window.innerWidth;
          const sy = ((1 - p.y) / 2) * window.innerHeight;
          const ex = ((edge.x + 1) / 2) * window.innerWidth;
          const ey = ((1 - edge.y) / 2) * window.innerHeight;
          return { x: sx, y: sy, px: Math.hypot(ex - sx, ey - sy), hidden };
        };
        return {
          ships: world.ships.map((sh) => project(sh.pos, 0.2, SHIP_LENGTH * SHIP_SCALE)),
          harbors: world.harbors.map((h) =>
            project(h.pos, 0.05, 2 * harborVisualRadius(h.radiusRad, R)),
          ),
          villagers: world.villagers.map((v) => project(v.pos, 0.3, VILLAGER_VISUAL_HEIGHT)),
          villages: world.villages.map((v) => project(v.pos, 0.2, 2 * VILLAGE_RING_RADIUS)),
          pearls: world.collectibles.map((c) => project(c.pos, 0.2, 2 * PEARL_RADIUS)),
        };
      },
      ships: () =>
        session.world.ships.map((sh) => ({
          state: sh.state,
          lat: (Math.asin(sh.pos.y) * 180) / Math.PI,
          lon: (Math.atan2(sh.pos.z, sh.pos.x) * 180) / Math.PI,
        })),
    };
  }

  loop.start();

  return {
    canvas,
    camera: orbitCamera.camera,
    planetRadius: PLANET_RADIUS,
    tideScale: () => tuning.tideScale,
    loadLevel: (level, options) => {
      paused = options?.paused ?? false;
      mode = 'playing';
      menus.hide();
      orbitCamera.autoRotate = 0;
      loadLevel(level, options?.keepCamera ?? false);
    },
    setPaused: (value) => {
      paused = value;
    },
    terrainHeight: (dir) => session.world.terrain(dir),
    onFrame: (listener) => {
      frameListeners.add(listener);
      return () => frameListeners.delete(listener);
    },
    setHudVisible: (visible) => {
      hud.setVisible(visible);
    },
  };
}
