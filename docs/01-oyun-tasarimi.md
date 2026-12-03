# 01 – Oyun Tasarımı (GDD)

## 1. Özet

**Tek cümle:** Gece vakti, okyanusla kaplı minik bir gezegende Ay'ı sürükleyerek gelgitleri yönettiğin, dolaylı kontrollü bir bulmaca oyunu.

**Temel fantezi:** "Ben bir doğa kuvvetiyim." Oyuncu hiçbir nesneye doğrudan dokunmaz; yalnızca Ay'ın konumunu değiştirir ve sonuçları suyun hareketinden okur.

**Hedef kitle:** Monument Valley, Mini Metro, Alto's Odyssey gibi sakin ama zekice oyunları seven mobil oyuncular. Oturum süresi 1–5 dakika.

**Tasarım sütunları (her karar bunlara göre ölçülür):**

1. **Dolaylı kontrol** – Oyuncu nesneleri değil, kuvveti yönetir. Doğrudan dokunarak çözülebilen bir bulmaca tasarımı reddedilir.
2. **Okunabilir fizik** – Su nereye gidecek, oyuncu bunu her an tahmin edebilmeli. Sürpriz başarısızlık yok.
3. **Maket büyüsü** – Gezegen avuç içinde tutulan, canlı bir oyuncak gibi hissettirmeli. Her etkileşim görsel ve işitsel bir tepki üretir.
4. **Sakin gerilim** – Zaman baskısı nadir; gerilim "bir yeri doldururken başka yeri boşaltma" ikileminden doğar.

---

## 2. Temel Mekanik: Gelgit

### 2.1 Çift kabarma (gerçek fizik, oyunun kalbi)

Gerçek dünyada Ay suyu **iki noktada** kabartır: Ay'a bakan tarafta ve tam arka tarafta. Bu iki kabarma arasındaki "kuşak" ise alçalır. Oyun bunu birebir kullanır:

```
        Ay ●
           │
       ▲ yüksek su
     ╱‾‾‾‾‾╲
 ▼  │ gezegen │  ▼   ← kenar kuşak: alçak su
     ╲_____╱
       ▼ yüksek su (arka taraf)
```

Bu tek kural bölüm tasarımına çok derinlik katar:
- Bir yeri yükseltmek, **karşı tarafını da** yükseltir.
- Ay'a 90° açıdaki her yer **aynı anda** alçalır.
- Oyuncu gezegenin görünmeyen yüzünü de düşünmek zorunda kalır.

### 2.2 Gecikme (atalet)

Su Ay'ı anında takip etmez; kısa bir gecikmeyle (yaklaşık 0,5–1,5 sn, bölüme göre ayarlanır) yeni dengeye akar. Bu:
- Hareketi fiziksel ve tatmin edici kılar,
- Zamanlama bulmacalarına imkân verir (ör. su çekilmeden köylüleri geçir).

### 2.3 Ay'ın uzaklığı (sonraki bölümlerde)

Ay yaklaştıkça etki artar (gerçekte uzaklığın küpüyle ters orantılı). Bölüm 4'ten itibaren pinch/iki parmak hareketiyle Ay yaklaştırılıp uzaklaştırılabilir.

### 2.4 Sert çekiş dalgası (sonraki bölümlerde)

Ay çok hızlı hareket ettirilirse bir **dalga** oluşur: gemileri devirebilir, kıyı köylerini anlık basabilir. Bu, "acele etme" becerisini ödüllendirir ve hızlı deneme-yanılma ile çözümü cezalandırır.

---

## 3. Dünyadaki Nesneler

| Nesne | Ne ister | Gelgitle ilişkisi |
|---|---|---|
| **Gemi** | Limana ulaşmak | Yüzmek için yeterli derinlik gerekir. Derinlik yetmezse karaya oturur. Kabarmanın tepesine doğru sürüklenir. |
| **Liman** | Hedef bölge | Gemi içine girince yakalanır ve bölüm hedefi ilerler. |
| **Köylüler** | Bir noktadan diğerine yürümek | Yalnızca **kuru** zeminde yürür. Kum yolları alçak suda açılır. |
| **Köy** | Kuru kalmak | Su ev tabanını geçerse sel sayacı dolar. Sayaç dolarsa köy kaybedilir. |
| **Resif** | Engel | Sığ deniz tabanı. Gemiler yalnızca su yüksekken üstünden geçebilir. |
| **Batık / inci** | Toplanabilir (yıldız) | Yalnızca alçak suda görünür; dokunarak toplanır. |
| **Mağara** | Geçit | Yüksek suda ağzı kapanır, alçak suda açılır. |
| **Deniz feneri** | Görsel/anlatı | Gece atmosferini taşır; ileride gemilere rota göstermek için kullanılabilir. |

### 3.1 Gemi davranışı (oyun basitleştirmesi)

Gemiler suyun en yüksek olduğu yere, yani kabarmanın tepesine doğru yavaşça sürüklenir. Oyuncuya göre "Ay gemiyi çekiyor" hissi verir; sezgiseldir. Kara ve sığlıklar bu sürüklenmeyi engeller ve bulmacanın çözümü bu engellerin etrafından dolaşmaktır.

> Not: Bu gerçek akıntı fiziği değildir, bilinçli bir basitleştirmedir. Prototipte his test edilecek; gerekirse akıntıyı suyun yükselme hızına (dh/dt) bağlayan alternatif model denenecek.

### 3.2 Temel ikilem

**Gemiler ıslak, köylüler kuru ister.** Aynı bölümde ikisi birden varsa oyuncu suyu sırayla farklı yerlere yönlendirmek zorunda kalır. Bölüm tasarımının ana motoru budur.

---

## 4. Kontroller (mobil, dikey ekran)

| Hareket | İşlev |
|---|---|
| Ay'a dokunup sürükle | Ay'ı yörüngesinde hareket ettir |
| Boş alanda sürükle | Kamerayı gezegen etrafında döndür (ataletli) |
| İki parmakla pinch | Yakınlaştır / uzaklaştır |
| Toplanabilire dokun | Topla |
| Çift dokunma | Kamerayı varsayılan açıya döndür |

**Kurallar:**
- Ay'ın dokunma alanı görselinden en az 2 kat büyük olur (parmak hassasiyeti).
- Ay'ı sürüklerken suyun **varacağı seviye** soluk bir kontur çizgisiyle önizlenir (gecikme yüzünden okunabilirlik için şart).
- Bölüm 1–2'de Ay ekvator yörüngesine kilitlidir (tek eksen). Bölüm 3'ten itibaren eğik yörünge açılır (iki eksen).
- Masaüstünde fare aynı şekilde çalışır; tekerlek zoom yapar.
- Haptik geri bildirim (`navigator.vibrate`) yalnızca Android'de çalışır; iOS Safari desteklemez. Bu yüzden haptik hiçbir zaman tek geri bildirim kanalı olmaz.

---

## 5. Hedefler ve Puanlama

- **Ana hedef** (bölümü geçmek için): ör. "2 gemiyi limana ulaştır", "3 köylüyü fenere götür".
- **3 yıldız** (isteğe bağlı, tekrar oynanabilirlik için):
  1. Hiçbir köy su basmadan bitir
  2. Ay hareket bütçesini aşma (ör. toplam en fazla 360°)
  3. Gizli inciyi topla
- **Başarısızlık:** Köy kaybı ya da gemi devrilmesi. Bölüm anında yeniden başlar (1 dokunuş, bekleme yok).
- **Geri alma:** Son 5 saniyeyi geri saran bir "zamanı geri sar" düğmesi düşünülüyor. Deterministik simülasyon bunu mümkün kılar (bkz. Teknik Mimari).

---

## 6. Görsel Yön

### 6.1 Atmosfer

Ay ışığında, sessiz ve büyülü bir gece. Gerçekçi değil; **stilize ve yumuşak**. Referans hissi: el yapımı bir maket, minyatür diorama.

### 6.2 Renk paleti (başlangıç önerisi)

| Rol | Renk | Hex |
|---|---|---|
| Gökyüzü (üst) | Gece laciverti | `#0B1026` |
| Gökyüzü (ufuk) | Mor-mavi | `#2A2F5B` |
| Derin su | Koyu petrol | `#0E3B5C` |
| Sığ su | Turkuaz | `#3FC1C9` |
| Köpük / kıyı | Soluk ay beyazı | `#E8F1F2` |
| Biyolüminesans | Elektrik turkuaz | `#5CFFE1` |
| Kara | Soğuk yeşil-gri | `#4F6D5A` |
| Kum | Ay ışığında bej | `#C9B99A` |
| Pencere ışıkları | Sıcak amber | `#FFB547` |
| Ay | Sıcak beyaz | `#FFF4D6` |

Soğuk tonlu dünya ve sıcak amber pencere ışıkları arasındaki kontrast, köyleri ve gemileri her zaman okunur kılar. Ayrıca oyuncuya korunacak şeyin ne olduğunu sezdirir.

### 6.3 Okyanus (ekranın yıldızı)

- Derinliğe göre renk: sığ turkuazdan derin laciverte
- Fresnel yansıma ve Ay'a doğru uzanan parıltı yolu
- Kıyılarda köpük şeridi
- Küçük dalgacıklar (kaydırılan normal map'ler)
- **Biyolüminesans:** Suyun hızlı yükseldiği ya da alçaldığı yerlerde turkuaz plankton parıltısı. Mekaniği doğrudan görselleştirir: su nerede hareket ediyorsa orası parlar.

### 6.4 Diğer görsel öğeler

- Prosedürel yıldızlı gökyüzü, ince bir galaksi bandı, ara sıra kayan yıldız
- Büyük, kraterli, hafif parlayan bir Ay
- Bloom: Ay, pencereler, fener ışığı ve plankton için
- Deniz fenerinin dönen ışık huzmesi
- Gemilerde fenerler, köylülerde küçük el lambaları (karanlıkta yürüyen ışık noktaları)
- İsteğe bağlı (yalnızca güçlü cihazlarda): tilt-shift bulanıklığı ile "maket" hissini güçlendirmek

---

## 7. Ses Yönü

- **Ambiyans:** Sürekli, yumuşak okyanus sesi. Gelgit hızına göre yükselir (|dh/dt|).
- **Müzik:** Sakin piyano ve pad'ler. Bölümler ilerledikçe katmanlar eklenir. Bölüm tamamlanınca müzikal bir çözülme gelir.
- **Geri bildirim sesleri:** Gemi limana girince düdük, köylü varınca çan, inci toplanınca kristal tını, sel uyarısında alçak bir gong.
- **Teknik not:** iOS'ta ses, ilk kullanıcı dokunuşundan sonra açılabilir. Başlangıç ekranındaki "Başla" dokunuşu bunun için kullanılır.

---

## 8. Anlatı (hafif)

Metin yok, sahnelerle anlatım. Gezegenin halkı yıllardır suyun keyfine göre yaşıyor. Sen, yeni uyanmış bir Ay olarak onlarla bir bağ kuruyorsun. Her bölüm sonunda gezegende kalıcı küçük bir değişiklik olur: yeni bir ev, yanan bir fener, bir festival. Son bölümde tüm gezegen ışıklarla dolar.

---

## 9. Erişilebilirlik

- Bilgi asla yalnızca renkle verilmez; sel ve hedef durumları ikonla da gösterilir.
- "Azaltılmış hareket" seçeneği: kamera sarsıntısını ve hızlı efektleri kapatır.
- Yazı boyutu sistem ayarına uyar (UI DOM tabanlıdır).
- Ses olmadan da tamamen oynanabilir.
