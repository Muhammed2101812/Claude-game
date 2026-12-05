/**
 * PWA ikonlarını prosedürel üretir (dış varlık yok): SVG'yi Playwright/Chromium ile PNG'ye çevirir.
 * Çıktı `public/icons/` altına yazılır ve depoya eklenir; ikon tasarımı değişmedikçe yeniden
 * çalıştırmak gerekmez:  node scripts/generate-icons.mjs
 *
 * Görsel: koyu lacivert zemin, ince bir hilal ve altında kabaran su çizgisi.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const OUT = resolve(import.meta.dirname, '..', 'public', 'icons');

/**
 * 512 birimlik tuval. `inner`, içeriğin tuvale oranıdır: maskable ikonda güvenli bölge (merkezdeki
 * %80'lik daire) içinde kalmak için içerik küçültülür; zemin her zaman tam taşar.
 */
function svg(inner) {
  const s = inner;
  const t = (1 - s) * 256;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="50%" cy="38%" r="75%">
      <stop offset="0" stop-color="#1B2552"/>
      <stop offset="1" stop-color="#0B1026"/>
    </radialGradient>
    <linearGradient id="water" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3FC1C9"/>
      <stop offset="1" stop-color="#0E3B5C"/>
    </linearGradient>
    <clipPath id="disc"><circle cx="256" cy="256" r="236"/></clipPath>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <g transform="translate(${t} ${t}) scale(${s})">
    <!-- hilal: büyük daireden kaydırılmış daire çıkarılır -->
    <mask id="cres">
      <rect width="512" height="512" fill="black"/>
      <circle cx="256" cy="200" r="112" fill="white"/>
      <circle cx="298" cy="178" r="102" fill="black"/>
    </mask>
    <rect width="512" height="512" fill="#FFF4D6" mask="url(#cres)"/>
    <!-- kabaran su: dalgalı üst çizgi, dairenin içinde -->
    <g clip-path="url(#disc)">
      <path d="M0 330 C 70 296, 120 296, 180 328 S 300 360, 360 326 S 460 296, 512 322 V512 H0 Z"
            fill="url(#water)"/>
      <path d="M0 330 C 70 296, 120 296, 180 328 S 300 360, 360 326 S 460 296, 512 322"
            fill="none" stroke="#E8F1F2" stroke-width="7" stroke-linecap="round" opacity="0.9"/>
    </g>
  </g>
</svg>`;
}

const targets = [
  { file: 'icon-192.png', size: 192, inner: 1 },
  { file: 'icon-512.png', size: 512, inner: 1 },
  { file: 'icon-maskable-512.png', size: 512, inner: 0.78 },
  { file: 'apple-touch-icon.png', size: 180, inner: 1 },
];

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const t of targets) {
    await page.setViewportSize({ width: t.size, height: t.size });
    const markup = svg(t.inner).replace(
      'width="512" height="512"',
      `width="${t.size}" height="${t.size}"`,
    );
    await page.setContent(`<body style="margin:0">${markup}</body>`);
    const png = await page.screenshot({
      type: 'png',
      clip: { x: 0, y: 0, width: t.size, height: t.size },
    });
    writeFileSync(resolve(OUT, t.file), png);
    console.log(`yazıldı: public/icons/${t.file}`);
  }
  writeFileSync(resolve(OUT, 'icon.svg'), svg(1));
} finally {
  await browser.close();
}
