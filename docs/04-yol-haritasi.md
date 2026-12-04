# 04 – Yol Haritası

Süreler tek geliştirici için kabaca tahmindir; asıl ölçü her fazın **kabul kriterleri**dir. Bir faz kriterlerini karşılamadan sonrakine geçilmez.

```
Faz 0  Kurulum              ▓
Faz 1  "İlk büyü" prototip  ▓▓▓        ← GİT / GİTME kararı
Faz 2  İlk oynanabilir      ▓▓▓
Faz 3  Mekanik derinliği    ▓▓▓▓
Faz 4  Cila ve MVP          ▓▓▓▓       ← MVP yayını (Bölüm 1–2)
Faz 5  İçerik genişlemesi   ▓▓▓▓▓▓
Faz 6  Yayın ve dağıtım     ▓▓
```

---

## Faz 0 – Kurulum (~1–2 gün)

**Görevler**
- [x] Vite + TypeScript (strict) projesi, `three` ve `postprocessing` tam sürümle sabitlenmiş
- [x] ESLint + Prettier
- [x] Vitest kurulumu, örnek test
- [x] Klasör yapısı (bkz. Teknik Mimari §2)
- [x] GitHub Actions: lint + test + build
- [x] Statik hosting'e otomatik deploy (Cloudflare Pages önerisi)
- [x] Telefonda test akışı: `vite --host` ile yerel ağdan erişim

**Kabul kriterleri**
- Telefondan deploy edilmiş URL'ye girince boş bir three.js sahnesi 60 fps dönüyor.
- CI yeşil.

---

## Faz 1 – "İlk Büyü" Prototipi (~1 hafta)

**Amaç:** Oyunun en kritik sorusunu cevaplamak: **Ay'ı sürükleyip okyanusun kabardığını görmek keyifli mi?**

**Görevler**
- [x] `sim/tide.ts` + `sim/bodies.ts` (P2 gelgit, kritik sönümlü yay) ve testleri
- [x] Okyanus icosphere'i + vertex shader'da gelgit yer değiştirmesi
- [x] Okyanus fragment shader'ı: derinlik rengi, fresnel, Ay parıltı yolu
- [x] Prosedürel tek ada (noise + bir damga), derinlik texture'ı ve kıyı köpüğü
- [x] Ay mesh'i + glow, ekvator yörüngesinde sürükleme
- [x] Yörünge kamera (atalet + pinch zoom)
- [x] Yıldızlı gökyüzü shader'ı
- [x] Bloom (yarım çözünürlük)
- [x] lil-gui ile canlı parametre ayarı (genlik, tepki hızı, renkler)

**Kabul kriterleri**
- Orta segment bir telefonda 60 fps (en az 1 iOS + 1 Android'de test edildi).
- Ay sürüklenince su gecikmeli ve akıcı şekilde kabarıyor; çift kabarma gözle net okunuyor.
- **Git / gitme:** 3–5 kişiye 1 dakika oynatılır. "Bununla oynamak keyifli" tepkisi yoksa, mekanik ya da görsel yön revize edilir ve ancak ondan sonra Faz 2'ye geçilir.

---

## Faz 2 – İlk Oynanabilir Bölüm (~1 hafta)

**Görevler**
- [x] Level JSON şeması + yükleyici + doğrulama
- [x] Damga tabanlı arazi üretimi (ada, resif, kum dili)
- [x] Sabit adımlı simülasyon döngüsü, `world.ts`
- [x] Gemi sistemi: sürüklenme, derinlik kontrolü, karaya oturma, kıyıdan kayma
- [x] Liman ve `shipsDocked` hedefi
- [x] Minimal HUD: hedef göstergesi, yeniden başlat
- [x] Su seviyesi önizleme konturu
- [x] Bölüm 1-1, 1-2, 1-3

**Kabul kriterleri**
- 3 bölüm baştan sona oynanabiliyor; kazanma ve yeniden başlatma çalışıyor.
- Determinizm testi geçiyor (aynı girdi kaydı → aynı son durum).
- 5 kişilik playtest: 1-3'te çift kabarmayı ipucu almadan keşfedenlerin oranı not edilir. Düşükse öğretici yeniden tasarlanır.

---

## Faz 3 – Mekanik Derinliği (~2 hafta)

**Görevler**
- [x] Yol ağı + köylü sistemi (geçilebilirlik, BFS rota, geri kaçma)
- [ ] Köy ve sel sayacı (dünya üzerinde halka göstergesi) — sim tamam (F3.1), halka render'ı F3.2
- [x] Toplanabilirler (inci) ve yıldız hedefleri (sim; dokunarak toplama girdisi ve render F3.2)
- [x] Ay hareket bütçesi takibi
- [ ] Başarısızlık akışı ve anında yeniden başlama
- [ ] **Bölüm editörü** (`?editor`)
- [ ] Instanced dekor: evler (pencere ışıklı), ağaçlar, kayalar
- [ ] Bölüm 1'in tamamı (8) + Bölüm 2'nin ilk 5'i

**Kabul kriterleri**
- 13 bölüm oynanabilir; her biri editörde üretildi.
- "Gemi mi, köylü mü?" ikilemi (2-5) playtest'te gerçek bir düşünme anı yaratıyor.

---

## Faz 4 – Cila ve MVP (~2 hafta)

**Görevler**
- [ ] Biyolüminesans (|dh/dt| tabanlı) ve plankton parçacıkları
- [ ] Deniz feneri huzmesi, gemi fenerleri, köylü lambaları
- [ ] Ses: ambiyans (gelgit hızına bağlı), müzik katmanları, geri bildirim sesleri
- [ ] Menüler: ana ekran, bölüm seçimi (gezegen haritası), ayarlar
- [ ] Kayıt sistemi (ilerleme, yıldızlar, ayarlar)
- [ ] Kalite kademeleri + otomatik ayar
- [ ] Metinsiz öğretici (el ikonu animasyonları)
- [ ] Bölüm sonu sahneleri (gezegende kalıcı değişiklikler)
- [ ] PWA: manifest, ikonlar, service worker, çevrimdışı
- [ ] WebGL context kaybı kurtarma
- [ ] Playwright duman testi
- [ ] Bölüm 2'nin kalan 5 bölümü

**Kabul kriterleri**
- 18 bölüm, baştan sona metin okumadan oynanabiliyor.
- Düşük segment telefonda en az 30 fps.
- İlk yükleme 4G'de 3 sn altında.
- Ana ekrana eklendiğinde tam ekran açılıyor ve çevrimdışı çalışıyor.
- **MVP yayını.**

---

## Faz 5 – İçerik Genişlemesi (~4–6 hafta)

- [ ] Bölüm 3 – Eğik Yörünge (2 eksenli Ay kontrolü)
- [ ] Bölüm 4 – İkiz Aylar (çoklu cisim, uzaklık/pinch)
- [ ] Bölüm 5 – Güneş ve Tutulma (gece/gündüz döngüsü)
- [ ] Bölüm 6 – Buz ve Fırtına (donan bölgeler, sert çekiş dalgası)
- [ ] Headless çözücü + CI'da tüm bölümlerin çözülebilirlik testi
- [ ] "Zamanı geri sar" özelliği

Her bölüm (chapter) kendi içinde bir mini sürüm olarak yayınlanır ve playtest edilir.

---

## Faz 6 – Yayın ve Dağıtım (~1 hafta)

- [ ] Gizliliğe saygılı, çerezsiz basit analitik (bölüm başına tamamlama ve terk oranı)
- [ ] Web oyun portalları (ör. itch.io, CrazyGames, Poki) için paketleme. Gereksinimleri yayın zamanında kontrol edilmeli; bu portalların kuralları değişebiliyor.
- [ ] Tanıtım: 15 sn'lik oynanış videosu, GIF'ler, açılış sayfası

---

## Riskler ve Önlemler

| Risk | Etki | Önlem |
|---|---|---|
| Küre üzerinde su seviyesi değişimi okunmuyor | Yüksek | Önizleme konturu, derinlik rengi, kıyı köpüğü, nesnelerin altındaki derinlik halkaları. Faz 1'de test. |
| Çift kabarma kafa karıştırıyor | Orta | 1-3'te özel öğretici; kabarmaların ikisinde de görsel ok/parıltı. |
| Mobil performans yetersiz | Yüksek | Kalite kademeleri en baştan tasarıma dahil; Faz 1'den itibaren gerçek cihazda ölçüm. |
| Ay sürükleme ile kamera hareketi karışıyor | Orta | Geniş Ay hit alanı, sürükleme başında mod kilidi; playtest'te izlenecek. |
| Gemi sürüklenmesi "mıknatıs" gibi sığ hissettiriyor | Orta | Akıntıyı dh/dt'ye bağlayan alternatif model Faz 2'de A/B denenecek. |
| Bölüm üretimi yavaş | Yüksek | Editör Faz 3'te, çözücü Faz 5'te. Bölüm fikirleri önceden kâğıtta biriktirilir. |
| iOS'a özgü sorunlar (ses, tam ekran, context kaybı) | Orta | Her fazın sonunda gerçek iPhone'da test; bilinen tuzaklar Teknik Mimari §11'de listelendi. |

---

## Hemen Sonraki Adım

Faz 0'ı tamamlayıp Faz 1'in ilk üç maddesine başlamak: gelgit matematiği, okyanus mesh'i ve okyanus shader'ı. Oyunun yaşayıp yaşamayacağı bu üçünün hissine bağlı.
