/**
 * Duman testi (Playwright, Faz 4'te resmî test altyapısına taşınacak).
 *
 * `dist/` üzerinde kendi `vite preview` sunucusunu boş bir portta başlatır, işi bitince kapatır
 * (önce `npm run build` gerekir). Chromium'u swiftshader ile açar ve şunları doğrular:
 *   - 18 oyun bölümünün (1-1…1-8, 2-1…2-10) hepsinde başlangıç ekran görüntüsü alınıyor; gemi, liman,
 *     köy ve köylüler varsayılan kamerada ya da en fazla tek kamera dönüşüyle görünüyor ve Ay'ın
 *     görseli onları örtmüyor
 *   - 1-1, 1-2, 1-3, 1-4 gerçek Ay sürüklemesiyle (Pointer Events) çözülüyor, kazanma kartı çıkıyor,
 *     "Sonraki" bir sonraki bölümü açıyor; temsilci bölümler (1-8, 2-4, 2-5, 2-6, 2-9, 2-10) de sürüklemeyle
 *     çözülüyor (gemi, köylü, sel yıldızı ve ikilem bölümleri)
 *   - menü akışı: ana ekran → Başla → 1-1 (el öğreticisi görünür, sürüklenince kaybolur) → kazanma →
 *     Sonraki; HUD ana menü düğmesi → "Devam et"; bölüm haritası (açık/kilitli/yakında, yıldızlar);
 *     ayarlar (müzik, kalite kayda yazılır) ve onaylı ilerleme sıfırlama; depolama yokken de çalışır
 *   - 1-2'nin "kolay yolu" gemiyi karaya oturtuyor ("!" simgesi çıkıyor), yeniden başlat düğmesi çalışıyor
 *   - geçersiz ?level= 1-1 açıyor ve konsola uyarı düşüyor
 *   - localStorage erişimi hata verirken oyun çalışıyor
 *   - 20 yeniden başlatma ve 20 bölüm yüklemesi sonrası renderer.info.memory büyümüyor
 *   - draw call sayısı bütçede (F4.1 efektleri dahil), yüksek kalitede üçgen sayısı < 200k
 *   - 1-1 gerçek sürüklemesinden sonra ses motoru kurulu, ses ayarları kapatılıp açılabiliyor
 *   - dev-koy köylü bölümü: köylüler yürüyüp varıyor (HUD sayacı), inciye gerçek dokunuşla toplanıyor,
 *     köy sular altında kalınca kayıp kartı açılıyor, "Tekrar dene" anında sıfırlıyor, Ay sürüklemesi
 *     kart açıkken kapalı, tekrarlı kayıp/yeniden deneme sonrası bellek büyümüyor
 *   - editör kodu prod `dist/` içinde yok
 *   - konsolda hata / yakalanmamış istisna yok
 * Ekran görüntüleri `screenshots/` klasörüne yazılır (gitignore'da).
 */
import { mkdirSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const ROOT = resolve(import.meta.dirname, '..');
const SHOTS = resolve(ROOT, 'screenshots');
const VIEWPORT = { width: 390, height: 844 };
/**
 * Draw call bütçesi (sahne geçişi): prototip 6 + F2.2 gemi/liman 4 + F3.2 liman ışık sütunu 1 +
 * dekor 2 (ağaç, kaya; adası olan bölümlerde) = en çok 13. Köy görselleri (köylü, lamba, yol, ev,
 * sel halkası, inci, inci parıltısı) en çok +7 ekler.
 */
const MAX_DRAW_CALLS = 14;
const MAX_DRAW_CALLS_VILLAGE = 22;
/**
 * F4.1: biyolüminesans parçacıkları +1, kayan yıldız +1 (aktifken); deniz feneri olan bölümlerde
 * kule + lamba/huzme +2 daha. Toplam artış en çok 4.
 */
const FX_DRAW_CALLS = 2;
const LIGHTHOUSE_DRAW_CALLS = 2;
const MAX_TRIANGLES = 200_000;

/** Editör kodu prod paketine girmemeli (kaynak ve sourcemap dahil); ayırt edici dizgeler. */
const EDITOR_MARKERS = ['Bölüm Editörü', 'ed-toolbar', 'draftToJson', 'Köylü grubu ekle'];

function distFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, name.name);
    if (name.isDirectory()) out.push(...distFiles(full));
    else out.push(full);
  }
  return out;
}

/**
 * Çözüm anahtar kareleri: [tick, hedef boylam°]. tests/levels.test.ts ile aynıdır.
 * `stars`: çözümün kazandığı yıldız sayısı; `village`: köy görselleri (draw call bütçesi yüksek).
 */
const SOLUTIONS = {
  '1-1': [
    [0, 10],
    [60, 10],
    [360, 95],
  ],
  '1-2': [
    [0, 5],
    [60, 5],
    [660, 100],
  ],
  '1-3': [
    [0, -67],
    [60, -67],
    [1200, 183],
  ],
  '1-4': [
    [0, -65],
    [60, -65],
    [360, 28],
    [540, 28],
    [900, 98],
  ],
  '1-5': [
    [0, -70],
    [60, -70],
    [600, 92],
  ],
  '1-6': [
    [0, -12],
    [60, -12],
    [540, 108],
  ],
  '1-7': [
    [0, -12],
    [60, -12],
    [840, 112],
  ],
  '1-8': [
    [0, -60],
    [180, -130],
    [300, -130],
    [900, 60],
  ],
  '2-1': [
    [0, 55],
    [60, 55],
    [300, -35],
  ],
  '2-2': [
    [0, 55],
    [60, 55],
    [300, -36],
  ],
  '2-3': [
    [0, 30],
    [60, 30],
    [260, -58],
    [900, -58],
    [1060, -14],
  ],
  '2-4': [
    [0, 78],
    [60, 78],
    [300, 172],
  ],
  '2-5': [
    [0, -35],
    [780, -35],
    [960, 58],
    [1200, 58],
    [1500, 100],
  ],
  '2-6': [
    [0, -5],
    [40, -30],
    [300, -30],
    [700, 104],
  ],
  '2-7': [
    [0, 70],
    [20, 110],
  ],
  '2-8': [
    [0, 40],
    [60, 40],
    [180, 98],
    [780, 98],
    [900, 148],
  ],
  '2-9': [
    [0, 10],
    [60, 10],
    [360, 90],
    [480, 90],
    [600, 152],
  ],
  '2-10': [
    [0, 10],
    [30, 55],
    [170, 55],
    [230, 90],
    [480, 90],
    [540, 150],
  ],
};
const STARS = {
  '1-1': 1,
  '1-2': 1,
  '1-3': 1,
  '1-4': 1,
  '1-5': 1,
  '1-6': 1,
  '1-7': 1,
  '1-8': 1,
  '2-1': 1,
  '2-2': 1,
  '2-3': 1,
  '2-4': 2,
  '2-5': 1,
  '2-6': 2,
  '2-7': 2,
  '2-8': 1,
  '2-9': 1,
  '2-10': 3,
};
const VILLAGE_LEVELS = new Set(['2-1', '2-2', '2-3', '2-4', '2-5', '2-7', '2-8', '2-9', '2-10']);
const LIGHTHOUSE_LEVELS = new Set(['1-8']);
/** F4.3: kemerli bölümde (2-7) kemer InstancedMesh'i +1 draw call. */
const ARCH_LEVELS = new Set(['2-7']);
const ARCH_DRAW_CALLS = 1;
/** İnci toplamak için ekranda dokunulacak sim tick'i (çözüm sırasında Ay bırakılıp tekrar tutulur). */
const PEARL_TAPS = { '2-6': 240, '2-10': 190 };
/** Oyun sırası: tests/levelSelect.test.ts ile aynı. */
const LEVEL_ORDER = [
  '1-1',
  '1-2',
  '1-3',
  '1-4',
  '1-5',
  '1-6',
  '1-7',
  '1-8',
  '2-1',
  '2-2',
  '2-3',
  '2-4',
  '2-5',
  '2-6',
  '2-7',
  '2-8',
  '2-9',
  '2-10',
];
/** Gerçek sürüklemeyle çözülen zincir ("Sonraki" akışı) ve temsilci bölümler. */
const CHAIN = ['1-1', '1-2', '1-3', '1-4'];
const REPRESENTATIVE = ['1-8', '2-4', '2-5', '2-6', '2-9', '2-10'];
/** Ay görseli ile gemi/köy/köylü merkezi arasındaki en az ekran uzaklığı (px). */
const MIN_MOON_CLEARANCE_PX = 30;

const failures = [];
const fail = (msg) => {
  failures.push(msg);
  console.error(`  HATA: ${msg}`);
};
const check = (cond, msg) => {
  if (!cond) fail(msg);
};
const log = (msg) => console.log(msg);

function freePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.once('error', rej);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => res(port));
    });
  });
}

function lonAt(script, tick) {
  if (tick <= script[0][0]) return script[0][1];
  for (let i = 1; i < script.length; i += 1) {
    const [t1, l1] = script[i];
    if (tick <= t1) {
      const [t0, l0] = script[i - 1];
      return l0 + ((l1 - l0) * (tick - t0)) / (t1 - t0);
    }
  }
  return script[script.length - 1][1];
}

async function openPage(browser, baseUrl, query, { blockStorage = false } = {}) {
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  const warnings = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    else if (m.type() === 'warning') warnings.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  if (blockStorage) {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('blocked', 'SecurityError');
        },
      });
    });
  }
  await page.goto(`${baseUrl}/?hooks&${query}`);
  await page.waitForFunction(() => window.__gelgit !== undefined, null, { timeout: 30000 });
  await page.waitForTimeout(1200);
  return { context, page, errors, warnings };
}

/**
 * Kayan yıldızın geometrisi ilk kez çizildiğinde GPU'ya yüklenir (renderer.info.memory +1). Bellek
 * ölçümünün tabanı bu tek seferlik yüklemeye takılmasın diye yıldız önceden bir kez geçirilir.
 */
async function warmShootingStar(page) {
  const count = () => page.evaluate(() => window.__gelgit.info().geometries);
  const before = await count();
  await page.evaluate(() => window.__gelgit.triggerShootingStar());
  // Yükleme, yıldızın ilk çizildiği karede olur; yavaş yazılım çiziminde bekle (en çok ~12 sn).
  for (let i = 0; i < 40; i += 1) {
    await page.waitForTimeout(300);
    if ((await count()) > before) break;
  }
  await page.waitForTimeout(1500);
}

const hook = (page, fn, ...args) =>
  page.evaluate(([name, a]) => window.__gelgit[name](...a), [fn, args]);

/** Ay'ı gerçek pointer olaylarıyla, sim zamanına bağlı bir anahtar kare dizisine göre sürükler. */
async function dragSolve(page, script, maxWallMs = 180000, pearlTapTick = null) {
  const startPos = await hook(page, 'orbitScreenPos', await hook(page, 'moonLon'));
  await page.mouse.move(startPos.x, startPos.y);
  await page.mouse.down();
  const t0 = Date.now();
  let status = 'playing';
  let tapped = pearlTapTick === null;
  while (Date.now() - t0 < maxWallMs) {
    const tick = (await hook(page, 'simTime')) * 60;
    if (!tapped && tick >= pearlTapTick) {
      // İnci: Ay'ı bırak, inciye dokun, Ay'ı yeniden tut
      tapped = true;
      await page.mouse.up();
      const pearl = (await hook(page, 'screenInfo')).pearls[0];
      if (pearl) await page.mouse.click(pearl.x, pearl.y);
      await page.waitForTimeout(150);
      const grab = await hook(page, 'orbitScreenPos', await hook(page, 'moonLon'));
      await page.mouse.move(grab.x, grab.y);
      await page.mouse.down();
      continue;
    }
    const pos = await hook(page, 'orbitScreenPos', lonAt(script, tick));
    await page.mouse.move(pos.x, pos.y);
    status = await hook(page, 'worldStatus');
    if (status === 'won') break;
    await page.waitForTimeout(30);
  }
  await page.mouse.up();
  return status;
}

async function waitWinCard(page) {
  await page.waitForSelector('.win-card:not([hidden])', { timeout: 15000 });
  await page.waitForTimeout(1300); // kart çıkış animasyonu
}

async function shot(page, name) {
  await page.screenshot({ path: resolve(SHOTS, `${name}.png`) });
  log(`  ekran görüntüsü: screenshots/${name}.png`);
}

async function main() {
  if (!existsSync(resolve(ROOT, 'dist/index.html'))) {
    console.error('dist/ bulunamadı. Önce `npm run build` çalıştır.');
    process.exit(1);
  }
  mkdirSync(SHOTS, { recursive: true });

  const port = await freePort();
  const server = await preview({
    root: ROOT,
    logLevel: 'silent',
    preview: { port, host: '127.0.0.1', strictPort: true, open: false },
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });

  try {
    // 0. Başlangıç görünürlüğü: her bölüm için başlangıç görüntüsü; her şey görünür ve Ay örtmüyor
    log('Başlangıç görünürlüğü (18 bölüm)');
    const view = await openPage(browser, baseUrl, 'level=1-1');
    {
      const p = view.page;
      for (const id of LEVEL_ORDER) {
        log(`- ${id}`);
        await hook(p, 'loadLevel', id);
        await p.waitForTimeout(1800); // kamera sıfırlama animasyonu ve ilk kareler
        check((await hook(p, 'levelId')) === id, `${id}: yanlış bölüm açık`);
        await shot(p, `${id}-start`);
        if (['2-6', '2-7', '2-8', '2-9', '2-10'].includes(id)) await shot(p, `f43-${id}-start`);
        const calls = await hook(p, 'sceneDrawCalls');
        const limit =
          (VILLAGE_LEVELS.has(id) ? MAX_DRAW_CALLS_VILLAGE : MAX_DRAW_CALLS) +
          FX_DRAW_CALLS +
          (LIGHTHOUSE_LEVELS.has(id) ? LIGHTHOUSE_DRAW_CALLS : 0) +
          (ARCH_LEVELS.has(id) ? ARCH_DRAW_CALLS : 0);
        log(`  draw call (sahne geçişi): ${calls}`);
        check(calls <= limit, `${id}: draw call ${calls} > ${limit}`);

        const first = await hook(p, 'screenInfo');
        const moon = await hook(p, 'orbitScreenPos', await hook(p, 'moonLon'));
        for (const kind of ['ships', 'villages', 'villagers']) {
          for (const [i, item] of first[kind].entries()) {
            if (item.hidden) continue;
            const d = Math.hypot(item.x - moon.x, item.y - moon.y);
            check(
              d >= MIN_MOON_CLEARANCE_PX,
              `${id}: ${kind}[${i}] Ay görselinin altında (${Math.round(d)} px)`,
            );
          }
        }
        const kinds = ['ships', 'harbors', 'villages', 'villagers', 'pearls'];
        const hiddenNow = kinds.flatMap((k) =>
          first[k].map((item, i) => (item.hidden ? `${k}[${i}]` : null)).filter(Boolean),
        );
        if (hiddenNow.length > 0) {
          log(`  varsayılan kamerada gizli: ${hiddenNow.join(', ')} -> kamera çevriliyor`);
          // Boş gökyüzünde yatay kaydırma (küçük artışlarla; hızlı tek hamle kamerayı yeterince
          // döndürmüyor). Gizli olan her şey görünene kadar en çok 3 kaydırma.
          let swipes = 0;
          let revealed = false;
          while (swipes < 3 && !revealed) {
            await p.mouse.move(20, 110);
            await p.mouse.down();
            for (let k = 1; k <= 20; k += 1) {
              await p.mouse.move(20 + (340 * k) / 20, 110);
              await p.waitForTimeout(16);
            }
            await p.mouse.up();
            await p.waitForTimeout(1800);
            swipes += 1;
            const now = await hook(p, 'screenInfo');
            revealed = kinds.every((k) =>
              first[k].every((item, i) => !item.hidden || !now[k][i].hidden),
            );
          }
          log(`  ${swipes} kaydırmada görünür oldu`);
          await shot(p, `${id}-rotated`);
          const second = await hook(p, 'screenInfo');
          for (const k of kinds) {
            first[k].forEach((item, i) => {
              check(
                !(item.hidden && second[k][i].hidden),
                `${id}: ${k}[${i}] ne varsayılan ne de çevrilmiş kamerada görünüyor`,
              );
            });
          }
        }
      }
    }
    check(view.errors.length === 0, `Görünürlük turunda konsol hatası: ${view.errors.join(' | ')}`);
    await view.context.close();

    // 1. Gerçek sürükleme ile çözüm: zincir (Sonraki akışı) ve temsilci bölümler
    log('Bölümler: gerçek sürükleme ile çözüm');
    const solveAndCheck = async (page, id) => {
      const status = await dragSolve(page, SOLUTIONS[id], 180000, PEARL_TAPS[id] ?? null);
      check(status === 'won', `${id}: sürükleme ile kazanılamadı (durum: ${status})`);
      await waitWinCard(page);
      const pills = await page.locator('.hud-goal-text').allTextContents();
      check(
        pills.length > 0 &&
          pills.every((t) => {
            const m = /^(\d+)\/(\d+)$/.exec(t);
            return m !== null && m[1] === m[2];
          }),
        `${id}: tüm hedef göstergeleri tam olmalı, bulunan: ${pills.join(',')}`,
      );
      if (id === '1-1') {
        // Gerçek sürükleme ilk dokunuşta ses bağlamını kurmuş olmalı (iOS kuralı); kapatma çalışır
        const a = await hook(page, 'audioState');
        check(a.available, '1-1: ses bağlamı kurulamadı');
        await hook(page, 'setAudio', false, false);
        const off = await hook(page, 'audioState');
        check(!off.music && !off.sfx, '1-1: ses ayarları kapatılamadı');
        await hook(page, 'setAudio', true, true);
        await hook(page, 'triggerShootingStar');
      }
      const stars = await page.locator('.win-star.is-earned').count();
      check(stars === STARS[id], `${id}: ${STARS[id]} yıldız beklenir, bulunan: ${stars}`);
      check((await page.locator('.win-star').count()) === 3, `${id}: üç yıldız yuvası görünmeli`);
      await shot(page, `${id}-won`);

      const stored = await page.evaluate(() => localStorage.getItem('gelgit.save.v1'));
      check(
        stored !== null && JSON.parse(stored).stars[id] === STARS[id],
        `${id}: ilerleme localStorage'a yazılmadı (${stored})`,
      );

      // Kart açıkken Ay sürüklemesi kapalı. Sürükleme noktaları kart düğmelerinin üstüne düşerse (kart
      // düğmeleri tıklamayı yutar, "Tekrar" bölümü sıfırlar) başka bir kayma seçilir.
      const before = await hook(page, 'moonLon');
      const buttons = [];
      for (const b of await page.locator('.win-card:not([hidden]) .win-btn').all()) {
        const box = await b.boundingBox();
        if (box !== null) buttons.push(box);
      }
      const onButton = (pt) =>
        buttons.some(
          (b) => pt.x >= b.x && pt.x <= b.x + b.width && pt.y >= b.y && pt.y <= b.y + b.height,
        );
      const mp = await hook(page, 'orbitScreenPos', before);
      let away = null;
      for (const delta of [40, -40, 70, -70]) {
        const candidate = await hook(page, 'orbitScreenPos', before + delta);
        if (!onButton(mp) && !onButton(candidate)) {
          away = candidate;
          break;
        }
      }
      if (away === null) {
        log(`  (${id}: Ay kart düğmelerinin altında kaldığı için sürükleme denetimi atlandı)`);
      } else {
        await page.mouse.move(mp.x, mp.y);
        await page.mouse.down();
        await page.mouse.move(away.x, away.y, { steps: 6 });
        await page.mouse.up();
        await page.waitForTimeout(300);
        const after = await hook(page, 'moonLon');
        check(
          Math.abs(after - before) < 0.5,
          `${id}: kart açıkken Ay sürüklendi (${before} → ${after})`,
        );
      }
    };

    const flow = await openPage(browser, baseUrl, 'level=1-1');
    const { page } = flow;
    for (const id of CHAIN) {
      log(`- ${id}`);
      check((await hook(page, 'levelId')) === id, `${id}: yanlış bölüm açık`);
      await solveAndCheck(page, id);
      await page.click('.win-btn.is-primary'); // Sonraki
      await page.waitForTimeout(600);
      const nextId = LEVEL_ORDER[(LEVEL_ORDER.indexOf(id) + 1) % LEVEL_ORDER.length];
      check((await hook(page, 'levelId')) === nextId, `${id}: "Sonraki" ${nextId} açmalı`);
      check((await page.locator('.win-card:not([hidden])').count()) === 0, `${id}: kart kapanmalı`);
    }
    for (const id of REPRESENTATIVE) {
      log(`- ${id} (temsilci)`);
      await hook(page, 'loadLevel', id);
      await page.waitForTimeout(1500);
      check((await hook(page, 'levelId')) === id, `${id}: yanlış bölüm açık`);
      check((await page.locator('.win-card:not([hidden])').count()) === 0, `${id}: kart kapanmalı`);
      await solveAndCheck(page, id);
    }
    check(flow.errors.length === 0, `Çözüm akışında konsol hatası: ${flow.errors.join(' | ')}`);

    // Son bölüm (2-10) kazanıldı: "Sonraki" bölüm haritasına döner (sıradaki bölüm yok)
    await page.click('.win-btn.is-primary');
    await page.waitForTimeout(600);
    check((await hook(page, 'mode')) === 'menu', '2-10\'dan sonra "Sonraki" menüye dönmeli');
    check(
      (await page.locator('.menu-levels:not([hidden])').count()) === 1,
      "2-10'dan sonra bölüm haritası açılmalı",
    );
    // Fener festivali: 2-10 kazanıldığı için bölümde kurulu olmalı (ekran görüntüsü)
    await hook(page, 'loadLevel', '2-10');
    await page.waitForTimeout(2500);
    await shot(page, 'f43-festival');
    await hook(page, 'loadLevel', '1-1');
    await page.waitForTimeout(600);

    // "Tekrar" bölümü sıfırlar (şu an 1-1 açık)
    await dragSolve(page, SOLUTIONS['1-1']);
    await waitWinCard(page);
    await page.click('.win-btn:not(.is-primary)');
    await page.waitForTimeout(400);
    check((await hook(page, 'worldStatus')) === 'playing', '"Tekrar" bölümü sıfırlamadı');
    check(
      (await page.locator('.win-card:not([hidden])').count()) === 0,
      '"Tekrar" kartı kapatmalı',
    );
    check(
      (await page.textContent('.hud-goal-text')) === '0/1',
      '"Tekrar" sonrası sayaç 0/1 olmalı',
    );
    await flow.context.close();

    // 1b. Menü akışı: ana ekran → Başla → 1-1 (öğretici) → kazanma → Sonraki; bölümler, ayarlar
    log('Menü akışı: ana ekran → Başla → 1-1 → kazanma → Sonraki');
    const menu = await openPage(browser, baseUrl, '');
    {
      const p = menu.page;
      const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('gelgit.save.v1')));
      check((await hook(p, 'mode')) === 'menu', 'Menü: ana ekranla açılmalı');
      check((await p.textContent('.menu-title')) === 'Gelgit', 'Menü: oyun adı görünmüyor');
      check((await p.textContent('.menu-btn.is-primary')) === 'Başla', 'Menü: "Başla" yazmalı');
      await shot(p, 'f42-menu');
      await p.click('.menu-btn.is-primary');
      await p.waitForTimeout(800);
      check((await hook(p, 'mode')) === 'playing', 'Başla: oyuna geçmeli');
      check((await hook(p, 'levelId')) === '1-1', 'Başla: 1-1 açılmalı');
      check((await p.locator('.menu:not([hidden])').count()) === 0, 'Başla: menü kapanmalı');
      check(
        (await p.locator('.tut:not(.is-hidden) .tut-hand').count()) === 1,
        '1-1: el öğreticisi görünmeli',
      );
      await shot(p, 'f42-tutorial-1-1');
      await solveAndCheck(p, '1-1');
      check((await p.locator('.tut:not(.is-hidden)').count()) === 0, '1-1: öğretici kaybolmalı');
      check((await saved()).tutorialsSeen.includes('drag-moon'), 'Öğretici "görüldü" yazılmadı');
      await p.click('.win-btn.is-primary'); // Sonraki
      await p.waitForTimeout(600);
      check((await hook(p, 'levelId')) === '1-2', 'Menü akışı: "Sonraki" 1-2 açmalı');

      // Ana menü düğmesi → "Devam et"; bölüm haritası
      await p.click('.hud-btn[aria-label="Ana menü"]');
      await p.waitForTimeout(600);
      check((await hook(p, 'mode')) === 'menu', 'HUD ana menü düğmesi menüye dönmeli');
      check(
        (await p.textContent('.menu-btn.is-primary')) === 'Devam et',
        'İlerleme varken "Devam et" yazmalı',
      );
      await p.click('.menu-secondary .menu-btn:first-child'); // Bölümler
      await p.waitForTimeout(400);
      const openCards = await p.locator('.level-card.is-open').count();
      const lockedCards = await p.locator('.level-card.is-locked:disabled').count();
      const soonCards = await p.locator('.level-card.is-soon:disabled').count();
      check(openCards === 2, `Bölümler: 2 açık bölüm beklenir (1-1, 1-2), bulunan ${openCards}`);
      check(lockedCards === 16, `Bölümler: 16 kilitli bölüm beklenir, bulunan ${lockedCards}`);
      check(soonCards === 0, `Bölümler: "yakında" yuvası kalmamalı, bulunan ${soonCards}`);
      check(
        (await p.locator('.level-card.is-open').first().textContent()).includes('★'),
        'Bölümler: kazanılan yıldız görünmeli',
      );
      await shot(p, 'f42-levels');
      await p.locator('.level-card.is-open').nth(1).click();
      await p.waitForTimeout(600);
      check((await hook(p, 'levelId')) === '1-2', 'Bölüm kartı 1-2 açmalı');
      check((await hook(p, 'mode')) === 'playing', 'Bölüm kartı oyuna geçmeli');

      // Ayarlar: müzik kapat (kayda yazılır), ilerlemeyi sıfırla (onaylı)
      await p.click('.hud-btn[aria-label="Ana menü"]');
      await p.waitForTimeout(400);
      await p.click('.menu-secondary .menu-btn:nth-child(2)'); // Ayarlar
      await p.waitForTimeout(300);
      await shot(p, 'f42-settings');
      await p.locator('.setting-toggle').first().click(); // Müzik
      check((await hook(p, 'audioState')).music === false, 'Ayarlar: müzik kapanmalı');
      check((await saved()).settings.music === false, 'Ayarlar: müzik ayarı kayda yazılmalı');
      await p.locator('.setting-seg-btn').nth(3).click(); // Yüksek
      check((await saved()).settings.quality === 'high', 'Ayarlar: kalite kayda yazılmalı');
      await p.click('.menu-btn.is-danger'); // İlerlemeyi sıfırla
      check(
        (await p.locator('.setting-confirm:not([hidden])').count()) === 1,
        'Sıfırlama onay sorusu açılmalı',
      );
      check(Object.keys((await saved()).stars).length === 1, 'Onaydan önce ilerleme silinmemeli');
      await p.click('.setting-confirm .menu-btn.is-danger'); // Evet, sil
      check(Object.keys((await saved()).stars).length === 0, 'Sıfırlama ilerlemeyi silmeli');
      check((await saved()).settings.music === false, 'Sıfırlama ayarları korumalı');
      await p.click('.menu-settings .menu-back');
      await p.waitForTimeout(300);
      check((await p.textContent('.menu-btn.is-primary')) === 'Başla', 'Sıfırlama sonrası "Başla"');
    }
    check(menu.errors.length === 0, `Menü akışı: konsol hatası: ${menu.errors.join(' | ')}`);
    await menu.context.close();

    // 2. 1-2 kolay yol: gemi resifte karaya oturur, "!" simgesi çıkar; yeniden başlat çalışır
    log('1-2 kolay yol (karaya oturma) ve yeniden başlat');
    const easy = await openPage(browser, baseUrl, 'level=1-2');
    {
      const p = easy.page;
      const moonPos = await hook(p, 'orbitScreenPos', await hook(p, 'moonLon'));
      const target = await hook(p, 'orbitScreenPos', 100);
      await p.mouse.move(moonPos.x, moonPos.y);
      await p.mouse.down();
      await p.mouse.move(target.x, target.y, { steps: 4 });
      await p.mouse.up();
      await p.waitForFunction(
        () => window.__gelgit.ships().some((s) => s.state === 'grounded'),
        null,
        { timeout: 120000 },
      );
      await p.waitForTimeout(1500);
      const iconVisible = await p.locator('.world-icon').first().isVisible();
      check(iconVisible, '1-2: karaya oturmuş gemi için "!" simgesi görünmüyor');
      await shot(p, '1-2-grounded');
      // Yeniden başlat düğmesi oyun sırasında çalışır
      await p.click('.hud-btn');
      await p.waitForTimeout(500);
      const ships = await hook(p, 'ships');
      check(ships[0].state === 'floating', 'Yeniden başlat sonrası gemi yüzmüyor');
      check(!(await p.locator('.world-icon').first().isVisible()), '"!" simgesi temizlenmedi');
    }
    check(easy.errors.length === 0, `1-2 kolay yol: konsol hatası: ${easy.errors.join(' | ')}`);
    await easy.context.close();

    // 3. Geçersiz bölüm id'si
    log('Geçersiz ?level=');
    const bad = await openPage(browser, baseUrl, 'level=9-9');
    check((await hook(bad.page, 'levelId')) === '1-1', 'Geçersiz id 1-1 açmalı');
    check(
      bad.warnings.some((w) => w.includes('9-9')),
      'Geçersiz id için konsol uyarısı yok',
    );
    check(bad.errors.length === 0, `Geçersiz id: konsol hatası: ${bad.errors.join(' | ')}`);
    await bad.context.close();

    // 4. localStorage hata verirken oyun çalışır
    log('localStorage engelli (gizli sekme benzeri)');
    const blocked = await openPage(browser, baseUrl, 'level=1-1', { blockStorage: true });
    {
      const p = blocked.page;
      const t0 = await hook(p, 'simTime');
      await p.waitForTimeout(800);
      check((await hook(p, 'simTime')) > t0, 'localStorage engelliyken sim ilerlemiyor');
      await hook(p, 'setMoonLon', 95);
      await p.waitForFunction(() => window.__gelgit.worldStatus() === 'won', null, {
        timeout: 120000,
      });
      await waitWinCard(p);
      await shot(p, 'storage-blocked-won');
    }
    check(
      blocked.errors.length === 0,
      `Depolama engelli: konsol hatası: ${blocked.errors.join(' | ')}`,
    );
    await blocked.context.close();

    // 4b. Depolama yokken menüden tüm akış: Başla → 1-1 → kazanma → kart
    log('localStorage engelli: ana ekran → Başla → kazanma');
    const blockedMenu = await openPage(browser, baseUrl, '', { blockStorage: true });
    {
      const p = blockedMenu.page;
      check((await hook(p, 'mode')) === 'menu', 'Depolama yok: ana ekran açılmalı');
      await p.click('.menu-btn.is-primary');
      await p.waitForTimeout(600);
      check((await hook(p, 'levelId')) === '1-1', 'Depolama yok: Başla 1-1 açmalı');
      await hook(p, 'setMoonLon', 95);
      await p.waitForFunction(() => window.__gelgit.worldStatus() === 'won', null, {
        timeout: 120000,
      });
      await waitWinCard(p);
      await p.click('.win-btn.is-primary');
      await p.waitForTimeout(600);
      check((await hook(p, 'levelId')) === '1-2', 'Depolama yok: "Sonraki" 1-2 açmalı');
    }
    check(
      blockedMenu.errors.length === 0,
      `Depolama engelli menü akışı: konsol hatası: ${blockedMenu.errors.join(' | ')}`,
    );
    await blockedMenu.context.close();

    // 5. Köylü bölümü (dev-koy): yürüme, inci dokunuşu, kayıp akışı
    log('dev-koy: köylüler, inci dokunuşu, kayıp akışı');
    const koy = await openPage(browser, baseUrl, 'level=dev-koy');
    {
      const p = koy.page;
      check((await hook(p, 'levelId')) === 'dev-koy', 'dev-koy açılmadı');
      const pills = await p.locator('.hud-goal-text').allTextContents();
      check(
        pills.length === 2 && pills[0] === '0/1' && pills[1] === '0/3',
        `dev-koy hedef göstergeleri 0/1 ve 0/3 olmalı: ${pills.join(',')}`,
      );
      const calls = await hook(p, 'sceneDrawCalls');
      log(`  draw call (sahne geçişi): ${calls}`);
      check(
        calls <= MAX_DRAW_CALLS_VILLAGE + FX_DRAW_CALLS,
        `dev-koy: draw call ${calls} > ${MAX_DRAW_CALLS_VILLAGE + FX_DRAW_CALLS}`,
      );
      // Köylüler Ay uzaktayken (başlangıç boylamı 140) yürüyüp varır
      await hook(p, 'advance', 120);
      await shot(p, 'dev-koy-walking');
      await hook(p, 'advance', 600);
      const arrived = await p.locator('.hud-goal-text').nth(1).textContent();
      check(arrived === '3/3', `dev-koy: üç köylü varmalı, sayaç: ${arrived}`);
      // İnciye gerçek dokunuşla topla (açıkta: Ay uzakta)
      await p.waitForTimeout(400);
      const info = await hook(p, 'screenInfo');
      const pearl = info.pearls[0];
      check(pearl && !pearl.hidden, 'dev-koy: inci ekranda görünmeli');
      await p.mouse.click(pearl.x, pearl.y);
      await p.waitForTimeout(800);
      const collected = await hook(p, 'collected');
      check(collected.includes('pearl'), 'inciye dokunmak onu toplamadı');
      await shot(p, 'dev-koy-pearl');
    }
    check(koy.errors.length === 0, `dev-koy: konsol hatası: ${koy.errors.join(' | ')}`);
    await koy.context.close();

    // Kayıp: köyün üstüne Ay çekilir, sel dolar, kart açılır, "Tekrar dene" sıfırlar
    const lose = await openPage(browser, baseUrl, 'level=dev-koy');
    {
      const p = lose.page;
      await hook(p, 'setMoonLon', 72);
      for (let i = 0; i < 200 && (await hook(p, 'worldStatus')) !== 'lost'; i += 1) {
        await hook(p, 'advance', 10);
      }
      check((await hook(p, 'worldStatus')) === 'lost', 'dev-koy: köy sular altında kalmadı');
      await hook(p, 'advance', 70);
      await p.waitForSelector('.lose-card:not([hidden])', { timeout: 10000 });
      await p.waitForTimeout(500);
      await shot(p, 'dev-koy-lost');
      const before = await hook(p, 'moonLon');
      const mp = await hook(p, 'orbitScreenPos', before);
      const away = await hook(p, 'orbitScreenPos', before + 40);
      await p.mouse.move(mp.x, mp.y);
      await p.mouse.down();
      await p.mouse.move(away.x, away.y, { steps: 6 });
      await p.mouse.up();
      await p.waitForTimeout(300);
      check(
        Math.abs((await hook(p, 'moonLon')) - before) < 0.5,
        'kayıp kartı açıkken Ay sürüklendi',
      );
      const box = await p.locator('.lose-retry').boundingBox();
      check(box && box.height >= 44 && box.width >= 44, '"Tekrar dene" düğmesi en az 44 px olmalı');
      await p.click('.lose-retry');
      await p.waitForTimeout(100);
      check((await hook(p, 'worldStatus')) === 'playing', '"Tekrar dene" bölümü sıfırlamadı');
      check(
        (await p.locator('.lose-card:not([hidden])').count()) === 0,
        '"Tekrar dene" kartı kapatmalı',
      );
      check(
        (await p.textContent('.hud-goal-text')) === '0/1',
        '"Tekrar dene" sonrası sayaç sıfırlanmalı',
      );
    }
    check(lose.errors.length === 0, `Kayıp akışı: konsol hatası: ${lose.errors.join(' | ')}`);
    await lose.context.close();

    // 5b. PWA: manifest, ikonlar, SW; çevrimdışı yeniden yükleme oyunu açıyor
    log('PWA: manifest, ikonlar ve çevrimdışı açılış');
    {
      const dist = resolve(ROOT, 'dist');
      const manifestPath = resolve(dist, 'manifest.webmanifest');
      check(existsSync(manifestPath), 'dist/manifest.webmanifest yok');
      check(existsSync(resolve(dist, 'sw.js')), 'dist/sw.js yok');
      if (existsSync(manifestPath)) {
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
        check(manifest.name === 'Gelgit', 'manifest adı "Gelgit" olmalı');
        check(manifest.display === 'standalone', 'manifest display standalone olmalı');
        check(manifest.orientation === 'portrait', 'manifest orientation portrait olmalı');
        check(manifest.theme_color === '#0B1026', 'manifest tema rengi #0B1026 olmalı');
        const sizes = manifest.icons.map((i) => `${i.sizes}${i.purpose ? `:${i.purpose}` : ''}`);
        for (const want of ['192x192', '512x512', '512x512:maskable']) {
          check(sizes.includes(want), `manifest ikonu eksik: ${want}`);
        }
        for (const icon of manifest.icons) {
          check(existsSync(resolve(dist, icon.src)), `ikon dosyası yok: ${icon.src}`);
        }
      }
      check(existsSync(resolve(dist, 'icons/apple-touch-icon.png')), 'apple-touch-icon yok');
      const pwaContext = await browser.newContext({ viewport: VIEWPORT });
      const pwa = await pwaContext.newPage();
      const pwaErrors = [];
      pwa.on('console', (m) => {
        if (m.type() === 'error') pwaErrors.push(m.text());
      });
      pwa.on('pageerror', (e) => pwaErrors.push(`pageerror: ${e.message}`));
      await pwa.goto(`${baseUrl}/?hooks&level=1-1`);
      await pwa.waitForFunction(() => window.__gelgit !== undefined, null, { timeout: 30000 });
      const swReady = await pwa.evaluate(async () => {
        const reg = await navigator.serviceWorker.ready;
        return reg.active !== null;
      });
      check(swReady, 'service worker etkinleşmedi');
      // İlk yüklemede SW sayfayı `clientsClaim` ile devralır; yoksa bir kez yenile
      await pwa.reload();
      await pwa.waitForFunction(() => window.__gelgit !== undefined, null, { timeout: 30000 });
      check(
        await pwa.evaluate(() => navigator.serviceWorker.controller !== null),
        'sayfa service worker denetiminde değil',
      );
      await pwaContext.setOffline(true);
      await pwa.reload();
      await pwa.waitForFunction(() => window.__gelgit !== undefined, null, { timeout: 30000 });
      check((await hook(pwa, 'levelId')) === '1-1', 'çevrimdışı yeniden yükleme 1-1 açmalı');
      await pwa.waitForTimeout(800);
      await shot(pwa, 'f43-offline');
      check(pwaErrors.length === 0, `PWA: konsol hatası: ${pwaErrors.join(' | ')}`);
      await pwaContext.close();
    }

    // 5c. Otomatik kalite: yazılım çizicide fps düşük → Orta'dan Düşük'e iner; elle seçim sabit kalır
    log('Otomatik kalite ayarlayıcı');
    {
      const gov = await openPage(browser, baseUrl, 'governor&level=1-1');
      const p = gov.page;
      const start = await hook(p, 'qualityState');
      check(start.auto, 'otomatik kalite: ayar "otomatik" iken ayarlayıcı açık olmalı');
      let tier = start.tier;
      for (let i = 0; i < 40 && tier === 'medium'; i += 1) {
        await p.waitForTimeout(500);
        tier = (await hook(p, 'qualityState')).tier;
      }
      check(tier === 'low', `otomatik kalite: yavaş çizicide Düşük beklenir, bulunan: ${tier}`);
      await p.waitForTimeout(1500);
      await shot(p, 'f43-quality-low');
      await hook(p, 'setQualityTier', 'high');
      await p.waitForTimeout(6000);
      const manual = await hook(p, 'qualityState');
      check(
        manual.tier === 'high' && !manual.auto,
        `elle seçilen kademe sabit kalmalı: ${JSON.stringify(manual)}`,
      );
      check(gov.errors.length === 0, `otomatik kalite: konsol hatası: ${gov.errors.join(' | ')}`);
      await gov.context.close();
    }

    // 5d. WebGL bağlam kaybı: bant çıkar, sim durur; geri gelince sahne yeniden kurulur ve oyun sürer
    log('WebGL bağlam kaybı ve geri gelişi');
    {
      const lost = await openPage(browser, baseUrl, 'level=2-5');
      const p = lost.page;
      await hook(p, 'advance', 120);
      const tickBefore = await hook(p, 'simTime');
      await hook(p, 'loseContext');
      await p.waitForTimeout(800);
      const banner = await hook(p, 'statusBanner');
      check(banner.visible, 'bağlam kaybında durum bandı görünmeli');
      const frozen = await hook(p, 'simTime');
      await p.waitForTimeout(500);
      check((await hook(p, 'simTime')) === frozen, 'bağlam kayıpken sim durmalı');
      await hook(p, 'restoreContext');
      for (let i = 0; i < 40 && (await hook(p, 'statusBanner')).visible; i += 1) {
        await p.waitForTimeout(250);
      }
      check(!(await hook(p, 'statusBanner')).visible, 'bağlam gelince durum bandı kapanmalı');
      await p.waitForTimeout(1500);
      const tickAfter = await hook(p, 'simTime');
      check(tickAfter > tickBefore, `oyun kaldığı tick'ten sürmeli (${tickBefore} → ${tickAfter})`);
      check((await hook(p, 'levelId')) === '2-5', 'bağlam sonrası bölüm aynı kalmalı');
      await shot(p, 'f43-context-restored');
      // Sahne gerçekten yeniden çiziliyor mu: tek renk bir ekran PNG olarak çok küçük sıkışır
      // (WebGL tuvali preserveDrawingBuffer olmadan 2D'ye kopyalanamaz; ekran görüntüsü güvenilir)
      const png = await p.screenshot();
      check(png.length > 60000, `bağlam sonrası ekran boş görünüyor (${png.length} bayt)`);
      // Kayıp/geri dönüş döngüsünde sızıntı yok ve konsol temiz (GL uyarıları hariç)
      check(lost.errors.length === 0, `bağlam kaybı: konsol hatası: ${lost.errors.join(' | ')}`);
      await lost.context.close();
    }

    // 5e. Hata sınırı: yakalanmamış istisna "yeniden yükle" bandını gösterir ve konsola yazılır
    log('Hata sınırı bandı');
    {
      const eb = await openPage(browser, baseUrl, 'level=1-1');
      const p = eb.page;
      const logged = [];
      p.on('console', (m) => {
        if (m.type() === 'error') logged.push(m.text());
      });
      check((await p.locator('.error-banner').count()) === 0, 'hata yokken bant görünmemeli');
      await p.evaluate(() => {
        setTimeout(() => {
          throw new Error('smoke-test-hatası');
        }, 0);
      });
      await p.waitForSelector('.error-banner', { timeout: 5000 });
      check(
        (await p.textContent('.error-banner')) === 'Bir şeyler ters gitti — yeniden yükle',
        'hata bandı metni yanlış',
      );
      check(
        logged.some((t) => t.includes('Beklenmeyen hata')),
        'hata konsola yazılmalı',
      );
      await shot(p, 'f43-error-banner');
      await eb.context.close();
    }

    // 6. Üçgen bütçesi (yüksek kalite) ve editörün prod paketinde olmaması
    log('Üçgen bütçesi ve editör dışlama');
    const tri = await openPage(browser, baseUrl, 'level=dev-koy');
    {
      await hook(tri.page, 'setQualityTier', 'high');
      await tri.page.waitForTimeout(500);
      const stats = await hook(tri.page, 'sceneStats');
      log(`  yüksek kalite: ${stats.calls} draw call, ${stats.triangles} üçgen`);
      check(stats.triangles < MAX_TRIANGLES, `üçgen sayısı ${stats.triangles} ≥ ${MAX_TRIANGLES}`);
    }
    await tri.context.close();
    for (const file of distFiles(resolve(ROOT, 'dist'))) {
      const text = readFileSync(file, 'utf8');
      for (const marker of EDITOR_MARKERS) {
        check(!text.includes(marker), `editör dizgesi prod pakette: "${marker}" (${file})`);
      }
    }

    // 7. Bellek: 20 yeniden başlatma + 20 bölüm yüklemesi (kayıp/yeniden deneme dahil)
    log('Bellek (renderer.info.memory)');
    const mem = await openPage(browser, baseUrl, 'level=1-1');
    {
      const p = mem.page;
      const info = () => hook(p, 'info');
      await hook(p, 'sceneDrawCalls'); // varyant programları derlensin
      await warmShootingStar(p);
      const base = await info();
      for (let i = 0; i < 20; i += 1) {
        await hook(p, 'restart');
        await p.waitForTimeout(40);
      }
      const afterRestart = await info();
      for (let i = 0; i < 20; i += 1) {
        await hook(p, 'loadLevel', ['1-1', '1-5', '2-3', '1-8', '2-4'][i % 5]);
        await p.waitForTimeout(60);
      }
      await hook(p, 'loadLevel', '1-1');
      await p.waitForTimeout(200);
      const afterLoads = await info();
      log(`  başlangıç:           geometries=${base.geometries} textures=${base.textures}`);
      log(
        `  20 yeniden başlatma: geometries=${afterRestart.geometries} textures=${afterRestart.textures}`,
      );
      log(
        `  20 bölüm yükleme:    geometries=${afterLoads.geometries} textures=${afterLoads.textures}`,
      );
      for (const [name, v] of [
        ['yeniden başlatma', afterRestart],
        ['bölüm yükleme', afterLoads],
      ]) {
        check(
          v.geometries === base.geometries && v.textures === base.textures,
          `20 ${name} sonrası bellek sayıları değişti`,
        );
      }
    }
    check(mem.errors.length === 0, `Bellek testi: konsol hatası: ${mem.errors.join(' | ')}`);
    await mem.context.close();

    // Tüm bölümleri art arda açmak: ikinci ve üçüncü turda her bölümün bellek sayıları aynı kalmalı
    log(`Bellek: ${LEVEL_ORDER.length} bölümü art arda açma (3 tur)`);
    const memAll = await openPage(browser, baseUrl, 'level=1-1');
    {
      const p = memAll.page;
      const info = () => hook(p, 'info');
      await hook(p, 'sceneDrawCalls');
      await warmShootingStar(p);
      const pass = async () => {
        const out = {};
        for (const id of LEVEL_ORDER) {
          await hook(p, 'loadLevel', id);
          await p.waitForTimeout(120);
          out[id] = await info();
        }
        return out;
      };
      await pass(); // ısınma: tembel yüklemeler ve shader varyantları
      await hook(p, 'loadLevel', '1-1');
      await p.waitForTimeout(200);
      const base = await info();
      const second = await pass();
      const third = await pass();
      await hook(p, 'loadLevel', '1-1');
      await p.waitForTimeout(200);
      const end = await info();
      for (const id of LEVEL_ORDER) {
        check(
          second[id].geometries === third[id].geometries &&
            second[id].textures === third[id].textures,
          `${id}: tur sonrası bellek büyüdü (${JSON.stringify(second[id])} → ${JSON.stringify(third[id])})`,
        );
      }
      log(`  başlangıç: geometries=${base.geometries} textures=${base.textures}`);
      log(
        `  ${LEVEL_ORDER.length * 3} yükleme sonrası: geometries=${end.geometries} textures=${end.textures}`,
      );
      check(
        end.geometries === base.geometries && end.textures === base.textures,
        'tüm bölümleri gezdikten sonra bellek sayıları değişti',
      );
    }
    check(
      memAll.errors.length === 0,
      `Bellek (tüm bölümler): konsol hatası: ${memAll.errors.join(' | ')}`,
    );
    await memAll.context.close();

    // Köylü bölümünde de aynı ölçüm: 20 yeniden başlatma, 20 kayıp → "Tekrar dene", bölüm yüklemeleri
    log('Bellek: dev-koy (kayıp / tekrar dene döngüleri)');
    const memKoy = await openPage(browser, baseUrl, 'level=dev-koy');
    {
      const p = memKoy.page;
      const info = () => hook(p, 'info');
      await hook(p, 'sceneDrawCalls');
      await warmShootingStar(p);
      const base = await info();
      for (let i = 0; i < 20; i += 1) {
        await hook(p, 'restart');
        await p.waitForTimeout(30);
      }
      const afterRestart = await info();
      for (let i = 0; i < 20; i += 1) {
        await hook(p, 'setMoonLon', 72);
        for (let k = 0; k < 200 && (await hook(p, 'worldStatus')) !== 'lost'; k += 1) {
          await hook(p, 'advance', 10);
        }
        await hook(p, 'advance', 60);
        await p.waitForSelector('.lose-card:not([hidden])', { timeout: 10000 });
        await p.click('.lose-retry');
        await p.waitForTimeout(30);
      }
      const afterLose = await info();
      for (let i = 0; i < 12; i += 1) {
        await hook(p, 'loadLevel', ['dev-koy', '1-1', '1-3'][i % 3]);
        await p.waitForTimeout(60);
      }
      await hook(p, 'loadLevel', 'dev-koy');
      await p.waitForTimeout(200);
      const afterLoads = await info();
      log(`  başlangıç:           geometries=${base.geometries} textures=${base.textures}`);
      log(
        `  20 yeniden başlatma: geometries=${afterRestart.geometries} textures=${afterRestart.textures}`,
      );
      log(
        `  20 kayıp+tekrar:     geometries=${afterLose.geometries} textures=${afterLose.textures}`,
      );
      log(
        `  12 bölüm yükleme:    geometries=${afterLoads.geometries} textures=${afterLoads.textures}`,
      );
      for (const [name, v] of [
        ['yeniden başlatma', afterRestart],
        ['kayıp ve tekrar dene', afterLose],
        ['bölüm yükleme', afterLoads],
      ]) {
        check(
          v.geometries === base.geometries && v.textures === base.textures,
          `dev-koy: ${name} sonrası bellek sayıları değişti`,
        );
      }
    }
    check(
      memKoy.errors.length === 0,
      `dev-koy bellek: konsol hatası: ${memKoy.errors.join(' | ')}`,
    );
    await memKoy.context.close();
  } finally {
    await browser.close();
    await server.close();
  }

  if (failures.length > 0) {
    console.error(`\nDuman testi BAŞARISIZ (${failures.length} hata)`);
    process.exit(1);
  }
  log('\nDuman testi geçti.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
