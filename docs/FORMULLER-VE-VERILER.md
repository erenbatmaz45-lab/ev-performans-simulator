# Formüller ve Veriler

Bu belge, EV Performans Modifiye Simülatöründe **hangi verilerin** ve **hangi formüllerin** kullanıldığını tek yerde toplar. Sayıların hepsi koddan okunarak üretilmiştir (`npm run belge`); kod değişirse belge yeniden üretilmelidir. Formüllerin her biri ilgili kod dosyasının başında da yazılıdır.

Her değerin yanında nereden geldiği yazar:

- **ÖZELLİK** — aracın yayımlanmış değeri ya da ölçüm dosyasının içindeki araç bilgisi.
- **VERİ** — Argonne dinamometre ölçümünden hesapla çıkarıldı (kalibrasyon).
- **VARSAYIM** — ölçümü yok; literatürdeki tipik değer ya da mühendislik tahmini. Doğrulanmadı.

## İçindekiler

1. Kullanılan veriler
2. Kullanılan formüller
3. Hangi veri hangi formülü besliyor
4. Neyin doğrulandığı, neyin doğrulanmadığı

## 1. Kullanılan veriler

### 1.1 Ölçüm verisi (Argonne National Laboratory dinamometresi)

Dosya: `nissan-leaf-eplus-2019-cycles.json` (proje kökünde). Araç: 2019 Nissan Leaf e+ (62 kWh). Üç standart sürüş döngüsü şasi dinamometresinde sürülmüş ve saniyede bir kez ölçüm alınmıştır.

| Döngü | Tür | Süre (s) | Mesafe (km) | Ort. / maks. hız (km/h) | SOC (%) | Ortam (°C) | Ölçülen enerji | En yüksek akım (A) | En yüksek tork (Nm) | Motor sıcaklığı (°C) |
|---|---|---|---|---|---|---|---|---|---|---|
| **UDDS** | şehir içi | 1.385 | 11,99 | 31,1 / 91,4 | 97,5 → 95,3 | 22,0 | 1.539 (128,4 Wh/km) | 115 | 129 | 23–38 |
| **HWY** | otoyol | 769 | 16,51 | 77,2 / 96,4 | 95,3 → 92,0 | 20,0 | 2.256 (136,6 Wh/km) | 90 | 124 | 38–46 |
| **US06** | sert sürüş | 639 | 12,87 | 72,4 / 129,3 | 89,9 → 86,2 | 20,4 | 2.426 (188,5 Wh/km) | 257 | 238 | 39–67 |

Dosyadaki sinyaller ve simülasyonda ne için kullanıldıkları:

| Sinyal | Birim | Ne için kullanıldı |
|---|---|---|
| Zaman | s | Zaman ekseni (1 s aralık) |
| Araç hızı | km/h | Simülasyonun **girdisi** (iki modda da). Ayrıca yol yükü kalibrasyonu ve menzil hesabındaki UDDS/HWY hız profilleri |
| SOC (şarj durumu) | % | Başlangıç değeri girdi; kapasite kalibrasyonu; simülasyon SOC çıktısıyla karşılaştırma |
| Batarya akımı | A | İç direnç, yardımcı yük, kayıp ve kapasite kalibrasyonu; simülasyon akımıyla karşılaştırma. Dosyada deşarj negatiftir; kodda bir kez işaret çevrilir |
| Batarya gerilimi | V | OCV ve iç direnç kalibrasyonu; simülasyon gerilimiyle karşılaştırma |
| Motor torku | Nm | Kayıp, yol yükü, rejenerasyon ve ısı kalibrasyonu. Tahmin Modunda karşılaştırma sinyali, **Doğrulama Modunda girdi** |
| Motor devri | rpm | Dişli oranı ve teker yarıçapının doğrulanması (devir/hız oranı) |
| Motor sıcaklığı | °C | Isıl ağ kalibrasyonu; ilk değer girdi; simülasyon sıcaklığıyla karşılaştırma (çözünürlük 1 °C) |
| Inverter sıcaklığı | °C | Isıl ağ kalibrasyonu; ilk değer girdi; simülasyon sıcaklığıyla karşılaştırma (çözünürlük 1 °C) |

**Verinin kapsadığı aralık:** hız ≤ 129 km/h, motor torku ≤ 238 Nm, batarya gücü ≤ ~97 kW, akım ≤ 257 A, SOC %86–97,5, motor sıcaklığı 23–67 °C. Veride **batarya sıcaklığı, fren ve lastik ölçümü yoktur.**

Dosyanın içindeki araç bilgileri (`vehicle_specs`):

| Alan | Değer |
|---|---|
| Motor tepe gücü | 160 kW |
| Motor tepe torku | 340 Nm |
| Batarya kapasitesi | 62 kWh |
| Paket nominal gerilimi | 360 V |
| Nihai dişli oranı | 8,139 |
| Teker yarıçapı | 0,3165 m |
| Lastik | 215/50R17 |
| Test ağırlığı | 1928 kg |

### 1.2 Yayımlanmış araç değerleri (ÖZELLİK)

"Teyit" sütunu, değerin bu çalışma sırasında bir kaynaktan ayrıca kontrol edilip edilmediğini söyler.

| Değer | Sayı | Kaynak | Teyit |
|---|---|---|---|
| Dinamometre test ağırlığı | 1928 kg | Ölçüm dosyası | Dosyadan okundu |
| Nihai dişli oranı | 8,139 | Ölçüm dosyası | Ölçülen devir/hız oranıyla %0,1 içinde uyumlu |
| Teker yarıçapı | 0,3165 m | Ölçüm dosyası | Ölçülen devir/hız oranıyla %0,1 içinde uyumlu |
| Boş ağırlık | 1731 kg | arenaev.com, ev-database.org | İnternetten teyit edildi |
| Hava direnci katsayısı Cd | 0,28 | Nissan (ZE1 Leaf) | İnternetten teyit EDİLEMEDİ; veriden serbest uydurulan Cd·A ile %3 içinde uyumlu |
| Ön alan | 2,276 m² | Yaygın alıntılanan değer | İnternetten teyit EDİLEMEDİ; yukarıdaki uyum Cd·A çarpımı içindir |
| Seri hücre grubu | 96 (96s3p, 288 hücre) | ev-database.org | İnternetten teyit edildi |
| Nominal kapasite | 176 Ah | Nissan | Teyit edilemedi; veriden hesaplanan kapasite bununla %1,4 içinde uyumlu |
| Kullanılabilir enerji oranı | 95,2 % (59 / 62 kWh) | ev-database.org | İnternetten teyit edildi |
| Motor gücü (fabrika sınırı) | 160 kW | Ölçüm dosyası, Nissan | İnternetten teyit edildi |
| Motor torku (fabrika sınırı) | 340 Nm | Ölçüm dosyası, Nissan | Dosyadan okundu |
| Hız sınırlayıcı | 157 km/h | Nissan | İnternetten teyit edildi |
| Dingil mesafesi | 2,70 m | Nissan | Teyit edilemedi |
| İz genişliği | 1,54 m | Nissan | Teyit edilemedi |
| Yayımlanan 0-100 km/h | 6,9–7,3 s | ev-database.org (6,9), arenaev.com (7,3) | İnternetten teyit edildi; yalnız çapraz kontrol için kullanılır |
| Yayımlanan EPA menzili | 346–364 km | EPA etiketi, fueleconomy.gov (SV/SL Plus 215 mi, araç no 41277; S Plus 226 mi, araç no 41276) | İnternetten teyit edildi (2026-11-30, fueleconomy.gov "Total Range"); yalnız çapraz kontrol için kullanılır |

### 1.3 Ölçümden hesaplanan değerler (VERİ)

Bu değerler `npm run calibrate` ile ölçüm dosyasından çıkarılır ve `src/validation/leaf-calibration.json` dosyasına yazılır. Yöntemler bölüm 2.18'dedir.

| Değer | Sayı | Nasıl hesaplandı | Uyum hatası |
|---|---|---|---|
| Yardımcı yük | 198,7 W | Araç dururken ortalama gerilim × akım | — |
| Batarya kapasitesi | 173,5 Ah | SOC ile çekilen Ah arasındaki doğrunun eğimi | — |
| Paket omik direnci R0 | 36,5 mΩ | Gerilim–akım regresyonu | gerilim RMSE 0,27 V |
| Polarizasyon direnci R1 | 50,4 mΩ | Aynı regresyon (süzülmüş akım terimi) | aynı |
| Polarizasyon zaman sabiti τ1 | 40 s | Izgara taraması (0–80 s), en düşük hata | aynı |
| Paket OCV, SOC %86,1 | 386,8 V | Aynı regresyonun sabit ve SOC terimleri | aynı |
| Paket OCV, SOC %97,5 | 401,6 V | Aynı regresyon | aynı |
| Motor bakır kaybı katsayısı kc | 0,02227 W/Nm² | Kayıp regresyonu (negatif olmayan en küçük kareler) | kayıp RMSE 537 W |
| Motor demir kaybı katsayısı ki | 1,533 W/(rad/s) | Aynı regresyon | aynı |
| Motor yüke bağlı kayıp katsayısı kp | 0,0365 | Aynı regresyon | aynı |
| Bakır kaybı referans sıcaklığı | 40,6 °C | Ölçülen motor sıcaklığının ortalaması | — |
| Dönen kütle eşdeğeri | 51,5 kg | Tahrik kuvveti–ivme regresyonu | kuvvet RMSE 116 N |
| Yuvarlanma direnci katsayısı Crr | 0,00889 | Aynı regresyonun sabit terimi | aynı |
| Hıza bağlı direnç c1 | 1,99 N/(m/s) | Aynı regresyonun hız terimi | aynı |
| Serbest uydurulan Cd·A (yalnız karşılaştırma) | 0,620 m² | Aynı regresyona v² terimi eklenerek | yayımlanan 0,637 m² |
| Rejenerasyon payı | 94,1 % | Frenleme örneklerinde motor torku / gereken tork; batarya şarj sınırına dayanmış 42 örnek dışarıda | — |
| Rejenerasyon düşük hız sönüm hızı | 0,25 m/s | Izgara taraması (0,25, 0,50, 0,75, 1,00, 1,25, 1,50, 2,00, 2,50, 3,00 m/s); 15 km/h altındaki 124 frenleme örneği | tork RMSE 15,9 Nm (2 m/s'de 21,7 Nm) |
| Rejenerasyon güç tavanı | 42,8 kW | Veride görülen en büyük değer | — |
| Şarj sınırının görüldüğü en düşük SOC | %95,3 | Şarj sınırına dayanmış örneklerin şarj örneklerinin en az %5'i olduğu döngülerdeki en düşük SOC; modelde sınır yok, yalnız uyarı eşiği | — |
| Rejenerasyon tork tavanı | 191 Nm | Veride görülen en büyük değer | — |
| Sargı ısı kapasitesi C_w | 2.354 J/K | Isıl ağ uydurması (desen araması) | sıcaklık RMSE 0,66 °C |
| Sargı–stator ısıl direnci R_ws | 0,1135 K/W | Aynı uydurma | aynı |
| Stator ısı kapasitesi C_s | 5.875 J/K | Aynı uydurma | aynı |
| Stator–su ısıl direnci R_sc | 0,0139 K/W | Aynı uydurma | aynı |
| Su devresi ısı kapasitesi C_c | 74.936 J/K | Aynı uydurma (zayıf belirlenir) | aynı |
| Radyatör iletkenliği g0 | 176,6 W/K | Aynı uydurma (zayıf belirlenir) | aynı |
| Radyatör hız terimi g1 | 2,83 W/K per m/s | Aynı uydurma (zayıf belirlenir) | aynı |
| Inverter sensör direnci R_sensör | 0,0001 K/W | Aynı uydurma; arama alt sınırına dayandı | aynı |

### 1.4 Varsayımlar (VARSAYIM)

Ölçümü olmayan stok araç değerleri. Kod: `src/vehicle/leaf.ts`.

| Değer | Sayı | Dayanak |
|---|---|---|
| Sürücü kütlesi | 75 kg | Standart sürücü |
| Dişli + diferansiyel verimi | 97 % | Tek kademeli helisel redüktörde tipik %96–98; veriden ayrıştırılamıyor |
| Motor tork sabiti kt | 0,64 Nm/A | ORNL 2012 Leaf testi: 280 Nm ≈ 442 A rms |
| Inverter kaybı, doğrusal terim a1 | 3,84 W/A | Si IGBT modülü veri sayfası sınıfı hesap: iletim 2,30 + anahtarlama 1,54 |
| Inverter kaybı, karesel terim a2 | 0,0036 W/A² | Aynı hesap (iletim direnci ≈ 1,2 mΩ) |
| Inverter en yüksek faz akımı | 560 A rms | 340 Nm için gereken ~530 A + pay |
| Jonksiyon ısıl direnci | 0,018 K/W | Modül başına ~0,115 K/W, altı anahtar |
| Jonksiyon sıcaklığı sınırı | 150 °C | Si IGBT için tipik |
| Motor donanım tepe torku | 360 Nm | Fabrika sınırının (340 Nm) biraz üstü; ölçüm yok |
| Motor donanım tepe gücü | 180 kW | Fabrika sınırının (160 kW) biraz üstü; ölçüm yok |
| Motor gücünün tanımlandığı gerilim | 350 V | Paket nominal gerilimi |
| Alan zayıflatma köşe devri | 5800 rpm | Nissan: 160 kW 4600–5800 rpm arasında |
| Alan zayıflatma üssü k | 0,75 | Köşe devrinin üstünde gücün düşüş hızı; ölçüm yok |
| Motor en yüksek devri | 11000 rpm | 157 km/h ≈ 10 710 rpm gerektirir; biraz üstü |
| Rotor ataleti | 0,030 kg·m² | Bu boyutta motor için tipik |
| Sargıda güç düşürme başlangıcı | 150 °C | H sınıfı yalıtım (180 °C) için tipik eşik |
| Sargı sıcaklığı tavanı | 180 °C | H sınıfı yalıtım |
| Hücre tepe deşarj akımı (~10 s) | 580 A (≈ 3,3C) | Enerji tipi NMC kese hücre sınıfı |
| Sürekli deşarj akımı | 264 A (≈ 1,5C) | Aynı |
| Rejenerasyon tepe akımı | 200 A | Hızlı şarj akımı mertebesi |
| En düşük hücre gerilimi (yük altında) | 2,8 V | NMC için tipik alt sınır |
| Paket ısı kapasitesi | 370 kJ/K | ~410 kg paket × ~900 J/kg·K |
| Paketin ortama ısı atımı | 12 W/K | Fansız paket; zaman sabiti ≈ 8,5 saat |
| Bataryada güç düşürme başlangıcı | 48 °C | Tipik BMS eşiği |
| Batarya sıcaklığı tavanı | 60 °C | Tipik BMS eşiği |
| Fabrika BMS akım oranı | 85 % | Hücre tepe akımının bir kısmına izin verilir varsayımı |
| Lastik tutuşu μ (boyuna) | 0,90 | Eko yaz lastiği, kuru asfalt |
| Lastik tutuşu μ (yanal) | 0,88 | Aynı |
| Ağırlık merkezi yüksekliği | 0,52 m | Zemin altı bataryalı hatchback için tipik |
| Ön aks ağırlık oranı | 58 % | Önden çekişli hatchback için tipik |
| Kaldırma katsayısı (ön) | 0,05 | Hatchback gövde için tipik hafif kaldırma |
| Kaldırma katsayısı (arka) | 0,08 | Aynı |
| Açık diferansiyelde düz hat çekiş kullanımı | 95 % | İki teker arasında ~%5 tutuş farkı |
| Ön disk çifti ısı kapasitesi | 7,2 kJ/K | 283×28 mm disk ≈ 7,5 kg × 2 × 480 J/kg·K |
| Disk soğuması, sabit terim h0 | 15 W/K | Tipik taşınım katsayısı |
| Disk soğuması, hız terimi h1 | 2,5 W/K per m/s | Aynı |
| Fren fade başlangıcı | 400 °C | Standart balata için tipik |
| Fren fade en kötü noktası | 650 °C | Aynı |
| Fade tabanı (kuvvet çarpanı) | 0,50 | Aynı |
| Fren sisteminin üretebildiği yavaşlama | 1,15 g | ABS sınırına ulaşmaya yeter |
| Dişli kutusu tork kapasitesi | 400 Nm | 340 Nm için tasarım + pay |

**Batarya OCV eğrisi.** Ölçülen SOC penceresinde (%86,1–97,5) veriden; pencerenin altında genel NMC/grafit hücre eğrisi kullanılır (VARSAYIM) ve pencere alt ucunda ölçüme ölçeklenir. Genel eğri (hücre başına):

| SOC (%) | 0 | 2 | 5 | 10 | 20 | 30 | 40 | 50 | 60 | 70 | 80 | 86 | 90 | 100 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| OCV (V) | 3,00 | 3,30 | 3,43 | 3,50 | 3,59 | 3,64 | 3,68 | 3,73 | 3,80 | 3,89 | 3,98 | 4,04 | 4,08 | 4,19 |

### 1.5 Sabitler ve hesap ayarları

| Sabit | Değer | Açıklama |
|---|---|---|
| Yerçekimi ivmesi g | 9,80665 m/s² | Standart |
| Hava yoğunluğu ρ | 1,2 kg/m³ | Standart (20 °C, deniz seviyesi) |
| Bakırın direnç sıcaklık katsayısı α_Cu | 0,0039 1/K | Malzeme sabiti |
| Güç faktörü × motor verimi (inverter güç sınırı) | 0,85 | VARSAYIM: gömülü mıknatıslı makinelerde 0,85–0,9 |
| Chiller etkinlik katsayısı | 2,5 | VARSAYIM: otomotiv klimalarında 2–3 |
| Sürtünme fren enerjisinin ön disklere payı | 70 % | VARSAYIM: önden ağır binek araç |
| EPA etiket düzeltme çarpanı | 0,7 | EPA'nın elektrikli araç etiketinde kullandığı varsayılan çarpan |
| Karma tüketimde şehir ağırlığı | 55 % (otoyol 45 %) | EPA karma hesap ağırlıkları |
| Menzil döngülerinin başlatıldığı SOC | 80 % | Sonuç başlangıç şarjı ayarından etkilenmesin diye sabit |
| Başlangıç sıcaklıkları (ortama göre) | sargı +15, stator +15, su +10, batarya +5, fren +25 °C | VARSAYIM: normal sürüşle ısınmış araç |
| Hızlanma integrasyon adımı | 10 ms | Sabit adım |
| Tekrarlı hızlanma | 20 tekrar, 20 ms adım, 0,5 g frenleme, 5 s bekleme | Test tanımı |
| Pist simülasyonu | 12 tur, 4 m adım, 2.260 m sentetik pist | Test tanımı |
| Menzil uyarı eşikleri | −10 % uyarı, −25 % kritik | Stoka göre düşüş |

Örnek pistin bölümleri (sırasıyla; yarıçap yazmayanlar düzlüktür):

| Bölüm | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Uzunluk (m) | 520 | 100 | 160 | 60 | 110 | 70 | 300 | 110 | 140 | 75 | 210 | 55 | 90 | 110 | 150 |
| Yarıçap (m) | düz | 55 | düz | 30 | düz | 22 | düz | 90 | düz | 40 | düz | 28 | düz | 65 | düz |

### 1.6 Modifiye kademelerinin değerleri

Her kademe için stok araca göre **değişen bütün değerler** aşağıdadır (koddan otomatik çıkarılır). Hiçbir kademe araç üzerinde ölçülmemiştir; kaynak sınıfları: *veri sayfası sınıfı* (bir ürün ailesinin yayımlanmış tipik değerleri), *literatür*, *varsayım*.

#### Batarya

**Stok — Stok 62 kWh (AESC NMC, pasif soğutma)**

- Ne değişiyor: 96s3p, ~174 Ah. Hücre tepe akımı ~3,3C (580 A), sürekli ~1,5C.
- Kaynak: Kapasite, iç direnç ve OCV: Argonne verisinden kalibre. Akım sınırları: varsayım (enerji tipi NMC kese hücre sınıfı).

**Kademe 1 — Yeni nesil 62 kWh (yüksek güçlü NMC kese hücre)**

- Ne değişiyor: Aynı kapasite; tepe 4,5C (780 A), sürekli 2C; iç direnç −%25; −25 kg.
- Kaynak: Veri sayfası sınıfı: LG E66A tipi ~65 Ah kese hücreler (Taycan/e-tron GT paketi ~4–6C kısa süreli deşarj, ~260 Wh/kg). Direnç ölçeği varsayım.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Omik direnç R0 | 0,0365 Ω | 0,0274 Ω |
| Polarizasyon direnci R1 | 0,0504 Ω | 0,0378 Ω |
| Hücre tepe deşarj akımı | 580 A | 780 A |
| Sürekli deşarj akımı | 264 A | 350 A |
| Rejenerasyon tepe akımı | 200 A | 300 A |
| Isı kapasitesi | 370.000 J/K | 347.800 J/K |
| Kütle farkı | 0 kg | -25 kg |

**Kademe 2 — Büyük paket 82 kWh (96s4p eşdeğeri)**

- Ne değişiyor: ~231 Ah; tepe 4,5C (1040 A), sürekli 2C; iç direnç −%44; +70 kg.
- Kaynak: Veri sayfası sınıfı: K1 hücreleri, paralel sayısı 3→4 (direnç ∝ 1/paralel). Kütle: ~+20 kWh × ~3,5 kg/kWh paket düzeyi (varsayım).

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Kapasite | 174 Ah | 231 Ah |
| Omik direnç R0 | 0,0365 Ω | 0,0205 Ω |
| Polarizasyon direnci R1 | 0,0504 Ω | 0,0284 Ω |
| Hücre tepe deşarj akımı | 580 A | 1.040 A |
| Sürekli deşarj akımı | 264 A | 465 A |
| Rejenerasyon tepe akımı | 200 A | 400 A |
| Isı kapasitesi | 370.000 J/K | 432.900 J/K |
| Kütle farkı | 0 kg | 70 kg |

**Kademe 3 — Yarış paketi 45 kWh (yüksek güç silindirik hücre)**

- Ne değişiyor: ~126 Ah; tepe 10C (1260 A), sürekli 5C; −130 kg. Menzil belirgin düşer.
- Kaynak: Veri sayfası sınıfı: Molicel P42A tipi 21700 güç hücresi (4,2 Ah, 45 A sürekli ≈ 10,7C, DCIR ~16 mΩ → Ah başına direnç stokun ~%55'i). Paket kütlesi ~160 Wh/kg varsayımı.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Kapasite | 174 Ah | 126 Ah |
| Omik direnç R0 | 0,0365 Ω | 0,0277 Ω |
| Polarizasyon direnci R1 | 0,0504 Ω | 0,0382 Ω |
| Hücre tepe deşarj akımı | 580 A | 1.260 A |
| Sürekli deşarj akımı | 264 A | 630 A |
| Rejenerasyon tepe akımı | 200 A | 500 A |
| Isı kapasitesi | 370.000 J/K | 251.600 J/K |
| Güç düşürme başlangıcı | 48 °C | 55 °C |
| Sıcaklık tavanı | 60 °C | 65 °C |
| Kütle farkı | 0 kg | -130 kg |

#### Motor

**Stok — Stok EM57 (160 kW / 340 Nm)**

- Ne değişiyor: Donanım zarfı ~180 kW / 360 Nm varsayıldı; fabrika yazılımı 160 kW / 340 Nm ile sınırlar.
- Kaynak: Kayıp ve ısı parametreleri: Argonne verisinden kalibre. Donanım zarfı: varsayım.

**Kademe 1 — Yeniden sarılmış EM57 (200 kW / 400 Nm)**

- Ne değişiyor: Hairpin sargı: bakır kaybı −%15; tepe tork için ~625 A faz akımı ister.
- Kaynak: Varsayım: dönüşüm (EV conversion) topluluğunda Leaf motorlarının fabrika gücünün üstünde çalıştırılması deneyimi; hairpin sargının dolgu faktörü kazancı (literatür ~%10–20 düşük DC direnç).

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Donanım tepe torku | 360 Nm | 400 Nm |
| Donanım tepe gücü | 180 kW | 200 kW |
| Bakır kaybı katsayısı kc | 0,0223 W/Nm² | 0,0189 W/Nm² |
| Rejenerasyon tepe torku | 191 Nm | 250 Nm |
| Kütle farkı | 0 kg | 3 kg |

**Kademe 2 — Performans PMSM (250 kW / 450 Nm, yağ soğutmalı)**

- Ne değişiyor: 16 000 rpm; tepe tork için ~800 A faz akımı ister; +10 kg.
- Kaynak: Veri sayfası sınıfı: Tesla Model 3 Performance arka tahrik ünitesi sınıfı (≈ 211–250 kW, ≈ 420–450 Nm, ≈ 17–18 bin rpm). Kayıp ve ısıl parametreler stok modelin ölçeklenmişi (varsayım).

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Donanım tepe torku | 360 Nm | 450 Nm |
| Donanım tepe gücü | 180 kW | 250 kW |
| Alan zayıflatma köşe devri | 5.800 rpm | 6.500 rpm |
| En yüksek devir | 11.000 rpm | 16.000 rpm |
| Tork sabiti kt | 0,6400 Nm/A | 0,5600 Nm/A |
| Bakır kaybı katsayısı kc | 0,0223 W/Nm² | 0,0160 W/Nm² |
| Demir kaybı katsayısı ki | 1,53 W/(rad/s) | 1,38 W/(rad/s) |
| Yüke bağlı kayıp katsayısı kp | 0,0365 | 0,0310 |
| Sargı ısı kapasitesi | 2.354 J/K | 3.060 J/K |
| Sargı–stator ısıl direnci | 0,1135 K/W | 0,0624 K/W |
| Stator ısı kapasitesi | 5.875 J/K | 7.931 J/K |
| Stator–su ısıl direnci | 0,0139 K/W | 0,0104 K/W |
| Rejenerasyon tepe torku | 191 Nm | 300 Nm |
| Rotor ataleti | 0,0300 kg·m² | 0,0450 kg·m² |
| Kütle farkı | 0 kg | 10 kg |

**Kademe 3 — Yarış sınıfı ünite (350 kW / 600 Nm)**

- Ne değişiyor: 18 000 rpm; tepe tork için ~1000 A faz akımı ister; +25 kg.
- Kaynak: Veri sayfası sınıfı: Tesla Plaid / Lucid sınıfı yüksek güç yoğunluklu PMSM (motor başına ≈ 300–500 kW). Kayıp ve ısıl parametreler stok modelin ölçeklenmişi (varsayım).

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Donanım tepe torku | 360 Nm | 600 Nm |
| Donanım tepe gücü | 180 kW | 350 kW |
| Alan zayıflatma köşe devri | 5.800 rpm | 6.500 rpm |
| En yüksek devir | 11.000 rpm | 18.000 rpm |
| Tork sabiti kt | 0,6400 Nm/A | 0,6000 Nm/A |
| Bakır kaybı katsayısı kc | 0,0223 W/Nm² | 0,0122 W/Nm² |
| Demir kaybı katsayısı ki | 1,53 W/(rad/s) | 1,99 W/(rad/s) |
| Yüke bağlı kayıp katsayısı kp | 0,0365 | 0,0310 |
| Sargı ısı kapasitesi | 2.354 J/K | 4.001 J/K |
| Sargı–stator ısıl direnci | 0,1135 K/W | 0,0454 K/W |
| Stator ısı kapasitesi | 5.875 J/K | 9.988 J/K |
| Stator–su ısıl direnci | 0,0139 K/W | 0,008321 K/W |
| Rejenerasyon tepe torku | 191 Nm | 400 Nm |
| Rotor ataleti | 0,0300 kg·m² | 0,0600 kg·m² |
| Kütle farkı | 0 kg | 25 kg |

#### Inverter

**Stok — Stok Si IGBT (560 A rms)**

- Ne değişiyor: Kayıp ≈ 3,84·I + 0,0036·I² W. Kısmi yükte diz gerilimi yüzünden verimsiz.
- Kaynak: Veri sayfası sınıfı: 650–750 V otomotiv IGBT modülü, 5 kHz (hesap leaf.ts içinde). Akım sınırı: varsayım.

**Kademe 1 — SiC MOSFET (650 A rms)**

- Ne değişiyor: Kayıp ≈ 0,75·I + 0,0075·I² W: kısmi yükte ~3 kat az kayıp → menzil artar. T_j 175 °C.
- Kaynak: Veri sayfası sınıfı: 750–1200 V SiC güç modülleri (R_ds,on ≈ 2,5 mΩ sıcak → 3·R·I²; anahtarlama enerjisi Si IGBT'nin ~%20–30'u, 10 kHz). Literatür: SiC inverterle %3–6 menzil kazancı bildirimleri.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Yarı iletken | Si IGBT | SiC MOSFET |
| En yüksek faz akımı | 560 A rms | 650 A rms |
| Kayıp, doğrusal terim a1 | 3,84 W/A | 0,7500 W/A |
| Kayıp, karesel terim a2 | 0,003600 W/A² | 0,007500 W/A² |
| Jonksiyon ısıl direnci | 0,0180 K/W | 0,0220 K/W |
| Jonksiyon sıcaklığı sınırı | 150 °C | 175 °C |
| Kütle farkı | 0 kg | -3 kg |

**Kademe 2 — SiC MOSFET yüksek akım (900 A rms)**

- Ne değişiyor: Daha büyük yonga alanı: kayıp ≈ 0,75·I + 0,0050·I² W; güçlü motorların tork akımını verir.
- Kaynak: Veri sayfası sınıfı: paralel yongalı yüksek akım SiC modülleri (R_ds,on ≈ 1,7 mΩ sıcak). Varsayım: ısıl direnç yonga alanıyla ölçeklendi.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Yarı iletken | Si IGBT | SiC MOSFET |
| En yüksek faz akımı | 560 A rms | 900 A rms |
| Kayıp, doğrusal terim a1 | 3,84 W/A | 0,7500 W/A |
| Kayıp, karesel terim a2 | 0,003600 W/A² | 0,005000 W/A² |
| Jonksiyon ısıl direnci | 0,0180 K/W | 0,0160 K/W |
| Jonksiyon sıcaklığı sınırı | 150 °C | 175 °C |

**Kademe 3 — GaN HEMT (600 A rms, deneysel)**

- Ne değişiyor: En düşük anahtarlama kaybı: ≈ 0,35·I + 0,0075·I² W. Bu güçte seri üretim çekiş inverteri yok.
- Kaynak: Literatür: 650 V GaN çekiş inverteri prototipleri (yüksek anahtarlama frekansı, çok düşük anahtarlama kaybı). Akım ve ısıl değerler varsayım; GaN'ın R_on'u sıcaklıkla hızlı artar, T_j 150 °C alındı.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Yarı iletken | Si IGBT | GaN HEMT |
| En yüksek faz akımı | 560 A rms | 600 A rms |
| Kayıp, doğrusal terim a1 | 3,84 W/A | 0,3500 W/A |
| Kayıp, karesel terim a2 | 0,003600 W/A² | 0,007500 W/A² |
| Jonksiyon ısıl direnci | 0,0180 K/W | 0,0300 K/W |
| Kütle farkı | 0 kg | -5 kg |

#### Yazılım

**Stok — Fabrika yazılımı**

- Ne değişiyor: 160 kW / 340 Nm tavan, BMS hücre tepe akımının %85'i, 157 km/h sınırlayıcı.
- Kaynak: Güç/tork/hız: Nissan özellikleri. BMS oranı: varsayım. Rejenerasyon payı ve tavanı: Argonne verisinden.

**Kademe 1 — Kademe 1: +%10 güç, sınırlayıcı 180 km/h**

- Ne değişiyor: 176 kW / 360 Nm tavan, BMS %92. Donanım bunu veremiyorsa kazanç olmaz.
- Kaynak: Literatür: piyasadaki EV yazılım paketleri tipik olarak +%10–20 güç verir (ör. üretici "hızlanma artışı" paketleri). Değerler varsayım.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Güç tavanı | 160 kW | 176 kW |
| Tork tavanı | 340 Nm | 360 Nm |
| BMS akım oranı (× hücre tepe akımı) | 0,8500 | 0,9200 |
| Hız sınırlayıcı | 157 km/h | 180 km/h |

**Kademe 2 — Kademe 2: sınırlar donanıma kadar açık**

- Ne değişiyor: Güç/tork tavanı yok, BMS hücre tepe akımının %100'ü, hız sınırlayıcı kapalı, rejenerasyon 60 kW.
- Kaynak: Varsayım: yazılım tavanlarının kaldırılıp donanım değerlerinin sınır yapılması.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Güç tavanı | 160 kW | yok kW |
| Tork tavanı | 340 Nm | yok Nm |
| BMS akım oranı (× hücre tepe akımı) | 0,8500 | 1 |
| Hız sınırlayıcı | 157 km/h | yok km/h |
| Rejenerasyon güç tavanı | 42,8 kW | 60 kW |

**Kademe 3 — Kademe 3: yarış haritası (hücre sınırının %15 üstü)**

- Ne değişiyor: BMS %115 (hücre tepe sınırı AŞILIR), ısıl eşikler +10 °C, rejenerasyon 80 kW. Ömür ve güvenlik riski.
- Kaynak: Varsayım: koruma paylarının bilinçli olarak kısılması. Hücre üreticisi sınırlarının aşılması garanti dışıdır.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Güç tavanı | 160 kW | yok kW |
| Tork tavanı | 340 Nm | yok Nm |
| BMS akım oranı (× hücre tepe akımı) | 0,8500 | 1,15 |
| Hız sınırlayıcı | 157 km/h | yok km/h |
| Isıl eşik gecikmesi | 0 °C | 10 °C |
| Rejenerasyon güç tavanı | 42,8 kW | 80 kW |

#### Soğutma

**Stok — Stok (motor/inverter sıvı, batarya pasif)**

- Ne değişiyor: Batarya fansız: ısıyı çok yavaş atar (zaman sabiti ~8,5 saat).
- Kaynak: Radyatör ve su devresi: Argonne verisinden kalibre. Batarya ısı atımı: varsayım (ölçüm yok).

**Kademe 1 — Büyük radyatör + yüksek debili pompa**

- Ne değişiyor: Radyatör iletkenliği ×1,6; su hacmi +%20; motor ceketi akışı +%15; +40 W pompa.
- Kaynak: Literatür: radyatör UA ön alanla ve hava debisiyle yaklaşık doğrusal artar; değerler varsayım.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Radyatör iletkenliği g0 | 177 W/K | 283 W/K |
| Radyatör hız terimi g1 | 2,83 W/K per m/s | 4,53 W/K per m/s |
| Su devresi ısı kapasitesi | 74.936 J/K | 89.923 J/K |
| Motor ısı atımı çarpanı | 1 | 1,15 |
| Pompa/fan tüketimi | 0 W | 40 W |
| Kütle farkı | 0 kg | 4 kg |

**Kademe 2 — K1 + batarya sıvı soğutma plakası**

- Ne değişiyor: Batarya ayrı radyatörle ortama ~150 W/K ısı atar (stok ~12 W/K); pompalar +70 W; +14 kg.
- Kaynak: Literatür: sıvı soğutmalı paketlerde hücre–soğutucu iletkenliği pasif paketin 10 katı mertebesinde. Sonradan takma (retrofit) değeri varsayım.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Radyatör iletkenliği g0 | 177 W/K | 283 W/K |
| Radyatör hız terimi g1 | 2,83 W/K per m/s | 4,53 W/K per m/s |
| Su devresi ısı kapasitesi | 74.936 J/K | 89.923 J/K |
| Motor ısı atımı çarpanı | 1 | 1,15 |
| Batarya ısı atımı | 12 W/K | 150 W/K |
| Pompa/fan tüketimi | 0 W | 70 W |
| Kütle farkı | 0 kg | 14 kg |

**Kademe 3 — Chiller (batarya) + motor yağ püskürtme + çift radyatör**

- Ne değişiyor: Batarya 32 °C üstüne çıkınca klima devresi devreye girer (en çok 5 kW ısı; kompresör gücü ≈ ısı/2,5); radyatör ×2; motor ısı atımı ×1,6; pompalar +100 W; +22 kg.
- Kaynak: Literatür: modern EV'lerde chiller kapasitesi tipik 4–8 kW; yağ püskürtmeli stator soğutma su ceketine göre %40–80 daha iyi ısı atımı. Değerler varsayım.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Radyatör iletkenliği g0 | 177 W/K | 353 W/K |
| Radyatör hız terimi g1 | 2,83 W/K per m/s | 5,67 W/K per m/s |
| Su devresi ısı kapasitesi | 74.936 J/K | 97.417 J/K |
| Motor ısı atımı çarpanı | 1 | 1,60 |
| Bataryanın ısı attığı yer | ambient | chiller |
| Batarya ısı atımı | 12 W/K | 300 W/K |
| Chiller devreye girme sıcaklığı | 25 °C | 32 °C |
| Chiller en çok çektiği ısı | 0 W | 5.000 W |
| Pompa/fan tüketimi | 0 W | 100 W |
| Kütle farkı | 0 kg | 22 kg |

#### Aerodinamik

**Stok — Stok gövde (Cd 0,28)**

- Ne değişiyor: Ön alan 2,276 m²; hafif kaldırma.
- Kaynak: Cd: Nissan. Ön alan: yaygın alıntılanan değer. Veriden serbest uydurulan Cd·A bununla %3 içinde örtüşüyor.

**Kademe 1 — Alt kaplama + düz jant kapakları (Cd 0,265)**

- Ne değişiyor: Sürtünme −%5; menzile özellikle otoyolda yarar.
- Kaynak: Literatür (Hucho, "Aerodynamics of Road Vehicles"): alt kaplama ΔCd ≈ −0,01…−0,02; kapalı jant ΔCd ≈ −0,005…−0,01.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Hava direnci katsayısı Cd | 0,2800 | 0,2650 |
| Kütle farkı | 0 kg | 4 kg |

**Kademe 2 — K1 + 30 mm alçaltma + arka difüzör (Cd 0,25)**

- Ne değişiyor: Ön alan −%1; kaldırma azalır.
- Kaynak: Literatür (Hucho): 30 mm alçaltma ΔCd ≈ −0,01…−0,015 ve kaldırmada azalma. Değerler varsayım.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Hava direnci katsayısı Cd | 0,2800 | 0,2500 |
| Ön alan | 2,28 m² | 2,25 m² |
| Kaldırma katsayısı (ön) | 0,0500 | 0,0200 |
| Kaldırma katsayısı (arka) | 0,0800 | 0 |
| Kütle farkı | 0 kg | 8 kg |

**Kademe 3 — Pist paketi: splitter + büyük arka kanat (Cd 0,34)**

- Ne değişiyor: Bastırma kuvveti (C_L ≈ −0,40) viraj ve frenlemeye yarar; sürtünme +%21 → menzil ve son hız düşer.
- Kaynak: Literatür: binek araca eklenen kanat/splitter paketlerinde ΔCd ≈ +0,03…+0,08, C_L ≈ −0,2…−0,5. Değerler varsayım.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Hava direnci katsayısı Cd | 0,2800 | 0,3400 |
| Ön alan | 2,28 m² | 2,30 m² |
| Kaldırma katsayısı (ön) | 0,0500 | -0,1200 |
| Kaldırma katsayısı (arka) | 0,0800 | -0,2800 |
| Kütle farkı | 0 kg | 15 kg |

#### Ağırlık azaltma

**Stok — Stok**

- Ne değişiyor: Boş ağırlık 1731 kg + 75 kg sürücü.
- Kaynak: Boş ağırlık: yayımlanmış özellik.

**Kademe 1 — Hafif: −40 kg**

- Ne değişiyor: Arka koltuk, bagaj döşemesi, hafif 12 V akü.
- Kaynak: Varsayım: tipik sökülebilir parça kütleleri (arka koltuk ~20–25 kg, 12 V akü farkı ~8–10 kg).

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Kütle farkı | 0 kg | -40 kg |

**Kademe 2 — Orta: −90 kg**

- Ne değişiyor: Hafif ön koltuklar, iç trim ve ses yalıtımının sökülmesi.
- Kaynak: Varsayım: pist günü araçlarında tipik hafifletme (ön koltuk başına ~10–15 kg, trim/yalıtım ~25–30 kg).

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Kütle farkı | 0 kg | -90 kg |

**Kademe 3 — Yarış: −180 kg**

- Ne değişiyor: Tam soyma, polikarbonat camlar, karbon kaput/kapak.
- Kaynak: Varsayım: yarış hazırlığında ulaşılan tipik değerler; yola çıkış uygunluğunu etkiler.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Kütle farkı | 0 kg | -180 kg |

#### Lastik ve teker

**Stok — Stok 215/50R17 eko lastik**

- Ne değişiyor: μ ≈ 0,90; Crr veriden 0,0089 (AB etiketi C sınıfına denk).
- Kaynak: Crr ve hıza bağlı terim: Argonne verisinden kalibre. μ: varsayım (eko yaz lastiği, kuru asfalt).

**Kademe 1 — Düşük dirençli eko lastik (AB etiketi A)**

- Ne değişiyor: Crr 0,0062; tutuş biraz düşer (μ 0,88).
- Kaynak: AB 2020/740 lastik etiketi: A sınıfı yuvarlanma direnci ≤ 6,5 kg/t. μ: varsayım.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Tutuş μ (boyuna) | 0,9000 | 0,8800 |
| Tutuş μ (yanal) | 0,8800 | 0,8600 |
| Yuvarlanma direnci Crr | 0,008887 | 0,006200 |

**Kademe 2 — UHP yaz lastiği**

- Ne değişiyor: μ 1,05; Crr 0,0100 (AB etiketi D); +2 kg.
- Kaynak: AB 2020/740: D sınıfı 9,1–10,5 kg/t. μ: literatür (UHP yaz lastiği kuru asfalt ~1,0–1,1).

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Tutuş μ (boyuna) | 0,9000 | 1,05 |
| Tutuş μ (yanal) | 0,8800 | 1,03 |
| Yuvarlanma direnci Crr | 0,008887 | 0,0100 |
| Kütle farkı (4 teker) | 0 kg | 2 kg |

**Kademe 3 — UHP + hafif dövme jant (teker başına −4 kg)**

- Ne değişiyor: Aynı lastik; dönel atalet −%18, toplam −16 kg.
- Kaynak: Varsayım: 17" döküm → dövme jant kütle farkı ~3–5 kg/teker; atalet kütleyle ölçeklendi.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Tutuş μ (boyuna) | 0,9000 | 1,05 |
| Tutuş μ (yanal) | 0,8800 | 1,03 |
| Yuvarlanma direnci Crr | 0,008887 | 0,0100 |
| Teker ataleti | 0,7931 kg·m² | 0,6503 kg·m² |
| Kütle farkı (4 teker) | 0 kg | -16 kg |

**Kademe 4 — Yarı slick (200TW, 235 mm)**

- Ne değişiyor: μ 1,25; Crr 0,0125; atalet +%5; +4 kg. Menzil düşer.
- Kaynak: Literatür: 200 treadwear sınıfı pist lastiklerinde kuru μ ~1,2–1,4; yuvarlanma direnci AB etiketi E sınıfı ve üstü.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Tutuş μ (boyuna) | 0,9000 | 1,25 |
| Tutuş μ (yanal) | 0,8800 | 1,22 |
| Yuvarlanma direnci Crr | 0,008887 | 0,0125 |
| Teker ataleti | 0,7931 kg·m² | 0,8328 kg·m² |
| Kütle farkı (4 teker) | 0 kg | 4 kg |

#### Dişli oranı

**Stok — Stok 8,139:1**

- Ne değişiyor: Motor devir sınırında ~161 km/h.
- Kaynak: Oran: veri dosyası (motor devri/hız oranıyla doğrulandı). Verim %97: literatür varsayımı.

**Kademe 1 — Kısa 9,5:1**

- Ne değişiyor: Tekerlek torku +%17; son hız devir sınırıyla düşer. Güçlendirilmiş dişli (550 Nm).
- Kaynak: Varsayım: piyasadaki alternatif nihai oran setleri; tork kapasitesi varsayım.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Dişli oranı | 8,14 | 9,50 |
| Tork kapasitesi | 400 Nm | 550 Nm |
| Kütle farkı | 0 kg | 1 kg |

**Kademe 2 — Uzun 7,0:1**

- Ne değişiyor: Tekerlek torku −%14; devir sınırı hızı yükselir. Güçlendirilmiş dişli (550 Nm).
- Kaynak: Varsayım: piyasadaki alternatif nihai oran setleri; tork kapasitesi varsayım.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Dişli oranı | 8,14 | 7 |
| Tork kapasitesi | 400 Nm | 550 Nm |
| Kütle farkı | 0 kg | 1 kg |

**Kademe 3 — Çok uzun 6,0:1**

- Ne değişiyor: Yüksek hız için; kalkış zayıflar. Güçlendirilmiş dişli (650 Nm).
- Kaynak: Varsayım: yüksek hız amaçlı özel nihai oran; dişli tork kapasitesi de varsayımdır (ölçüm yok).

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Dişli oranı | 8,14 | 6 |
| Tork kapasitesi | 400 Nm | 650 Nm |
| Kütle farkı | 0 kg | 2 kg |

#### Diferansiyel

**Stok — Açık diferansiyel**

- Ne değişiyor: İki tekere eşit tork: tutuşu az olan teker sınırı belirler.
- Kaynak: Varsayım: düz hatta ~%5 tutuş farkı kaybı; virajda iç teker yükü hesapla bulunur.

**Kademe 1 — Helisel LSD (TBR 2,5)**

- Ne değişiyor: Dış tekere iç tekerin 2,5 katına kadar tork; viraj çıkışı ve kalkış iyileşir; +3 kg.
- Kaynak: Veri sayfası sınıfı: helisel (Torsen/Quaife ATB tipi) diferansiyeller, tork dağıtım oranı ~2–3.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Tip | open | lsd |
| Düz hat çekiş kullanımı | 0,9500 | 0,9800 |
| Tork dağıtım oranı (TBR) | 1 | 2,50 |
| Kütle farkı | 0 kg | 3 kg |

**Kademe 2 — Kilitli (spool)**

- Ne değişiyor: Çekiş tam; ama viraja girişte önden kaydırır (viraj hızı −%3).
- Kaynak: Varsayım: kilitli diferansiyelin önden çekişli araçta yarattığı önden kayma literatürde nitel olarak bilinir; %3 varsayım.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Tip | open | locked |
| Düz hat çekiş kullanımı | 0,9500 | 1 |
| Tork dağıtım oranı (TBR) | 1 | 100 |
| Viraj hızı çarpanı | 1 | 0,9700 |

**Kademe 3 — Aktif tork vektörleme**

- Ne değişiyor: Çekiş tam; savrulma momenti viraj hızını ~%2 artırır; +6 kg.
- Kaynak: Literatür: tork vektörlemenin yanal ivme sınırına katkısı tipik %2–5. Değer varsayım.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| Tip | open | torque_vectoring |
| Düz hat çekiş kullanımı | 0,9500 | 1 |
| Tork dağıtım oranı (TBR) | 1 | 100 |
| Viraj hızı çarpanı | 1 | 1,02 |
| Kütle farkı | 0 kg | 6 kg |

#### Frenler

**Stok — Stok frenler (ön 283 mm)**

- Ne değişiyor: Fade ~400 °C'de başlar.
- Kaynak: Disk ölçüsü: Nissan. Isı kapasitesi, soğuma ve fade eşiği: varsayım (ölçüm yok).

**Kademe 1 — Performans balata + çelik örgü hortum + DOT 5.1**

- Ne değişiyor: Fade 550 °C'de başlar; fren kuvveti +%10.
- Kaynak: Veri sayfası sınıfı: performans yol/pist balatalarının çalışma aralığı ~100–650 °C.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| En büyük fren kuvveti | 20.367 N | 22.404 N |
| Fade başlangıcı | 400 °C | 550 °C |
| Fade en kötü noktası | 650 °C | 750 °C |
| Fade tabanı (kuvvet çarpanı) | 0,5000 | 0,6000 |

**Kademe 2 — Büyük disk kiti (330 mm, 4 pistonlu)**

- Ne değişiyor: Isı kapasitesi ×1,5, soğuma ×1,3, kuvvet +%30; +6 kg.
- Kaynak: Varsayım: disk kütlesi çap ve kalınlıkla ölçeklendi (330×32 mm ≈ 11 kg/disk).

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| En büyük fren kuvveti | 20.367 N | 26.478 N |
| Disk ısı kapasitesi | 7.200 J/K | 10.800 J/K |
| Disk soğuması h0 | 15 W/K | 19,5 W/K |
| Disk soğuması h1 | 2,50 W/K per m/s | 3,25 W/K per m/s |
| Fade başlangıcı | 400 °C | 550 °C |
| Fade en kötü noktası | 650 °C | 750 °C |
| Fade tabanı (kuvvet çarpanı) | 0,5000 | 0,6000 |
| Kütle farkı | 0 kg | 6 kg |

**Kademe 3 — Karbon-seramik**

- Ne değişiyor: Fade 900 °C'ye kadar yok; −10 kg.
- Kaynak: Literatür: karbon-seramik disklerde çalışma sıcaklığı ~900–1000 °C, kütle çelik diskin ~yarısı.

| Değişen değer | Stok | Bu kademe |
|---|---|---|
| En büyük fren kuvveti | 20.367 N | 27.496 N |
| Disk ısı kapasitesi | 7.200 J/K | 7.920 J/K |
| Disk soğuması h0 | 15 W/K | 19,5 W/K |
| Disk soğuması h1 | 2,50 W/K per m/s | 3,25 W/K per m/s |
| Fade başlangıcı | 400 °C | 900 °C |
| Fade en kötü noktası | 650 °C | 1.100 °C |
| Fade tabanı (kuvvet çarpanı) | 0,5000 | 0,8000 |
| Kütle farkı | 0 kg | -10 kg |

## 2. Kullanılan formüller

Her formülün altında simgelerin anlamı ve kodda nerede olduğu yazar. T: motor torku (Nm), ω: motor açısal hızı (rad/s), v: araç hızı (m/s), I: akım (A).

### 2.1 Batarya — `src/physics/battery.ts`

```
V_terminal = OCV(SOC)·N_seri − V_pol − R0·I              (I > 0: deşarj)
dV_pol/dt  = (I·R1 − V_pol) / τ1
dSOC/dt    = −I / (3600·C_Ah)
P_ısı      = I²·R0 + V_pol²/R1

İstenen P gücü için akım:   I = [E − √(E² − 4·R0·P)] / (2·R0),   E = OCV·N_seri − V_pol
En yüksek akım:             I_maks = min( oran_BMS · I_hücre,tepe · f_ısı ,  (E − V_min·N_seri)/R0 )
Isıl çarpan f_ısı:          eşik altında 1; eşikten tavana doğrusal olarak 0,2'ye iner
Paket enerjisi:             E_paket = C_Ah · ortalama(OCV·N_seri) ;  kullanılabilir = E_paket · oran_kullanılabilir
```

Anlamı: batarya, bir gerilim kaynağı (OCV) ile iki dirençten oluşan basit bir devre gibi davranır. Akım arttıkça gerilim düşer ve içeride ısı açığa çıkar. Veri: OCV, R0, R1, τ1, C_Ah ölçümden (1.3); akım ve sıcaklık sınırları varsayım (1.4).

### 2.2 Motor — `src/physics/motor.ts`

```
Tork sınırı:   T ≤ T_tepe
Güç sınırı:    T·ω ≤ P_tepe · (V_dc / V_nominal) · fw(rpm)
               fw = 1                       (rpm ≤ rpm_köşe)
               fw = (rpm_köşe / rpm)^k      (rpm > rpm_köşe, alan zayıflatma)
Devir sınırı:  rpm ≤ rpm_maks

P_bakır = kc · [1 + α_Cu·(T_sargı − T_ref)] · T²
P_demir = ki·ω + kp·|T|·ω
Faz akımı:     I_faz = |T| / kt
Isıl çarpan:   sargı eşiğin altında 1; eşikten tavana doğrusal olarak 0,3'e iner
```

Anlamı: motor düşük devirde sabit tork, yüksek devirde sabit güç verir; gücü batarya gerilimiyle orantılıdır. Kayıp, torkun karesiyle (bakır) ve devirle (demir) artar. Veri: kc, ki, kp ölçümden; zarf ve kt varsayım.

### 2.3 Inverter — `src/physics/inverter.ts`

```
P_inv = a1·I_faz + a2·I_faz²
Tork sınırı:   T ≤ kt · I_maks
Güç sınırı:    T·ω ≤ √(3/2) · V_dc · I_maks · (cosφ·η)
Sıcaklık:      T_sensör = T_su + R_sensör·P_inv
               T_jonksiyon = T_sensör + R_j·P_inv  ≤  T_j,maks
Isıl akım sınırı: a2·I² + a1·I = (T_j,maks − T_su)/(R_sensör + R_j) denkleminin pozitif kökü
```

Anlamı: inverterin kaybı faz akımına bağlıdır. Si IGBT'de a1 büyüktür (her akımda sabit bir gerilim düşümü vardır); SiC ve GaN'da küçüktür, bu yüzden kazanç en çok düşük yükte (menzilde) görülür. Veri: a1, a2 veri sayfası sınıfı hesap (varsayım); R_sensör ölçümden.

### 2.4 Isıl ağ — `src/physics/thermal.ts`

```
Sargı:         C_w·dT_w/dt  = P_bakır − (T_w − T_s)/R_ws
Stator:        C_s·dT_s/dt  = P_demir + (T_w − T_s)/R_ws − (T_s − T_su)·G_sc
Soğutma suyu:  C_c·dT_su/dt = (T_s − T_su)·G_sc + P_inv − (T_su − T_ortam)·(g0 + g1·v)
Batarya:       C_b·dT_b/dt  = P_ısı,batarya − Q_soğutma
               Q_soğutma = G_b·(T_b − T_ortam)                          (ortama)
               Q_soğutma = min( G_b·(T_b − T_hedef), Q_chiller,maks )   (chiller; yalnız T_b > T_hedef)
Fren diski:    C_d·dT_d/dt  = P_sürtünme,ön − (T_d − T_ortam)·(h0 + h1·v)

G_sc = çarpan_ceket / R_sc
Chiller elektrik gücü = Q_soğutma / COP
```

Anlamı: her parça bir "ısı deposu"dur; kayıp onu ısıtır, komşusuna ya da havaya verdiği ısı soğutur. Radyatör araç hızlandıkça daha çok ısı atar. Veri: motor, su ve radyatör değerleri ölçümden; batarya ve fren değerleri varsayım.

### 2.5 Yol yükü ve kütle — `src/physics/roadload.ts`

```
F_yol   = Crr·m·g + c1·v + ½·ρ·Cd·A·v²
m       = m_stok + Σ (parça kütle farkları)
m_etkin = m + 4·J_teker/r² + J_rotor·G²/r²
F_bastırma = −½·ρ·A·C_L·v²        (ön ve arka aks için ayrı C_L)
```

Anlamı: aracı yavaşlatan üç kuvvet: lastiğin yuvarlanma direnci, hıza bağlı küçük bir sürtünme ve hava direnci (hızın karesiyle artar). Dönen parçalar aracı biraz daha "ağır" gösterir. Veri: Crr, c1 ve dönen kütle ölçümden; Cd, A, kütle yayımlanmış değer.

### 2.6 Aktarma — `src/physics/drivetrain.ts`

```
ω = v·G / r
Tahrik:        F_teker = T·G·η / r
Rejenerasyon:  F_teker = T·G / (η·r)        (kayıp yön değiştirir)
Devir sınırı hızı: v = (rpm_maks·2π/60)·r / G
```

### 2.7 Lastik çekişi, viraj ve diferansiyel — `src/physics/tires.ts`

```
Aks yükleri:   W_ön = m·g·oran_ön + F_bastırma,ön ;   W_arka = m·g·(1 − oran_ön) + F_bastırma,arka
Önden çekiş, düz hat (hızlanırken ön aks hafifler):
   N_ön = W_ön − m·a·h/L ,   F ≤ μ·u·N_ön
   F_maks = μu·[W_ön + (m·h/L)·F_yol/m_etkin] / [1 + μu·m·h/(L·m_etkin)]
Viraj:
   a_y,maks = μ_y·(g + F_bastırma/m)
   v_viraj  = √( μ_y·m·g / (m/R − μ_y·k_bastırma) ) · çarpan_dif
   Sürtünme çemberi: boyuna pay = √(1 − (a_y/a_y,maks)²)
   İç teker yükü: N_iç = N_aks/2 − m·a_y·(h/t)·0,55
   Açık dif: F ≤ 2·μ·N_iç ;   LSD: F ≤ min( μ·N_iç·(1+TBR), μ·(N_iç + N_dış) )
```

Simgeler: h ağırlık merkezi yüksekliği, L dingil mesafesi, t iz genişliği, u diferansiyelin düz hat kullanım oranı, R viraj yarıçapı, TBR tork dağıtım oranı. Veri: μ, h, ağırlık dağılımı varsayım; L ve t yayımlanmış değer.

### 2.8 Frenler — `src/physics/brakes.ts`

```
Yavaşlama = [ min( F_lastik, F_sistem·f_fade ) + F_yol ] / m
F_lastik  = m·μ·(g + F_bastırma/m)·√(1 − (a_y/a_y,maks)²)
f_fade    = 1 (T_disk ≤ T_başlangıç);  doğrusal olarak f_min'e iner (T_disk ≥ T_son)
Disk ısısı: P_sürtünme,ön = F_sürtünme · v · 0,7
```

Anlamı: tek bir frenlemede mesafeyi genellikle lastik tutuşu belirler; fren kiti tekrarlı frenlemede diskin ısınıp zayıflamasını (fade) geciktirir.

### 2.9 Güç aktarma zinciri ve darboğaz — `src/physics/powertrain.ts`

```
Elektriksel güç bütçesi:
   P_batarya = T·ω + P_bakır + P_demir + P_inv + P_yardımcı

Bataryadan çekilebilen güçle üretilebilecek tork (ikinci derece denklem):
   (kc' + a2/kt²)·T² + (ω·(1 + kp) + a1/kt)·T + (ki·ω − P_kullanılabilir) = 0

Tam gazda motor torku = şu sınırların EN KÜÇÜĞÜ:
   motor tork sınırı            T_tepe
   motor güç sınırı             P_tepe·(V_dc/V_nom)·fw / ω
   inverter                     min( kt·I_maks , √(3/2)·V_dc·I_maks·0,85 / ω )
   batarya akımı / gerilimi     yukarıdaki denklemin kökü (I = I_maks için)
   yazılım tork tavanı          T_yazılım
   yazılım güç tavanı           P_yazılım / ω
   ısıl sınırlar                motor zarfı × f_ısı,motor ; inverter ısıl akımı ; batarya × f_ısı,batarya
   hız sınırlayıcı              sınırın ±0,5 km/h çevresinde tork sıfıra iner
Sonra lastik çekişi uygulanır:  F_teker ≤ F_çekiş

Darboğaz = en küçük değeri veren sınır.
V_dc yük altında düştüğü için hesap 4 kez yinelenir (sabit nokta yinelemesi).
```

Anlamı: zincirin her halkası "ben en çok şu kadar tork verdiririm" der; en küçük sayıyı söyleyen halka darboğazdır. Uygulamadaki darboğaz paneli bu sayıların tekerlek gücüne çevrilmiş hâlidir.

### 2.10 Hızlanma ve maksimum hız — `src/physics/acceleration.ts`

```
m_etkin·dv/dt = F_tahrik(v, durum) − F_yol(v)        (10 ms adım, yarı-örtük Euler)
0-100 süresi: hızın 100 km/h'i ilk geçtiği an (doğrusal ara değer)
Maksimum hız: F_tahrik(v) = F_yol(v) olan hız (ya da hız sınırlayıcı / devir sınırı)
Tekerlek gücü = F_teker·v ;  tekerlek torku = F_teker·r
```

### 2.11 Sürüş döngüsü — `src/physics/cycle.ts`

```
İvme (merkezi fark):  a_i = (v_{i+1} − v_{i−1}) / (t_{i+1} − t_{i−1})
Tahmin Modu:    F = m_etkin·a + F_yol(v)
                F ≥ 0 → T = F·r/(G·η)   (sınırlar içinde)
                F < 0 → T = −min( pay·|F|·r·η/G , rejenerasyon sınırları ) · min(1, v / v_s)
                v_s = düşük hız sönüm hızı (stokta 0,25 m/s, veriden; bkz. 2.18 adım 6)
Doğrulama Modu: T = ölçülen motor torku
Sonra 2.9'daki güç bütçesinden akım ve gerilim; 2.1 ve 2.4 ile SOC ve sıcaklıklar ilerletilir.
Döngü enerjisi = ∫ V·I dt (yamuk kuralı);  tüketim = enerji / mesafe
```

### 2.12 Menzil — `src/physics/range.ts`

```
C_karma = 0,55·C_UDDS + 0,45·C_HWY                    [Wh/km]
Menzil_döngü = E_kullanılabilir / C_karma
Menzil_EPA-benzeri = 0,7 · Menzil_döngü
Menzil_120 = E_kullanılabilir / C(sabit 120 km/h)
C(sabit hız) = P_batarya(v) / v
```

### 2.13 Tekrarlı hızlanma — `src/physics/endurance.ts`

```
20 tekrar; her tekrar:
  1) tam gaz 0 → 100 km/h (2.9 ve 2.10)
  2) 5 m/s² sabit yavaşlama: F_fren = m_etkin·5 − F_yol ; motor payı rejenerasyon, kalanı sürtünme
  3) 5 s bekleme
Batarya, sargı, stator, su ve disk sıcaklıkları ile SOC tekrarlar arasında taşınır.
```

### 2.14 Pist turu — `src/physics/lap.ts`

```
1) Her noktada viraj hız sınırı: v_viraj (2.7)
2) Geriye doğru geçiş (frenleme):  v_k = min( v_viraj,k , √(v²_{k+1} + 2·a_fren·Δs) )
3) İleri doğru geçiş (hızlanma):   v_{k+1} = min( √(v²_k + 2·a_tahrik·Δs) , v_fren,k+1 )
   a_tahrik = (F_tahrik − F_yol)/m_etkin ;  virajda F_tahrik ≤ viraj çekiş sınırı (2.7)
4) Δt = Δs / ortalama hız ;  ısıl durum ve SOC her adımda ilerletilir
Δs = 4 m; 12 tur raporlanır, öncesindeki çıkış turu raporlanmaz.
```

Sürücü modeli idealdir (her an sınırda). Bu yüzden tur zamanının kendisi değil, paketler arasındaki fark ve ısınma eğilimi anlamlıdır.

### 2.15 Batarya zorlanması — `src/physics/simulate.ts`

```
Tepe oranı   = I_tepe / I_hücre,tepe
Pist oranı   = I_RMS,pist / I_sürekli
Gerilim çöküşü = (V_başlangıç − V_min) / V_başlangıç
Düzey: tepe oranı > 1 → sınır dışı;  > 0,9 → yüksek;  > 0,6 → orta;  aksi hâlde düşük
```

### 2.16 Uyarı kuralları — `src/analysis/warnings.ts`

| Uyarı | Koşul |
|---|---|
| Batarya akım sınırı aşılıyor (kritik) | tepe akım > hücre tepe akımı |
| Batarya motorun istediği akımı veremiyor | darboğaz batarya akımı ya da batarya gerilimi |
| Inverter faz akımı motoru sınırlıyor | darboğaz inverter |
| Gerilim belirgin çöküyor | gerilim çöküşü > %12 |
| Arka arkaya hızlanmada güç düşürüyor | tekrarlı testte ısıl sınır devreye girdi (ilk 3 tekrarda ise kritik; 0-100 süresini henüz 0,02 s uzatmıyorsa yalnız bilgi) |
| Soğutma yetmiyor: pistte güç düşüyor | pist testinde ısıl sınır devreye girdi (ilk 2 turda ise kritik) |
| Soğutma suyu aşırı ısınıyor (kritik) | pistte su > 95 °C |
| Batarya ısıl sınıra yaklaşıyor | pistte batarya > (güç düşürme eşiği − 3 °C) |
| Sürekli akım sınırının üstünde | pist oranı > 1 |
| Frenler fade oluyor | pistte disk sıcaklığı fade eşiğini aştı ve fren sistemi sınırlayıcı oldu |
| Menzil düşüyor | stoka göre > %10 (uyarı), > %25 (kritik) |
| Güç yere aktarılamıyor | 90 km/h üstüne kadar lastik çekişi sınırlıyor |
| Dişli kutusu tork kapasitesi aşılıyor | motor torku > dişli tork kapasitesi |
| Isıl koruma eşikleri gevşetildi | yazılım ısıl eşik gecikmesi > 0 |
| Kısa dişli son hızı düşürüyor | maksimum hızı devir sınırı belirliyor ve stoktan düşük |
| Son hız lastik hız sınıfını aşabilir | maksimum hız > 240 km/h |
| GaN inverter deneysel | GaN kademesi seçili |
| Batarya doluyken frenleme kazancı iyimser olabilir (bilgi; Simülasyon ve Kendi Sürüşüm) | başlangıç şarjı > %95,3 (stok Leaf verisinde frenleme şarj akımının sınırlandığı en düşük SOC; model bu sınırı içermez) |

### 2.17 Hata ölçüleri — `src/physics/metrics.ts`

```
MAE   = ortalama( |sim − ölçüm| )
RMSE  = √ ortalama( (sim − ölçüm)² )
MAPE  = ortalama( |sim − ölçüm| / |ölçüm| ) · 100          klasik yüzde hata; ölçüm ≈ 0 iken şişer
MAPE_e = aynı ortalama, yalnız |ölçüm| > e·(maks − min)     eşikli yüzde hata, e = %5
wMAPE = Σ|sim − ölçüm| / Σ|ölçüm| · 100                    ölçüm ≈ 0 örnekleri şişirmez
nRMSE = RMSE / ( maks(ölçüm) − min(ölçüm) ) · 100           ölçüm aralığına göre; sıfıra duyarsız
```

Eşik neden aralığın %5'i: örnekler |ölçüm|/aralık oranına göre gruplanınca örnek başına yüzde hata bu eşiğin altında 1/|ölçüm| gibi patlar, üstünde ise aşağı yukarı sabit kalır. Sayılarla gerekçe ve hangi örneklerin klasik MAPE'yi şişirdiği: [HATA-ANALIZI.md](HATA-ANALIZI.md) (`npm run analiz`).

### 2.18 Kalibrasyon formülleri — `src/validation/calibrate.ts`

```
1) Yardımcı yük:   P_yardımcı = ortalama( V·I )            (v < 0,1 km/h ve |T| < 1 Nm örnekleri)
2) Kapasite:       SOC = a_döngü − (100/C)·Ah              (doğrusal regresyon; C eğimden)
3) Batarya:        V = a + b·SOC − R0·I − R1·I_f(τ)        (I_f: akımın τ zaman sabitli süzülmüşü;
                                                            τ ∈ {0,5,10,15,20,30,40,60,80} s taranır)
4) Motor kaybı:    V·I − T·ω − P_yardımcı − P_inv(T) = kc·T²·[1+α(T_m−T_ref)] + ki·ω + kp·|T|·ω
                   (negatif olmayan en küçük kareler)
5) Yol yükü:       T·G·η/r − ½ρCdA·v² = m_etkin·a + F0 + c1·v          (yalnız T > 1 Nm, v > 1 m/s)
                   dönen kütle = m_etkin − m_test ;  Crr = F0/(m·g)
6) Rejenerasyon:   pay = Σ(x·y)/Σ(x²),  x = |F_talep|·r·η/G,  y = −T      (frenleme örnekleri, v > 3 m/s)
                   şarj sınırına dayanmış örnekler dışarıda: |I_i − I_{i±1}| ≤ 1 A, I ≤ −5 A ve
                   |T_{i+1} − T_{i−1}| > 0,1·|T_i|  (akım sabitken tork değişiyor → BMS sınırı)
                   güç ve tork tavanı = veride görülen en büyük değer
                   sönüm hızı v_s: {0,25; 0,50; 0,75; 1,00; 1,25; 1,50; 2,00; 2,50; 3,00} m/s ızgarasında, 0,05 m/s < v < 15 km/h
                   frenleme örneklerinde ölçülen ile −min(pay·|F|·r·η/G, tavanlar)·min(1, v/v_s) arasındaki RMSE en küçük olan
7) Isıl ağ:        ölçülen torkla sürülen 2.4 modelinin motor ve inverter sıcaklığı RMSE'sini
                   en aza indiren 8 parametre (sabit başlangıçlı desen araması)
```

Araç özellikleri (kütle, dişli, teker, Cd·A, hücre sayısı) kalibre edilmez. Kalibrasyon rastgelelik içermez; aynı veriyle her çalıştırmada aynı sonucu verir.

### 2.19 Kendi sürüşüm (kullanıcı sürüş profili) — `src/physics/drive.ts`

```
Profil: sıralı bölümler (hedef hız, o hızda süre, geçiş biçimi). Hız 0 = dur.
Her bölüm: önce hedef hıza GEÇİŞ, sonra o hızda bölüm süresi kadar SABİT HIZ.

Adım: Δt = 0,1 s
  Geçişte istenen ivme:   a = min( a_biçim , (v_hedef − v)/Δt )        (hızlanırken)
                          a = max( −d_biçim, (v_hedef − v)/Δt )        (yavaşlarken)
  Sabit hızda:            a = (v_hedef − v)/Δt, aynı sınırlarla kırpılır
  İstenen kuvvet:         F = m_etkin·a + F_yol(v)       (tam gazda F = güç zincirinin verebildiği en büyük kuvvet)
  F ≥ 0: güç zinciri (2.9; ısıl sınırlar ve çekiş dahil) ne verebiliyorsa o
  F < 0: önce rejenerasyon, kalanı sürtünme freni; toplam fren ≤ lastik/fren sınırı (2.8)
  v ← v + (F_gerçek − F_yol)/m_etkin·Δt ;  batarya, SOC ve sıcaklıklar ilerletilir (2.1, 2.4)

Hedefe ulaşıldı:          |v_hedef − v| ≤ 0,3 m/s (≈ 1 km/h)
Hedefe ulaşılamıyor:      geçişte 5 s boyunca hız artmazsa (güç, ısı, hız sınırı) — araç en yüksek hızında kalır
Hız tutulamadı:           sabit hız kısmında v < v_hedef − 2 km/h olan süre
Batarya bitti:            SOC ≤ 1 − kullanılabilir oran → tahrik kesilir, araç yavaşlar
Kalan enerji:             ∫ OCV(s)·C ds  (s: SOC tabanından sürüş sonundaki SOC değerine)
Kalan menzil:             kalan enerji / sürüşün ortalama tüketimi
Bu hızda tam şarj menzili: kullanılabilir enerji / sabit hız kısmının tüketimi
```

| Geçiş biçimi | Hızlanma sınırı | Yavaşlama sınırı | Dayanak |
|---|---|---|---|
| Yumuşak | 1,0 m/s² (≈ 0,10 g) | 1,0 m/s² (≈ 0,10 g) | VARSAYIM: sürüş tarzı değeri |
| Normal | 1,5 m/s² (≈ 0,15 g) | 1,5 m/s² (≈ 0,15 g) | VARSAYIM: sürüş tarzı değeri |
| Tam gaz | aracın verebildiği en yüksek ivme | 6,0 m/s² (≈ 0,61 g) | VARSAYIM: sürüş tarzı değeri |

Sınırlar: en çok 20 bölüm, hız 0–300 km/h, bölüm başına en çok 240 dk, toplam en çok 6 saat. Yokuş, rüzgâr, klima/ısıtma ve trafik modellenmez.

## 3. Hangi veri hangi formülü besliyor

| Hesap | Ölçümden (VERİ) | Yayımlanmış (ÖZELLİK) | Varsayım |
|---|---|---|---|
| Menzil ve tüketim | Yardımcı yük, motor kaybı, yol yükü, rejenerasyon, batarya direnci | Kütle, Cd·A, dişli, teker, kullanılabilir enerji oranı | Inverter kaybı, dişli verimi, EPA çarpanı |
| Batarya akımı ve gerilimi | OCV (dar pencere), R0, R1, τ1, kapasite | Hücre sayısı | Pencere dışı OCV eğrisi, akım sınırları |
| 0-100 ve tekere giden güç | Motor kaybı, dönen kütle, yol yükü | Fabrika güç/tork sınırı, kütle, dişli | Lastik tutuşu, ağırlık dağılımı, motor ve inverter donanım sınırları, BMS oranı |
| Maksimum hız | Yol yükü | Hız sınırlayıcı, Cd·A, dişli | Motor en yüksek devri, alan zayıflatma |
| Motor ve inverter sıcaklığı | Isıl ağın 8 parametresi, motor kaybı | — | Inverter kaybı, jonksiyon direnci, ısıl eşikler |
| Batarya sıcaklığı | Batarya direnci (ısı kaynağı) | — | Isı kapasitesi, ısı atımı, ısıl eşikler |
| Fren mesafesi ve fade | — | Kütle | Lastik tutuşu, disk ısı kapasitesi, fade eşikleri |
| Pist turu | Yukarıdakilerin hepsi | Dingil mesafesi, iz genişliği | Sentetik pist, ideal sürücü, yanal tutuş |
| Kendi sürüşüm | Yukarıdakilerin hepsi | Kütle, Cd·A, dişli | Geçiş biçimlerinin ivmeleri, yokuş/rüzgâr/klima yok |
| Modifiye kademeleri | — | — | Bütün kademe değerleri (veri sayfası sınıfı, literatür, varsayım) |

## 4. Neyin doğrulandığı, neyin doğrulanmadığı

- **Doğrulanan:** stok aracın üç döngüdeki akımı, gerilimi, SOC'si, motor ve inverter sıcaklığı ve döngü enerjisi (README'deki 3 döngü × 2 mod tablosu).
- **Bağımsız denetim:** `npm run verify` ham dosyayı ayrıca okur, ölçülen enerjiyi ve hata ölçülerini ayrı kodla yeniden hesaplar, enerji korunumunu ve yük sayımını denetler, kalibrasyonu baştan çalıştırır ve 80 paket ile uç koşulları tarar.
- **Doğrulanmayan:** bölüm 1.1'deki aralığın dışındaki her şey (tam güç, tekrarlı tam gaz, pist), batarya sıcaklığı, frenler, lastik tutuşu ve bütün modifiye kademeleri.

Ayrıntılı sonuç tabloları ve bilinen sınırlamalar için `README.md` dosyasına bakın.

