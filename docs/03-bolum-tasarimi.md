# 03 – Bölüm Tasarımı

## 1. Tasarım İlkeleri

1. **Her bölüm tek bir fikir öğretir ya da iki bilinen fikri birleştirir.** Yeni fikir ilk önce güvenli bir ortamda tanıtılır.
2. **Metin yok, gösterim var.** Öğretici adımlar el ikonu ve hayalet animasyonlarla verilir.
3. **"Aha!" anı.** İyi bir bölümün çözümü baştan bariz değildir ama bulununca kaçınılmaz görünür.
4. **Küçük ve hızlı.** Bir bölüm 30 sn – 3 dk sürer. Başarısızlıktan yeniden başlamak tek dokunuştur.
5. **Çift kabarmayı unutturma.** Bölümlerin önemli bir kısmı arka yüzdeki kabarmayı çözümün parçası yapar.

## 2. Zorluk Eğrisi

```
zorluk
  │                                              ╱ B5
  │                                   ╱‾‾‾╲  ╱
  │                        ╱‾‾╲   ╱‾‾       ‾‾  B4
  │              ╱‾‾╲  ╱‾‾     ‾‾  B3
  │     ╱‾‾╲ ╱‾‾    ‾‾  B2
  │ ╱‾‾‾    ‾  B1
  └──────────────────────────────────────────────── bölümler
```

Her bölüm (chapter) bir öncekinin sonundan biraz daha kolay başlar (nefes alma), sonra yükselir. Son bölümleri bir "usta" seviyesi kapatır.

## 3. Bölümler (Chapter'lar)

| # | Ad | Yeni mekanik | Ay kontrolü | Bölüm sayısı |
|---|---|---|---|---|
| 1 | **Sakin Sular** | Gemi, liman, derinlik, çift kabarma | Ekvator (1 eksen) | 8 |
| 2 | **Kum Yolları** | Köylüler, alçak suda açılan yollar, sel | Ekvator | 10 |
| 3 | **Eğik Yörünge** | Ay'ı kutuplara doğru da hareket ettirme | Küre (2 eksen) | 10 |
| 4 | **İkiz Aylar** | İkinci ay, gelgitlerin toplanması/sönmesi, uzaklık (pinch) | 2 ay | 10 |
| 5 | **Güneş ve Tutulma** | Sabit dönen Güneş (zayıf etki), gece/gündüz, tutulma anı | Ay + Güneş | 10 |
| 6 | **Buz ve Fırtına** | Donan deniz bölgeleri, sert çekiş dalgası | Hepsi | 10 |

**MVP kapsamı:** Bölüm 1 ve 2 (18 bölüm). Oyunun hissini ve ana ikilemi kanıtlamaya yeter.

---

## 4. Örnek Bölümler

### Bölüm 1 – Sakin Sular

| Kod | Ad | Fikir |
|---|---|---|
| 1-1 | **Uyanış** | Tek gemi, açık deniz, liman. Ay'ı sürükle, gemi gelir. Sadece kontrolü öğretir. |
| 1-2 | **Sığlık** | Gemi ile liman arasında resif var. Kabarma resifin üstündeyken geçilir. |
| 1-3 | **Öbür Yüz** | Liman gezegenin arka yüzünde. Ay'ı limana değil, **tam karşısına** koymak gerekir. Çift kabarmanın tanıtımı. |
| 1-4 | **Karaya Oturmuş** | Gemi kumsalda, kenar kuşakta. Önce suyu oraya getirip gemiyi yüzdürmen lazım. |
| 1-5 | **İki Gemi, İki Liman** | Gemiler zıt taraflarda. Tek kabarma ikisini birden taşır (çift kabarmanın avantajı). |
| 1-6 | **Boğaz** | Dar bir kanal. Su erken çekilirse gemi ortada karaya oturur. Gecikmeyi (ataleti) öğretir. |
| 1-7 | **Takımada** | Birden fazla resif. Doğru sıra ile Ay hareketi. |
| 1-8 | **Fener Gecesi** (usta) | Üç gemi, tek liman, sınırlı Ay bütçesi. Bölüm sonunda fener yanar. |

### Bölüm 2 – Kum Yolları

| Kod | Ad | Fikir |
|---|---|---|
| 2-1 | **Cezir** | İki ada, aralarında kum yolu. Suyu başka yere çekince yol açılır, köylüler geçer. |
| 2-2 | **Kenar Kuşak** | Yolu açmak için yolun Ay'a 90° olması gerekir. Kenar kuşak alçalmasının tanıtımı. |
| 2-3 | **Islak Ayaklar** | Köylü yürürken su gelirse geri döner. Zamanlama. |
| 2-4 | **Sel Uyarısı** | Alçak bir köy. Yol açarken su köye taşmamalı. Sel sayacının tanıtımı. |
| 2-5 | **Gemi mi, Köylü mü?** | İlk ikilem: gemi limana, köylüler fenere. Sıra önemli. |
| 2-6 | **Batık** | Alçak suda ortaya çıkan inci. İsteğe bağlı toplama. |
| 2-7 | **Gelgit Mağarası** | Mağara alçak suda açılır. Köylüler içinden kestirme geçer. |
| 2-8 | **Köprüsüz** | Üç ada zinciri; yollar farklı açılarda. Sırayla açılmalı. |
| 2-9 | **Liman Pazarı** | Gemi limana varınca köylüler ona yürümeli: önce ıslak, sonra kuru. |
| 2-10 | **Festival** (usta) | Tüm mekanikler. Bölüm sonunda gezegende fener festivali. |

---

## 5. Level JSON Şeması

Bölümler `src/levels/data/` altında JSON dosyası olarak tutulur. Konumlar **enlem/boylam (derece)** ile yazılır; tasarımcı için vektörden daha okunur. Yükseklikler deniz seviyesine göredir ve gelgit genliği (`A ≈ 1`) birimiyle düşünülür: `0.5` = yarım gelgit yüksekliği.

```jsonc
{
  "id": "1-2",
  "name": "Sığlık",
  "chapter": 1,

  "planet": {
    "radius": 10,
    "seed": 1337,
    "seabed": { "depth": -2.0, "noiseAmp": 0.4, "noiseFreq": 1.6 }
  },

  "terrain": [
    { "type": "island", "at": [10, 40],  "radius": 18, "height": 1.8, "softness": 0.4 },
    { "type": "reef",   "at": [5, -10],  "radius": 8,  "height": -0.3 },
    { "type": "sandbar","from": [0, 60], "to": [0, 90], "width": 4, "height": 0.2 }
  ],

  "bodies": [
    { "kind": "moon", "amp": 1.0, "orbit": "equatorial", "start": 0, "response": 2.5 }
  ],

  "ships":    [ { "at": [0, -40], "draft": 0.6 } ],
  "harbors":  [ { "at": [8, 30], "radius": 4 } ],
  "villages": [ { "at": [12, 45], "base": 0.9, "floodTime": 4.0 } ],

  "paths": {
    "nodes": [ [12, 45], [0, 60], [0, 90], [5, 110] ],
    "edges": [ [0, 1], [1, 2], [2, 3] ]
  },
  "villagers":   [ { "from": 0, "to": 3, "count": 3 } ],
  "collectibles":[ { "type": "pearl", "at": [-5, 75] } ],

  "goals": {
    "primary": [ { "type": "shipsDocked", "count": 1 } ],
    "stars": [
      { "type": "noFlood" },
      { "type": "moonTravelMax", "deg": 270 },
      { "type": "collect", "id": "pearl" }
    ]
  },

  "tutorial": "drag-moon"
}
```

**Alan açıklamaları:**
- `response`: Suyun Ay'ı takip etme hızı (rad/s). Düşük değer = daha fazla gecikme.
- `draft`: Geminin yüzmek için ihtiyaç duyduğu minimum su derinliği.
- `base`: Köy tabanının deniz seviyesine göre yüksekliği. Su bunu geçerse sel başlar.
- `floodTime`: Sel sayacının dolma süresi (sn).
- `orbit`: `"equatorial"` (1 eksen) veya `"free"` (2 eksen).

Şema `src/levels/schema.ts` içinde tip olarak tanımlanır ve yüklenirken doğrulanır. Hatalı bölüm, dev modda ekranda açık bir hata mesajı gösterir.

---

## 6. Bölüm Üretim Süreci

1. **Kâğıt:** Fikir tek cümleyle yazılır ("Liman arka yüzde; Ay'ı karşıya koy").
2. **Editör:** Kaba yerleşim, hemen oynanır.
3. **Çözücü:** Headless çözücü çözülebilirliği ve minimum Ay bütçesini doğrular.
4. **Playtest:** Bölümü ilk kez gören biri, ipucu almadan oynar. 3 dakikayı geçiyorsa ya da kimse "aha!" demiyorsa revize edilir.
5. **Cila:** Dekor (ağaç, ev, kaya) ve bölüm sonu sahnesi.
