# Gelgit (çalışma adı)

Tarayıcıda, mobil öncelikli oynanan bir **gelgit bulmaca oyunu**. Oyuncu bir karakteri değil, **Ay'ı** yönetir: Ay'ı minik okyanus gezegeninin etrafında sürükleyerek suyu kabartır, gemileri yüzdürür, kum yollarını açığa çıkarır ve köyleri sel basmadan bölümü çözmeye çalışır.

- **Platform:** Mobil tarayıcı (dikey ekran), masaüstünde de oynanabilir
- **Teknoloji:** Three.js + TypeScript + Vite
- **Durum:** Faz 4 – 18 bölüm (1-1…1-8, 2-1…2-10), menü ve bölüm haritası, ses, PWA, otomatik kalite ayarı. Gerçek cihaz FPS'i ve oyun testi kullanıcı onayı bekliyor.

## Nasıl oynanır

- **Ay'ı sürükle:** parmağını (ya da fareyi) Ay'ın üstüne koyup gezegenin etrafında kaydır. Ay'ın çektiği yerde su kabarır; Ay'ın tam karşısında da bir kabarma olur.
- **Boş gökyüzünde sürükle:** kamerayı çevirir. İki parmakla ya da tekerlekle yakınlaştırılır.
- **Amaç:** her bölümün üstteki göstergeleri doludur: gemiyi limana ulaştır, köylüleri kuru kum yolundan karşıya geçir, köyü sel basmadan bölümü bitir.
- **Yıldızlar:** bölümü bitirmek 1 yıldız; sel basmadan bitirmek, incileri toplamak (kuruyan incinin üstüne dokun) ya da Ay'ı az gezdirmek ek yıldız kazandırır.
- Kazandığın bölümler gezegende iz bırakır: evler, yanan pencereler, deniz feneri ve 2-10 sonunda fener festivali.

## Telefona kurulum (PWA)

Oyun bir PWA'dır; ilk açılıştan sonra çevrimdışı da çalışır. Yeni sürüm bir sonraki açılışta etkinleşir, oyun ortasında sayfa yenilenmez.

- **Android (Chrome):** menü → "Ana ekrana ekle" / "Uygulamayı yükle".
- **iPhone (Safari):** Paylaş → "Ana Ekrana Ekle". Tam ekran yalnızca bu şekilde (standalone) çalışır.

## Geliştirme

Node.js 22+ gerekir.

```bash
npm install
npm run dev          # http://localhost:5173
npm run dev:host     # Yerel ağdan telefonda test (vite --host)
```

Doğrulama komutları:

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

Tarayıcı duman testi (Playwright/Chromium, `npm run build` sonrası; 10 dakikadan uzun sürebilir):

```bash
npm run smoke
```

Tek bir Vitest test dosyasını çalıştırmak için:

```bash
npx vitest run tests/rng.test.ts
```

## Telefonda Test

1. Bilgisayar ve telefon aynı Wi-Fi ağında olsun.
2. `npm run dev:host` çalıştırın; terminalde gösterilen yerel ağ adresini (`http://192.168.x.x:5173`) telefon tarayıcısında açın.
3. FPS rozetini ve canlı parametre panelini (`lil-gui`) açmak için adresin sonuna `?debug` ekleyin (ör. `http://192.168.x.x:5173/?debug` veya `https://claude-game.muhammedz191101.workers.dev/?debug`).

## Statik Dağıtım (Cloudflare Pages)

Repo Cloudflare Pages'a doğrudan bağlanmaya hazırdır:

- **Build command:** `npm run build`
- **Build output directory:** `dist`
- **Node sürümü:** `22` (`.node-version` ile sabitlenmiştir)
- Önbellek ve güvenlik başlıkları `public/_headers` üzerinden uygulanır.

## Dokümanlar

| Doküman | İçerik |
|---|---|
| [01 – Oyun Tasarımı](docs/01-oyun-tasarimi.md) | Fikir, temel mekanikler, kontroller, görsel ve ses yönü |
| [02 – Teknik Mimari](docs/02-teknik-mimari.md) | Gelgit modeli, render pipeline, simülasyon, performans |
| [03 – Bölüm Tasarımı](docs/03-bolum-tasarimi.md) | Bölüm (chapter) yapısı, örnek bölümler, level JSON şeması |
| [04 – Yol Haritası](docs/04-yol-haritasi.md) | Fazlar, görev listeleri, kabul kriterleri, riskler |
