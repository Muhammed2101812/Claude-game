# 02 – Teknik Mimari

## 1. Teknoloji Seçimleri

| Alan | Seçim | Gerekçe |
|---|---|---|
| Render | **Three.js** (WebGL2 `WebGLRenderer`) | Olgun ve yaygın. WebGPU desteği henüz tüm mobil tarayıcılarda güvenilir değil; ileride değerlendirilir. |
| Dil | **TypeScript** (strict) | Simülasyon matematiğinde tip güvenliği hataları erken yakalar. |
| Build | **Vite** | Hızlı geliştirme sunucusu, GLSL'i `?raw` ile import, kolay PWA eklentisi. |
| Post-processing | **pmndrs `postprocessing`** | Efektleri tek pass'te birleştirir; mobilde three'nin `UnrealBloomPass`'ından daha verimli. |
| UI | **DOM + CSS** (vanilla TS) | Net metin, erişilebilirlik, kolay layout. Canvas içinde UI çizilmez. |
| Debug | **lil-gui** + `stats.js` (yalnızca dev) | Shader parametrelerini canlı ayarlamak için. |
| Test | **Vitest** (mantık), **Playwright** (duman testi) | Gelgit matematiği ve simülasyon saf fonksiyonlar olduğu için kolayca test edilir. |
| Kalıcılık | `localStorage` (try/catch sarmalı) | İlerleme, yıldızlar, ayarlar. Gizli sekmede boş gelebilir; oyun buna rağmen çalışır. |
| Dağıtım | **PWA** + statik hosting (Cloudflare Pages önerilir) | Ana ekrana ekleme, tam ekran (standalone), çevrimdışı oynama. |

> Kütüphane sürümleri `package.json`'da tam sürümle (ör. `"three": "0.x.y"`, `^` olmadan) sabitlenir.

---

## 2. Klasör Yapısı

```
src/
  main.ts                 # giriş: boot, ekran yönetimi
  core/
    loop.ts               # sabit adımlı simülasyon + değişken render döngüsü
    input.ts              # Pointer Events: ay sürükleme, kamera, pinch
    quality.ts            # cihaz kalite kademeleri, otomatik ayar
    audio.ts              # Web Audio grafiği, iOS kilit açma
    save.ts               # localStorage sarmalayıcı
    rng.ts                # tohumlu (seeded) rastgele sayı üreteci
  sim/                    # SAF mantık, three.js'e bağımlı değil
    tide.ts               # gelgit yüksekliği, gradyan, dh/dt
    bodies.ts             # ay/güneş durumu, gecikmeli yön (yay modeli)
    terrain.ts            # zemin yüksekliği sorgusu
    ship.ts
    villager.ts
    flood.ts
    goals.ts
    world.ts              # tüm sistemleri tick eden dünya durumu
  render/
    renderer.ts           # WebGLRenderer, resize, pixelRatio
    camera.ts             # yörünge kamera + atalet
    post.ts               # bloom vb.
    planet/               # kara mesh'i, ev/gemi instanced mesh'leri
    ocean/                # okyanus mesh'i + shader
    sky/                  # yıldızlar, galaksi bandı
    moon/                 # ay mesh'i, glow
    fx/                   # köpük, plankton parçacıkları, fener huzmesi
  shaders/
    common/tide.glsl      # sim/tide.ts'nin GLSL ikizi
    ocean.vert / ocean.frag
    sky.vert / sky.frag
  levels/
    schema.ts             # level JSON tipleri + doğrulama
    loader.ts
    data/*.json
  ui/
    hud.ts, menus.ts, styles.css
  editor/                 # yalnızca dev build'de yüklenir
tests/
public/                   # ikonlar, ses dosyaları, manifest
```

**En önemli kural:** `sim/` klasörü three.js'i import etmez. Simülasyon saf TypeScript'tir. Bu sayede:
- Node'da test edilebilir,
- Headless bölüm çözücü yazılabilir,
- Deterministik tekrar oynatma ve "zamanı geri sar" mümkün olur.

---

## 3. Gelgit Modeli

### 3.1 Yükseklik fonksiyonu

`p` yüzey noktasının birim yön vektörü, `m` gök cisminin (gecikmeli) birim yön vektörü, `A` genlik olsun:

```ts
// sim/tide.ts
export function tideHeight(p: Vec3, bodies: Body[]): number {
  let h = 0;
  for (const b of bodies) {
    const c = dot(p, b.dir);            // cos(açı)
    h += b.amp * 0.5 * (3 * c * c - 1); // Legendre P2
  }
  return h;
}
```

- `c = ±1` (Ay'a bakan ve arka taraf): `h = +A`
- `c = 0` (kenar kuşak): `h = -A/2`

Bu, gerçek denge gelgitinin (equilibrium tide) şeklidir ve çift kabarmayı doğal olarak üretir. Birden fazla cisim (ikinci ay, güneş) **toplanarak** birleşir; bu da sizigy ve kuadratür gelgitlerini (spring/neap tides) kendiliğinden verir.

**Genlik:** `amp = k * mass / distance³`. Bölüm tasarımında doğrudan `amp` değeri de verilebilir. Gerçek dünyada Güneş'in gelgit etkisi Ay'ınkinin yaklaşık %46'sıdır; Güneş bölümünde bu oran başlangıç noktası olarak kullanılır.

### 3.2 Gecikme: kritik sönümlü yay

Her cismin "etkin yönü" `dir`, oyuncunun koyduğu hedef yöne (`target`) yayla yaklaşır:

```ts
// sim/bodies.ts – sabit dt ile (ör. 1/60 sn)
const w = body.response;                     // tepki hızı (rad/s), bölüme göre
body.vel += (sub(target, body.dir) * w * w - body.vel * 2 * w) * dt;
body.dir  = normalize(body.dir + body.vel * dt);
body.vel  = projectOnTangent(body.vel, body.dir); // hız küre yüzeyine teğet kalır
```

Kritik sönüm (`2w`) taşma (overshoot) olmadan en hızlı yerleşmeyi verir. Okunabilirlik sütunu için bu önemlidir.

### 3.3 Analitik türevler (bedava ve kesin)

```
∇h (yüzey gradyanı) = Σ 3·A·c · (m − c·p)          → gemi sürüklenmesi
dh/dt              = Σ [3·A·c·(p·ṁ) + ½(3c²−1)·Ȧ]  → biyolüminesans, ses
```

- `c < 0` olduğunda gradyan otomatik olarak arka kabarmaya (`-m`) yönelir. Gemiler en yakın kabarmaya sürüklenir.
- Shader'da da aynı formül kullanılır. Ayrı bir simülasyon ya da texture okuma gerekmez.

### 3.4 CPU ↔ GPU tutarlılığı

`sim/tide.ts` ve `shaders/common/tide.glsl` aynı formülü uygular. Uniform'lar her frame simülasyondan aktarılır:

```glsl
uniform vec4 uBodies[3]; // xyz = etkin yön, w = genlik
uniform vec4 uBodyVel[3]; // xyz = ṁ, w = Ȧ
```

Bir Vitest testi, rastgele noktalarda TS sonucunu sabit referans değerlerle karşılaştırır. GLSL'in elle senkron tutulması gerekir; formül tek satır olduğu için risk düşük.

---

## 4. Gezegen ve Arazi

### 4.1 Geometri

- Kara ve okyanus aynı topolojide iki ayrı **icosphere**'dir (`IcosahedronGeometry`).
- Kalite kademesine göre detay seviyesi değişir (bkz. §8). Üçgen sayısı detayla karesel artar: `20·(detail+1)²`.
- Kara mesh'i: tepe noktaları CPU'da `terrainHeight(p)` ile bir kez yer değiştirilir (bölüm yüklenirken).
- Okyanus mesh'i: tepe noktaları **vertex shader'da** her frame gelgit yüksekliği kadar yer değiştirir.

### 4.2 Arazi tanımı

Arazi bölüm JSON'undaki parçalardan üretilir:
1. Taban: tohumlu 3D simplex noise (düşük genlikli deniz tabanı)
2. Damgalar (stamp): ada, resif, kum yolu gibi küresel başlık şekilleri (merkez lat/lon, yarıçap, yükseklik, yumuşaklık)
3. Sonuç: `terrainHeight(p)` fonksiyonu, hem render hem oyun mantığı için tek kaynak

### 4.3 Derinlik texture'ı

Okyanus shader'ı kıyı köpüğü ve derinlik rengi için her fragment'te arazi yüksekliğini bilmelidir. Depth pre-pass yerine:
- Arazi yüksekliği bölüm yüklenirken **equirectangular bir texture**'a (ör. 1024×512) bake edilir.
- Format: `R16F` (HalfFloat). WebGL2'de 16-bit float texture'lar linear filtreleme ile kullanılabilir; 32-bit float için ek uzantı gerekir ve mobilde her zaman yoktur.
- Shader: `depth = waterHeight(p) − texture(uTerrain, dirToEquirectUV(p)).r`
- Kutuplardaki equirect bozulması kabul edilebilir; bölümler kutuplara kritik nesne koymaz.

---

## 5. Okyanus Shader'ı

**Vertex:**
1. `h = tideHeight(normal)`, `p' = normal * (R + seaLevel + h)`
2. Küçük dalgacıklar için düşük genlikli 2–3 sinüs (yalnızca yüksek kalitede)
3. `dh/dt` hesaplanıp fragment'e varying olarak aktarılır

**Fragment:**
1. `depth` → renk karışımı (sığ turkuaz ↔ derin petrol, `exp(-depth·k)`)
2. Kıyı köpüğü: `smoothstep` ile `depth ≈ 0` bandı + zamanla kayan noise
3. Normal: iki kaydırılan normal map + gelgit gradyanından gelen eğim
4. Fresnel + gökyüzü rengi yansıması
5. Ay parıltı yolu: Ay yönüne göre keskin specular (Blinn-Phong yeterli)
6. Biyolüminesans: `glow = smoothstep(t0, t1, |dh/dt|) * planktonNoise`, bloom'a girecek kadar parlak
7. Önizleme konturu: Ay sürüklenirken hedef yöne göre hesaplanan "varış seviyesi" çizgisi

---

## 6. Simülasyon Sistemleri

### 6.1 Döngü

```
her requestAnimationFrame:
  accumulator += min(frameDt, 0.1)        // sekme arka plandayken patlamayı önle
  while accumulator >= SIM_DT (1/60):
    world.tick(SIM_DT, inputSnapshot)
    accumulator -= SIM_DT
  render(interpolasyon = accumulator / SIM_DT)
```

Sabit adım, determinizm sağlar: aynı girdi dizisi her zaman aynı sonucu verir. "Zamanı geri sar" için son N saniyenin dünya durumu halka tamponunda (ring buffer) tutulur.

### 6.2 Gemi

```
depth = water(p) − terrain(p)
if depth < draft:  durum = KARADA (hareket yok, hafif yatma animasyonu)
else:
  v += kDrift · ∇h(p) · dt − kDamp · v · dt
  aday = geodesicStep(p, v, dt)
  if water(aday) − terrain(aday) < draft:  v'yi kıyı normaline göre kaydır / durdur
  else: p = aday
liman bölgesine girdiyse: YAKALANDI
```

Gemiler kendi aralarında basit daire-daire itme ile çarpışır.

### 6.3 Köylüler

- Bölümde yol ağı tanımlıdır: düğümler (lat/lon) ve kenarlar.
- Her kenar birkaç örnek noktayla temsil edilir. Kenar, tüm örnekler kuruysa (`water < terrain − ε`) geçilebilirdir.
- Köylü durum makinesi: `BEKLE → YÜRÜ → VAR`. Yürürken altındaki zemin ıslanırsa önceki düğüme geri koşar (cezalandırıcı değil, okunabilir).
- Rota: hedefe giden en kısa **şu an geçilebilir** yol (küçük graf, her değişimde BFS yeterli).

### 6.4 Sel

Her köyün taban yüksekliği vardır. `water > base` iken sel sayacı dolar, kuruyken boşalır. Sayaç doluysa köy kaybedilir. Sayaç dünya üzerinde halka şeklinde gösterilir.

### 6.5 Hedefler

`goals.ts`, bölüm JSON'undaki hedef tanımlarını dünya durumuna karşı her tick'te değerlendirir: `shipsDocked`, `villagersArrived`, `noFlood`, `moonTravelMax`, `collect`.

---

## 7. Girdi

- Yalnızca **Pointer Events** kullanılır (dokunma, fare ve kalem tek API).
- Canvas'ta `touch-action: none`; tarayıcı kaydırma ve çift dokunma zoom'u kapatılır.
- **Ay sürükleme:** Pointer ray'i, Ay yörüngesi yarıçapında görünmez bir küreyle kesiştirilir. Kesişim noktası yeni hedef yöndür. Ekvator kilidinde nokta ekvator düzlemine izdüşürülür.
- **Ayrım:** Dokunuş Ay'ın genişletilmiş hit alanına düşerse Ay modu, yoksa kamera modu. Sürükleme ortasında mod değişmez.
- Viewport: `100dvh` kullanılır (mobil tarayıcı adres çubuğu sorunu için `100vh` değil).

---

## 8. Performans ve Kalite Kademeleri

**Hedefler:**
- Orta segment telefonda 60 fps, düşük segmentte en az 30 fps
- Draw call < 100, toplam üçgen < 200k
- İlk yükleme 4G'de < 3 sn, toplam indirme < 2 MB (ses hariç; ses tembel yüklenir)

| Ayar | Düşük | Orta | Yüksek |
|---|---|---|---|
| Max pixelRatio | 1.0 | 1.5 | 2.0 |
| Okyanus icosphere detail | 24 | 40 | 64 |
| Bloom | kapalı | yarım çözünürlük | yarım çözünürlük, daha geniş |
| Dalgacık sinüsleri | kapalı | 2 | 3 |
| Yıldız sayısı | 800 | 2000 | 4000 |
| Tilt-shift | kapalı | kapalı | açık |

**Otomatik ayar:** Oyun "Orta" ile başlar. İlk 3 saniyedeki ortalama frame süresi ölçülür; hedefin altındaysa bir kademe düşülür. Oyun sırasında 5 sn boyunca 45 fps altında kalırsa yine düşürülür. Ayarlar menüsünden elle de değiştirilebilir.

**Genel kurallar:**
- Evler, ağaçlar, köylüler ve gemiler `InstancedMesh` ile çizilir (tür başına tek draw call).
- Döngü içinde nesne oluşturulmaz (`new Vector3()` yok); geçici vektörler yeniden kullanılır.
- Sekme gizlenince (`visibilitychange`) döngü durdurulur ve ses kısılır.

---

## 9. Bölüm Editörü (yalnızca dev)

İçerik üretiminin darboğazı bölüm tasarımı olacağı için erken yapılır:
- `?editor` parametresiyle açılır, prod build'e girmez.
- Gezegene dokunarak ada, resif, liman, köy, yol düğümü yerleştirilir; lil-gui ile parametreleri ayarlanır.
- "Oyna" düğmesi bölümü anında test eder; "Dışa aktar" JSON'u panoya kopyalar.

**Headless çözücü (sonraki faz):** `sim/` saf olduğu için Node'da çalışır. Ay açısı üzerinde kaba bir arama (ör. 15° adımlarla BFS) her bölümün çözülebilir olduğunu CI'da doğrular ve "Ay hareket bütçesi" yıldızı için minimum değeri önerir.

---

## 10. Test Stratejisi

| Katman | Araç | Ne test edilir |
|---|---|---|
| Matematik | Vitest | `tideHeight`, gradyan, `dh/dt` (sayısal türevle karşılaştırma), yay yerleşmesi |
| Simülasyon | Vitest | Gemi karaya oturma, köylü yol bulma, sel sayacı, determinizm (aynı girdi → aynı hash) |
| Bölümler | Vitest + çözücü | Tüm bölüm JSON'ları şemaya uyuyor ve çözülebilir |
| Duman testi | Playwright | Oyun açılıyor, konsolda hata yok, 1 bölüm script'le tamamlanıyor |
| Gerçek cihaz | Manuel | Her faz sonunda en az 1 iOS + 1 Android telefonda test |

---

## 11. Platform Notları ve Bilinen Tuzaklar

- **iOS Safari:** iPhone'da Fullscreen API canvas için çalışmaz. Tam ekran deneyimi PWA (`display: standalone`) ile sağlanır.
- **iOS ses:** `AudioContext` ilk kullanıcı etkileşiminde `resume()` edilmelidir.
- **Bağlam kaybı:** Mobilde WebGL context kaybolabilir. `webglcontextlost` / `restored` olayları dinlenir ve sahne yeniden kurulur.
- **Bellek:** Bölüm değişiminde geometri ve texture'lar `dispose()` edilir.
- **Düşük güç modu:** Bazı cihazlar rAF'ı 30 fps'e kısar. Sabit adımlı döngü bunu sorunsuz karşılar.
