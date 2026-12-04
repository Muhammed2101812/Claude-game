/**
 * Duman testi (Playwright, Faz 4'te resmî test altyapısına taşınacak).
 *
 * `dist/` üzerinde kendi `vite preview` sunucusunu boş bir portta başlatır, işi bitince kapatır
 * (önce `npm run build` gerekir). Chromium'u swiftshader ile açar ve şunları doğrular:
 *   - 1-1, 1-2, 1-3 gerçek Ay sürüklemesiyle (Pointer Events) çözülüyor, kazanma kartı çıkıyor,
 *     "Sonraki" bir sonraki bölümü açıyor, 1-3'ten sonra 1-1'e dönüyor
 *   - 1-2'nin "kolay yolu" gemiyi karaya oturtuyor ("!" simgesi çıkıyor), yeniden başlat düğmesi çalışıyor
 *   - geçersiz ?level= 1-1 açıyor ve konsola uyarı düşüyor
 *   - localStorage erişimi hata verirken oyun çalışıyor
 *   - 20 yeniden başlatma ve 20 bölüm yüklemesi sonrası renderer.info.memory büyümüyor
 *   - draw call sayısı bütçede, yüksek kalitede üçgen sayısı < 200k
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
const MAX_TRIANGLES = 200_000;

/** tests/levels.test.ts ile aynı çözüm anahtar kareleri: [tick, hedef boylam°]. */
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
};
const LEVEL_ORDER = ['1-1', '1-2', '1-3'];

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

const hook = (page, fn, ...args) =>
  page.evaluate(([name, a]) => window.__gelgit[name](...a), [fn, args]);

/** Ay'ı gerçek pointer olaylarıyla, sim zamanına bağlı bir anahtar kare dizisine göre sürükler. */
async function dragSolve(page, script, maxWallMs = 180000) {
  const startPos = await hook(page, 'orbitScreenPos', await hook(page, 'moonLon'));
  await page.mouse.move(startPos.x, startPos.y);
  await page.mouse.down();
  const t0 = Date.now();
  let status = 'playing';
  while (Date.now() - t0 < maxWallMs) {
    const tick = (await hook(page, 'simTime')) * 60;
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
    // 1. Üç bölüm gerçek sürüklemeyle çözülür; Sonraki akışı
    log('Bölümler: gerçek sürükleme ile çözüm');
    const flow = await openPage(browser, baseUrl, 'level=1-1');
    const { page } = flow;
    for (const id of LEVEL_ORDER) {
      log(`- ${id}`);
      check((await hook(page, 'levelId')) === id, `${id}: yanlış bölüm açık`);
      await shot(page, `${id}-start`);
      const calls = await hook(page, 'sceneDrawCalls');
      log(`  draw call (sahne geçişi): ${calls}`);
      check(calls <= MAX_DRAW_CALLS, `${id}: draw call ${calls} > ${MAX_DRAW_CALLS}`);
      const status = await dragSolve(page, SOLUTIONS[id]);
      check(status === 'won', `${id}: sürükleme ile kazanılamadı (durum: ${status})`);
      await waitWinCard(page);
      const goal = await page.textContent('.hud-goal-text');
      check(goal === '1/1', `${id}: hedef göstergesi 1/1 olmalı, bulunan: ${goal}`);
      const stars = await page.locator('.win-star.is-earned').count();
      check(stars === 1, `${id}: 1 yıldız beklenir, bulunan: ${stars}`);
      check((await page.locator('.win-star').count()) === 3, `${id}: üç yıldız yuvası görünmeli`);
      await shot(page, `${id}-won`);

      const stored = await page.evaluate(() => localStorage.getItem('gelgit.progress.v1'));
      check(
        stored !== null && JSON.parse(stored)[id] === 1,
        `${id}: ilerleme localStorage'a yazılmadı (${stored})`,
      );

      // Kart açıkken Ay sürüklemesi kapalı
      const before = await hook(page, 'moonLon');
      const mp = await hook(page, 'orbitScreenPos', before);
      const away = await hook(page, 'orbitScreenPos', before + 40);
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

      await page.click('.win-btn.is-primary'); // Sonraki
      await page.waitForTimeout(600);
      const nextId = LEVEL_ORDER[(LEVEL_ORDER.indexOf(id) + 1) % LEVEL_ORDER.length];
      check((await hook(page, 'levelId')) === nextId, `${id}: "Sonraki" ${nextId} açmalı`);
      check((await page.locator('.win-card:not([hidden])').count()) === 0, `${id}: kart kapanmalı`);
    }
    check(flow.errors.length === 0, `Çözüm akışında konsol hatası: ${flow.errors.join(' | ')}`);

    // "Tekrar" bölümü sıfırlar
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
        calls <= MAX_DRAW_CALLS_VILLAGE,
        `dev-koy: draw call ${calls} > ${MAX_DRAW_CALLS_VILLAGE}`,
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
      const base = await info();
      for (let i = 0; i < 20; i += 1) {
        await hook(p, 'restart');
        await p.waitForTimeout(40);
      }
      const afterRestart = await info();
      for (let i = 0; i < 20; i += 1) {
        await hook(p, 'loadLevel', LEVEL_ORDER[i % 3]);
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

    // Köylü bölümünde de aynı ölçüm: 20 yeniden başlatma, 20 kayıp → "Tekrar dene", bölüm yüklemeleri
    log('Bellek: dev-koy (kayıp / tekrar dene döngüleri)');
    const memKoy = await openPage(browser, baseUrl, 'level=dev-koy');
    {
      const p = memKoy.page;
      const info = () => hook(p, 'info');
      await hook(p, 'sceneDrawCalls');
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
