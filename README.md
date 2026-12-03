# Gelgit (çalışma adı)

Tarayıcıda, mobil öncelikli oynanan bir **gelgit bulmaca oyunu**. Oyuncu bir karakteri değil, **Ay'ı** yönetir: Ay'ı minik okyanus gezegeninin etrafında sürükleyerek suyu kabartır, gemileri yüzdürür, kum yollarını açığa çıkarır ve köyleri sel basmadan bölümü çözmeye çalışır.

- **Platform:** Mobil tarayıcı (dikey ekran), masaüstünde de oynanabilir
- **Teknoloji:** Three.js + TypeScript + Vite
- **Durum:** Faz 1 – "İlk Büyü" Prototipi (etkileşimli gelgit, ada, Ay sürükleme, yörünge kamera, yıldızlı gökyüzü, bloom ve canlı ayarlar)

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
