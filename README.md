# EV Performans Modifiye Simülatörü

**Elektrikli bir araca yapılacak performans modifiyesinin sonucunu, araca dokunmadan önce hesaplayan simülatör.**

### ▶ [Canlı demo: tarayıcıda hemen açın](https://erenbatmaz45-lab.github.io/ev-performans-simulator/) · [Gerçek ölçümle karşılaştırma ekranı](https://erenbatmaz45-lab.github.io/ev-performans-simulator/#araba-testleri)

Kurulum gerekmez; masaüstü tarayıcıda en iyi görünür.

![Simülasyon ekranı: modifiye seçimi, sonuçlar, güç zinciri ve 3D araç](docs/img/ekran-simulasyon.png)

## Kısaca

- **Ne yapar:** Batarya, motor, inverter, yazılım, soğutma, aerodinamik, ağırlık, lastik, dişli, diferansiyel ve fren için kademe seçersiniz. Uygulama 0-100 süresini, maksimum hızı, tekere giden gücü, menzili, batarya akımını ve arka arkaya kullanımda ısınmayı hesaplar.
- **Darboğazı söyler:** Elektrikli araçta performansı zincirin en zayıf halkası belirler. Uygulama tekere giden gücü o an hangi parçanın sınırladığını, o sınır kalkarsa sıradakinin hangisi olacağını gösterir ve bir modifiyenin başka bir parçayı sınırının ötesine zorladığında uyarır.
- **Gerçek araç verisiyle doğrulanmış:** Taban araç 2019 Nissan Leaf e+ (62 kWh). Model, ABD Argonne National Laboratory'nin dinamometre ölçümleriyle (şehir, otoyol ve sert sürüş döngüleri, saniyelik veri) karşılaştırılır. Modelin kalibrasyonda hiç görmediği döngüde bile döngü enerjisi hatası −%3,9 ile +%4,9 arasındadır (aşağıdaki çapraz doğrulama tablosu).
- **Kendini denetler:** Her tablo ve sayı koddan üretilir. 142 otomatik test ve gerçek veriyle 44 bağımsız denetim (`npm run verify`) vardır. Hangi değerin ölçümden, hangisinin varsayımdan geldiği tek tek etiketlidir.
- **Kimin için:** Modifiye kararı vermeden önce "bu parça gerçekten fark yaratır mı, yoksa başka bir parça mı sınırlıyor?" sorusunu yanıtlamak isteyen mühendisler ve yarış takımları.

![Araba Testleri ekranı: simülasyon ve gerçek ölçüm üst üste](docs/img/ekran-araba-testleri.png)

> **Dürüst sınır:** Dinamometre verisi yalnız **stok** aracı doğrular. Modifiye sonuçları ölçümle doğrulanmamıştır; doğrulanmış stok modelin veri sayfası ve literatür değerleriyle değiştirilmiş hâlidir. Ayrıntı: [Modifiye sonuçları ne kadar güvenilir?](#modifiye-sonuçları-ne-kadar-güvenilir)

<details>
<summary><b>English summary</b></summary>

A browser-based simulator that predicts the effect of performance modifications on an electric vehicle before any hardware is changed. Pick upgrades across 11 categories (battery, motor, inverter, software, cooling, aero, weight, tyres, gearing, differential, brakes). The app computes 0-100 km/h, top speed, wheel power, range, battery current and thermal derating under repeated use, shows which component is limiting wheel power at each speed, and warns when one upgrade pushes another part past its limit. The baseline vehicle is a 2019 Nissan Leaf e+. The stock model is calibrated and validated against Argonne National Laboratory chassis-dynamometer data. On a drive cycle left out of calibration, cycle energy error stays between −3.9% and +4.9%. Every table is generated from code; 142 automated tests and 44 independent checks guard the results. **[Live demo](https://erenbatmaz45-lab.github.io/ev-performans-simulator/)** (the interface is in Turkish).

</details>

## Nasıl çalıştırılır

Node.js 20 veya üstü gerekir.

```bash
npm install
```

```bash
npm run dev
```

Tarayıcıda `http://localhost:5173` adresini açın.

| Komut | Ne yapar |
|---|---|
| `npm run dev` | Geliştirme sunucusunu başlatır |
| `npm test` | Bütün testleri çalıştırır (tarayıcı gerekmez) |
| `npx tsc --noEmit` | Tip denetimi (TypeScript strict) |
| `npm run calibrate` | Leaf modelini veriden yeniden kalibre eder, `src/validation/leaf-calibration.json` dosyasını yazar |
| `npm run report` | Bu README'deki tabloları üretir (önce/sonra karşılaştırması dahil) |
| `npm run analiz` | [docs/HATA-ANALIZI.md](docs/HATA-ANALIZI.md) belgesini koddan üretir: büyük yüzde hataların kaynağı, bulunan model hataları ve düzeltmelerin etkisi |
| `npm run verify` | Gerçek veriyle bağımsız denetim: veri bütünlüğü, ayrı kodla yeniden hesap, enerji korunumu, yeniden üretilebilirlik, 80 paket + uç koşul taraması, kendi sürüşüm denetimleri, hata analizi belgesinin güncelliği (44 denetim) |
| `npm run belge` | [docs/FORMULLER-VE-VERILER.md](docs/FORMULLER-VE-VERILER.md) belgesini koddan üretir: bütün veriler, formüller ve kaynakları |
| `npm run build` | Tip denetimi + üretim derlemesi (`dist/`) |

## Uygulama ne gösterir

- **Simülasyon:** solda 11 kategoride modifiye seçimi (batarya, motor, inverter, yazılım, soğutma, aerodinamik, ağırlık azaltma, lastik ve teker, dişli oranı, diferansiyel, frenler); sağda yukarıdan aşağıya:
  - **Özet şeridi:** 0-100, maksimum hız, tekere giden güç, menzil, tepe batarya akımı, 20. hızlanma; her birinde stoka göre fark ve güven düzeyi.
  - **Güç zinciri:** batarya → inverter → yazılım → motor → tekerlek; her kutu o parçanın izin verdiği tekerlek gücünü gösterir, darboğaz kırmızı, sıradaki sarı. Altında hıza göre sınırlayan parça şeridi.
  - **Uyarılar:** önem sırasıyla, açılır ayrıntı ve "3D'de göster" bağlantısı.
  - **3D araç:** genel bir hatchback gövdesi (röntgen / katı / gövdesiz), parçaların üstünde canlı değer etiketleri, seçilen parçanın öne çıkması (büyür, kamera döner, diğerleri solar), patlatılmış görünüm, batarya → inverter → motor → tekerlek enerji akışı ve radyatöre ısı akışı, o an gücü sınırlayan parçada kırmızı nabız, oynat/duraklat/ileri-geri sarma çubuğu. Tıklanan parçanın değerleri ve canlı verisi yan panelde. Fare tekerleği sayfayı kaydırır; yakınlaştırma Ctrl + tekerlek.
  - **Grafikler:** hız-zaman, güç/tork eğrisi (arka plan rengi o hızda sınırlayan parça), sıcaklık-zaman (güç düşürme eşik çizgileriyle), tekrar/tur süreleri. Her grafiğin üstünde tek cümlelik "ne söylüyor" satırı.
  - **Bütün sonuçlar** tablosu ve güven notu.
- **Her seçimin etkisi:** Seçili her kademe için "bu seçim olmasaydı fark ne olurdu" listelenir. Bir kademe hiçbir sonucu değiştirmiyorsa fiziksel nedeni yazılır (ör. "tekere giden gücü şu an yazılım güç sınırı belirliyor").
- **Kendi Sürüşüm:** kendi sürüş profilinizi bölüm bölüm girersiniz: hedef hız, o hızda geçecek süre ve o hıza geçiş biçimi (yumuşak / normal / tam gaz). Stok araç ve seçili paket aynı sürüşte saniye saniye simüle edilir: mesafe, tüketim, şarj, kalan menzil, batarya akımı ve gerilimi, sıcaklıklar, güç düşürme, hızın tutulup tutulamadığı, bölüm bölüm sonuçlar ve 10 grafik. Sürüş 3D araçta da oynatılabilir.
- **Kalıcı performans:** arka arkaya 20 kez 0-100 km/h ve 12 turluk pist simülasyonu; ısınma yüzünden performansın nasıl düştüğü.
- **Paket Karşılaştırma:** iki paket (A ve B) stokla birlikte yan yana: tablo, grafikler, uyarılar.
- **Araba Testleri:** Leaf ölçümü ile simülasyonun üst üste grafikleri ve hata tabloları (3 döngü × 2 mod).

## Mimari

```
nissan-leaf-eplus-2019-cycles.json   Argonne dinamometre verisi (UDDS, HWY, US06)
src/
  physics/      Fizik ve hesap. DOM ve Three.js'e bağımlılığı yoktur.
    types.ts        VehicleConfig, SimState ve ortak tipler
    battery.ts      OCV + R0 + RC batarya modeli, akım sınırları
    motor.ts        tork-devir zarfı, kayıplar, ısıl güç düşürme
    inverter.ts     kayıp, akım/güç sınırı, jonksiyon sıcaklığı
    thermal.ts      toplu parametreli ısıl ağ
    roadload.ts     kütle, yol yükü, bastırma kuvveti
    drivetrain.ts   dişli ve tork ↔ kuvvet dönüşümü
    tires.ts        çekiş sınırı, viraj hızı, diferansiyel etkisi
    brakes.ts       frenleme, disk ısısı, fade
    powertrain.ts   darboğaz zinciri: her sınırın izin verdiği tork ve hangisinin etkin olduğu
    acceleration.ts tam gaz hızlanma, maksimum hız, güç/tork eğrisi
    cycle.ts        sürüş döngüsü takibi (tahmin ve doğrulama modu)
    range.ts        menzil
    endurance.ts    tekrarlı hızlanma testi
    lap.ts          pist turu simülasyonu
    drive.ts        kullanıcının sürüş profili (bölüm bölüm hız, süre, geçiş) — ileri yönlü simülasyon
    metrics.ts      hata ölçüleri (MAE, RMSE, klasik ve eşikli MAPE, wMAPE, nRMSE)
    simulate.ts     TEK giriş noktası: VehicleConfig → FullResult
  vehicle/
    leaf.ts         stok Leaf e+ (her değer ÖZELLİK / VERİ / VARSAYIM olarak etiketli)
    catalog.ts      modifiye kataloğu ve kademelerin kaynakları
    garage.ts       kalibre edilmiş stok araç + önbellekli paket simülasyonu
  analysis/
    warnings.ts     uyarılar
    driveWarnings.ts  kendi sürüşüm uyarıları
    effects.ts      her seçimin etkisi; etkisizse fiziksel neden
    confidence.ts   sonuç gruplarının güven düzeyi
  validation/
    data.ts             veri yükleme (akım işareti burada bir kez çevrilir)
    calibrate.ts        7 adımlı deterministik kalibrasyon
    leafValidation.ts   3 döngü × 2 mod karşılaştırma
    errorAnalysis.ts    hata kaynağı analizi (büyüklük, evre, zaman kayması, rejenerasyon, düzeltmelerin etkisi)
    errorAnalysisReport.ts  docs/HATA-ANALIZI.md metni
    parameters.ts       her model değerinin kaynağı
    leaf-calibration.json   `npm run calibrate` çıktısı
  ui/           Arayüz (TypeScript + DOM, çerçeve yok), Three.js sahnesi, Chart.js grafikleri
scripts/        calibrate.ts, report.ts, analiz.ts, verify.ts, belge.ts
tests/          her fizik modülünün testi + katalog, uyarı, etki ve Leaf doğrulama testleri
```

**Tek kaynak kuralı.** Bir paket seçildiğinde `applySelection` tek bir `VehicleConfig` üretir; `simulateVehicle` bundan tek bir `FullResult` üretir. Sonuç kartları, darboğaz paneli, grafikler, 3D parça panelleri, uyarılar ve karşılaştırma tablosu yalnız bu nesneyi okur. Hiçbir modül kendi varsayılanını ya da kopyasını tutmaz; arayüz sonucu saklamaz, her seferinde `garage.simulateSelection` üzerinden (önbellekten) alır.

**Deterministiklik.** Rastgele sayı kullanılmaz; bütün integrasyonlar sabit adımlıdır, kalibrasyon doğrusal en küçük kareler ve sabit başlangıçlı desen aramasıdır. Aynı girdi her çalıştırmada aynı sonucu verir (testlerle denetlenir).

## Modeller ve denklemleri

Bu bölüm özettir. Her verinin sayısı, kaynağı ve hangi formülde kullanıldığı için: [docs/FORMULLER-VE-VERILER.md](docs/FORMULLER-VE-VERILER.md).

**Batarya** (Thevenin: OCV + R0 + bir RC kolu)

```
V_terminal = OCV(SOC) − V_pol − R0·I              (I > 0: deşarj)
dV_pol/dt  = (I·R1 − V_pol) / τ1
dSOC/dt    = −I / (3600·C_Ah)
P_ısı      = I²·R0 + V_pol²/R1
I_maks     = min(BMS oranı × hücre tepe akımı × ısıl çarpan, (E − V_min)/R0)
```

**Motor**

```
T ≤ T_tepe
T·ω ≤ P_tepe·(V_dc/V_nominal)·fw(rpm),  fw = 1 (rpm ≤ rpm_köşe), (rpm_köşe/rpm)^k (üstünde)
P_bakır = kc·[1 + α_Cu·(T_sargı − T_ref)]·T²
P_demir = ki·ω + kp·|T|·ω
```

**Inverter**

```
P_inv = a1·I_faz + a2·I_faz²,   I_faz = |T|/kt
T ≤ kt·I_maks;   P_mek ≤ √(3/2)·V_dc·I_maks·(cosφ·η)
T_jonksiyon = T_su + (R_sensör + R_j)·P_inv ≤ T_j,maks   → ısıl akım sınırı
```

Si IGBT'de a1 büyüktür (diz gerilimi + anahtarlama kaybı), SiC ve GaN'da küçüktür; bu yüzden kazanç en çok kısmi yükte, yani menzilde görülür.

**Isıl ağ** (sargı → stator → soğutma suyu → radyatör; ayrıca batarya ve fren diski)

```
C_w·dT_w/dt  = P_bakır − (T_w − T_s)/R_ws
C_s·dT_s/dt  = P_demir + (T_w − T_s)/R_ws − (T_s − T_su)·G_sc
C_c·dT_su/dt = (T_s − T_su)·G_sc + P_inv − (T_su − T_ortam)·(g0 + g1·v)
C_b·dT_b/dt  = P_batarya − Q_soğutma
C_d·dT_d/dt  = P_sürtünme − (T_d − T_ortam)·(h0 + h1·v)
```

Sıcaklık eşiği aşılınca güç doğrusal olarak düşürülür (motor sargısı 150–180 °C, batarya 48–60 °C, inverter jonksiyonu sınırda tutulur).

**Yol yükü ve kütle**

```
F_yol   = Crr·m·g + c1·v + ½·ρ·Cd·A·v²
m_etkin = m + 4·J_teker/r² + J_rotor·G²/r²
```

**Çekiş** (önden çekiş, hızlanırken ön aks hafifler)

```
N_ön = W_ön − m·a·h/L,   F ≤ μ·u·N_ön
F_maks = μu·[W_ön + (m·h/L)·F_yol/m_etkin] / [1 + μu·m·h/(L·m_etkin)]
Viraj: v = √(μ_y·(g + F_bastırma/m)·R);  iç teker N_iç = N_aks/2 − m·a_y·h/t·k
       açık dif: F ≤ 2·μ·N_iç;  LSD: F ≤ min(μ·N_iç·(1+TBR), μ·(N_iç + N_dış))
```

**Darboğaz zinciri.** Tam gazda motor torku aşağıdaki sınırların en küçüğüdür; hangisi en küçükse tekere giden gücü o sınırlıyordur:

```
motor tork zarfı · motor güç zarfı · motor devir sınırı
inverter faz akımı
batarya akımı / en düşük gerilimi   (elektriksel güç bütçesinden tork)
yazılım tork tavanı · yazılım güç tavanı · hız sınırlayıcı
ısıl sınırlar (motor sargısı, inverter jonksiyonu, batarya)
lastik çekişi (en son uygulanır)

P_batarya = T·ω + P_bakır + P_demir + P_inv + P_yardımcı
```

**Hızlanma.** `m_etkin·dv/dt = F_tahrik − F_yol`, 10 ms sabit adım. **Maksimum hız:** tahrik kuvvetinin yol yüküne eşitlendiği hız (ya da hız sınırlayıcı / devir sınırı).

**Menzil.** `Karma tüketim = 0,55·C_UDDS + 0,45·C_HWY`; `menzil = kullanılabilir enerji / tüketim`. Arayüzdeki "EPA etiketi benzeri" menzil bunun 0,7 katıdır (EPA'nın varsayılan düzeltme çarpanı). Ayrıca sabit 120 km/h menzili verilir.

**Kendi sürüşüm.** Her bölümde araç önce hedef hıza geçer (yumuşak ≈ 0,10 g, normal ≈ 0,15 g, tam gaz = aracın verebildiği en yüksek ivme ve ≈ 0,6 g sert fren), sonra o hızda bölüm süresi kadar gider. Her 0,1 s'de istenen kuvvet `F = m_etkin·a + F_yol` güç zincirinden (ısıl sınırlar ve çekiş dahil) ya da rejenerasyon + sürtünme freninden karşılanır; araç hızı tutamazsa gerçek hız düşer ve raporlanır. Ayrıntı: [docs/FORMULLER-VE-VERILER.md](docs/FORMULLER-VE-VERILER.md) bölüm 2.19.

**Kalıcı performans.** Tekrarlı hızlanma: tam gaz 0→100 km/h, 0,5 g frenleme (rejeneratif + sürtünme), 5 s bekleme; 20 tekrar. Pist: 2,26 km sentetik pistte yarı-statik nokta-kütle tur simülasyonu (viraj hız sınırı, geriye doğru frenleme geçişi, ileriye doğru hızlanma), 12 tur. Isıl durum ve SOC tekrarlar/turlar arasında taşınır.

**Hata ölçüleri.** MAE, RMSE, klasik MAPE; eşikli MAPE (yalnız `|ölçüm| > %5·(maks − min ölçüm)` örnekleri); ölçüm sıfıra yakınken şişmeyen iki ölçü: `wMAPE = Σ|hata|/Σ|ölçüm|` ve `nRMSE = RMSE/(maks − min ölçüm)`.

## Modifiye kademeleri ve kaynakları

Kaynak sınıfları: **veri sayfası sınıfı** (bir ürün ailesinin yayımlanmış tipik değerleri; tek bir ürünün ölçümü değildir), **literatür** (ders kitabı, yönetmelik, rapor aralıkları), **varsayım** (ölçüm yok; mühendislik ölçeklemesi). Aynı metinler `src/vehicle/catalog.ts` içinde her kademenin `source` alanında durur.

| Kategori | Kademe | Ne değişiyor | Değerlerin kaynağı |
|---|---|---|---|
| Batarya | Stok 62 kWh (AESC NMC, pasif soğutma) | 96s3p, ~174 Ah. Hücre tepe akımı ~3,3C (580 A), sürekli ~1,5C. | Kapasite, iç direnç ve OCV: Argonne verisinden kalibre. Akım sınırları: varsayım (enerji tipi NMC kese hücre sınıfı). |
| Batarya | Yeni nesil 62 kWh (yüksek güçlü NMC kese hücre) | Aynı kapasite; tepe 4,5C (780 A), sürekli 2C; iç direnç −%25; −25 kg. | Veri sayfası sınıfı: LG E66A tipi ~65 Ah kese hücreler (Taycan/e-tron GT paketi ~4–6C kısa süreli deşarj, ~260 Wh/kg). Direnç ölçeği varsayım. |
| Batarya | Büyük paket 82 kWh (96s4p eşdeğeri) | ~232 Ah; tepe 4,5C (1040 A), sürekli 2C; iç direnç −%44; +70 kg. | Veri sayfası sınıfı: K1 hücreleri, paralel sayısı 3→4 (direnç ∝ 1/paralel). Kütle: ~+20 kWh × ~3,5 kg/kWh paket düzeyi (varsayım). |
| Batarya | Yarış paketi 45 kWh (yüksek güç silindirik hücre) | ~126 Ah; tepe 10C (1260 A), sürekli 5C; −130 kg. Menzil belirgin düşer. | Veri sayfası sınıfı: Molicel P42A tipi 21700 güç hücresi (4,2 Ah, 45 A sürekli ≈ 10,7C, DCIR ~16 mΩ → Ah başına direnç stokun ~%55'i). Paket kütlesi ~160 Wh/kg varsayımı. |
| Motor | Stok EM57 (160 kW / 340 Nm) | Donanım zarfı ~180 kW / 360 Nm varsayıldı; fabrika yazılımı 160 kW / 340 Nm ile sınırlar. | Kayıp ve ısı parametreleri: Argonne verisinden kalibre. Donanım zarfı: varsayım. |
| Motor | Yeniden sarılmış EM57 (200 kW / 400 Nm) | Hairpin sargı: bakır kaybı −%15; tepe tork için ~625 A faz akımı ister. | Varsayım: dönüşüm (EV conversion) topluluğunda Leaf motorlarının fabrika gücünün üstünde çalıştırılması deneyimi; hairpin sargının dolgu faktörü kazancı (literatür ~%10–20 düşük DC direnç). |
| Motor | Performans PMSM (250 kW / 450 Nm, yağ soğutmalı) | 16 000 rpm; tepe tork için ~800 A faz akımı ister; +10 kg. | Veri sayfası sınıfı: Tesla Model 3 Performance arka tahrik ünitesi sınıfı (≈ 211–250 kW, ≈ 420–450 Nm, ≈ 17–18 bin rpm). Kayıp ve ısıl parametreler stok modelin ölçeklenmişi (varsayım). |
| Motor | Yarış sınıfı ünite (350 kW / 600 Nm) | 18 000 rpm; tepe tork için ~1000 A faz akımı ister; +25 kg. | Veri sayfası sınıfı: Tesla Plaid / Lucid sınıfı yüksek güç yoğunluklu PMSM (motor başına ≈ 300–500 kW). Kayıp ve ısıl parametreler stok modelin ölçeklenmişi (varsayım). |
| Inverter | Stok Si IGBT (560 A rms) | Kayıp ≈ 3,84·I + 0,0036·I² W. Kısmi yükte diz gerilimi yüzünden verimsiz. | Veri sayfası sınıfı: 650–750 V otomotiv IGBT modülü, 5 kHz (hesap leaf.ts içinde). Akım sınırı: varsayım. |
| Inverter | SiC MOSFET (650 A rms) | Kayıp ≈ 0,75·I + 0,0075·I² W: kısmi yükte ~3 kat az kayıp → menzil artar. T_j 175 °C. | Veri sayfası sınıfı: 750–1200 V SiC güç modülleri (R_ds,on ≈ 2,5 mΩ sıcak → 3·R·I²; anahtarlama enerjisi Si IGBT'nin ~%20–30'u, 10 kHz). Literatür: SiC inverterle %3–6 menzil kazancı bildirimleri. |
| Inverter | SiC MOSFET yüksek akım (900 A rms) | Daha büyük yonga alanı: kayıp ≈ 0,75·I + 0,0050·I² W; güçlü motorların tork akımını verir. | Veri sayfası sınıfı: paralel yongalı yüksek akım SiC modülleri (R_ds,on ≈ 1,7 mΩ sıcak). Varsayım: ısıl direnç yonga alanıyla ölçeklendi. |
| Inverter | GaN HEMT (600 A rms, deneysel) | En düşük anahtarlama kaybı: ≈ 0,35·I + 0,0075·I² W. Bu güçte seri üretim çekiş inverteri yok. | Literatür: 650 V GaN çekiş inverteri prototipleri (yüksek anahtarlama frekansı, çok düşük anahtarlama kaybı). Akım ve ısıl değerler varsayım; GaN'ın R_on'u sıcaklıkla hızlı artar, T_j 150 °C alındı. |
| Yazılım | Fabrika yazılımı | 160 kW / 340 Nm tavan, BMS hücre tepe akımının %85'i, 157 km/h sınırlayıcı. | Güç/tork/hız: Nissan özellikleri. BMS oranı: varsayım. Rejenerasyon payı ve tavanı: Argonne verisinden. |
| Yazılım | Kademe 1: +%10 güç, sınırlayıcı 180 km/h | 176 kW / 360 Nm tavan, BMS %92. Donanım bunu veremiyorsa kazanç olmaz. | Literatür: piyasadaki EV yazılım paketleri tipik olarak +%10–20 güç verir (ör. üretici "hızlanma artışı" paketleri). Değerler varsayım. |
| Yazılım | Kademe 2: sınırlar donanıma kadar açık | Güç/tork tavanı yok, BMS hücre tepe akımının %100'ü, hız sınırlayıcı kapalı, rejenerasyon 60 kW. | Varsayım: yazılım tavanlarının kaldırılıp donanım değerlerinin sınır yapılması. |
| Yazılım | Kademe 3: yarış haritası (hücre sınırının %15 üstü) | BMS %115 (hücre tepe sınırı AŞILIR), ısıl eşikler +10 °C, rejenerasyon 80 kW. Ömür ve güvenlik riski. | Varsayım: koruma paylarının bilinçli olarak kısılması. Hücre üreticisi sınırlarının aşılması garanti dışıdır. |
| Soğutma | Stok (motor/inverter sıvı, batarya pasif) | Batarya fansız: ısıyı çok yavaş atar (zaman sabiti ~8,5 saat). | Radyatör ve su devresi: Argonne verisinden kalibre. Batarya ısı atımı: varsayım (ölçüm yok). |
| Soğutma | Büyük radyatör + yüksek debili pompa | Radyatör iletkenliği ×1,6; su hacmi +%20; motor ceketi akışı +%15; +40 W pompa. | Literatür: radyatör UA ön alanla ve hava debisiyle yaklaşık doğrusal artar; değerler varsayım. |
| Soğutma | K1 + batarya sıvı soğutma plakası | Batarya ayrı radyatörle ortama ~150 W/K ısı atar (stok ~12 W/K); pompalar +70 W; +14 kg. | Literatür: sıvı soğutmalı paketlerde hücre–soğutucu iletkenliği pasif paketin 10 katı mertebesinde. Sonradan takma (retrofit) değeri varsayım. |
| Soğutma | Chiller (batarya) + motor yağ püskürtme + çift radyatör | Batarya 32 °C üstüne çıkınca klima devresi devreye girer (en çok 5 kW ısı; kompresör gücü ≈ ısı/2,5); radyatör ×2; motor ısı atımı ×1,6; pompalar +100 W; +22 kg. | Literatür: modern EV'lerde chiller kapasitesi tipik 4–8 kW; yağ püskürtmeli stator soğutma su ceketine göre %40–80 daha iyi ısı atımı. Değerler varsayım. |
| Aerodinamik | Stok gövde (Cd 0,28) | Ön alan 2,276 m²; hafif kaldırma. | Cd: Nissan. Ön alan: yaygın alıntılanan değer. Veriden serbest uydurulan Cd·A bununla %3 içinde örtüşüyor. |
| Aerodinamik | Alt kaplama + düz jant kapakları (Cd 0,265) | Sürtünme −%5; menzile özellikle otoyolda yarar. | Literatür (Hucho, "Aerodynamics of Road Vehicles"): alt kaplama ΔCd ≈ −0,01…−0,02; kapalı jant ΔCd ≈ −0,005…−0,01. |
| Aerodinamik | K1 + 30 mm alçaltma + arka difüzör (Cd 0,25) | Ön alan −%1; kaldırma azalır. | Literatür (Hucho): 30 mm alçaltma ΔCd ≈ −0,01…−0,015 ve kaldırmada azalma. Değerler varsayım. |
| Aerodinamik | Pist paketi: splitter + büyük arka kanat (Cd 0,34) | Bastırma kuvveti (C_L ≈ −0,40) viraj ve frenlemeye yarar; sürtünme +%21 → menzil ve son hız düşer. | Literatür: binek araca eklenen kanat/splitter paketlerinde ΔCd ≈ +0,03…+0,08, C_L ≈ −0,2…−0,5. Değerler varsayım. |
| Ağırlık azaltma | Stok | Boş ağırlık 1731 kg + 75 kg sürücü. | Boş ağırlık: yayımlanmış özellik. |
| Ağırlık azaltma | Hafif: −40 kg | Arka koltuk, bagaj döşemesi, hafif 12 V akü. | Varsayım: tipik sökülebilir parça kütleleri (arka koltuk ~20–25 kg, 12 V akü farkı ~8–10 kg). |
| Ağırlık azaltma | Orta: −90 kg | Hafif ön koltuklar, iç trim ve ses yalıtımının sökülmesi. | Varsayım: pist günü araçlarında tipik hafifletme (ön koltuk başına ~10–15 kg, trim/yalıtım ~25–30 kg). |
| Ağırlık azaltma | Yarış: −180 kg | Tam soyma, polikarbonat camlar, karbon kaput/kapak. | Varsayım: yarış hazırlığında ulaşılan tipik değerler; yola çıkış uygunluğunu etkiler. |
| Lastik ve teker | Stok 215/50R17 eko lastik | μ ≈ 0,90; Crr veriden 0,0089 (AB etiketi C sınıfına denk). | Crr ve hıza bağlı terim: Argonne verisinden kalibre. μ: varsayım (eko yaz lastiği, kuru asfalt). |
| Lastik ve teker | Düşük dirençli eko lastik (AB etiketi A) | Crr 0,0062; tutuş biraz düşer (μ 0,88). | AB 2020/740 lastik etiketi: A sınıfı yuvarlanma direnci ≤ 6,5 kg/t. μ: varsayım. |
| Lastik ve teker | UHP yaz lastiği | μ 1,05; Crr 0,0100 (AB etiketi D); +2 kg. | AB 2020/740: D sınıfı 9,1–10,5 kg/t. μ: literatür (UHP yaz lastiği kuru asfalt ~1,0–1,1). |
| Lastik ve teker | UHP + hafif dövme jant (teker başına −4 kg) | Aynı lastik; dönel atalet −%18, toplam −16 kg. | Varsayım: 17" döküm → dövme jant kütle farkı ~3–5 kg/teker; atalet kütleyle ölçeklendi. |
| Lastik ve teker | Yarı slick (200TW, 235 mm) | μ 1,25; Crr 0,0125; atalet +%5; +4 kg. Menzil düşer. | Literatür: 200 treadwear sınıfı pist lastiklerinde kuru μ ~1,2–1,4; yuvarlanma direnci AB etiketi E sınıfı ve üstü. |
| Dişli oranı | Stok 8,139:1 | Motor devir sınırında ~161 km/h. | Oran: veri dosyası (motor devri/hız oranıyla doğrulandı). Verim %97: literatür varsayımı. |
| Dişli oranı | Kısa 9,5:1 | Tekerlek torku +%17; son hız devir sınırıyla düşer. Güçlendirilmiş dişli (550 Nm). | Varsayım: piyasadaki alternatif nihai oran setleri; tork kapasitesi varsayım. |
| Dişli oranı | Uzun 7,0:1 | Tekerlek torku −%14; devir sınırı hızı yükselir. Güçlendirilmiş dişli (550 Nm). | Varsayım: piyasadaki alternatif nihai oran setleri; tork kapasitesi varsayım. |
| Dişli oranı | Çok uzun 6,0:1 | Yüksek hız için; kalkış zayıflar. Güçlendirilmiş dişli (650 Nm). | Varsayım: yüksek hız amaçlı özel nihai oran; dişli tork kapasitesi de varsayımdır (ölçüm yok). |
| Diferansiyel | Açık diferansiyel | İki tekere eşit tork: tutuşu az olan teker sınırı belirler. | Varsayım: düz hatta ~%5 tutuş farkı kaybı; virajda iç teker yükü hesapla bulunur. |
| Diferansiyel | Helisel LSD (TBR 2,5) | Dış tekere iç tekerin 2,5 katına kadar tork; viraj çıkışı ve kalkış iyileşir; +3 kg. | Veri sayfası sınıfı: helisel (Torsen/Quaife ATB tipi) diferansiyeller, tork dağıtım oranı ~2–3. |
| Diferansiyel | Kilitli (spool) | Çekiş tam; ama viraja girişte önden kaydırır (viraj hızı −%3). | Varsayım: kilitli diferansiyelin önden çekişli araçta yarattığı önden kayma literatürde nitel olarak bilinir; %3 varsayım. |
| Diferansiyel | Aktif tork vektörleme | Çekiş tam; savrulma momenti viraj hızını ~%2 artırır; +6 kg. | Literatür: tork vektörlemenin yanal ivme sınırına katkısı tipik %2–5. Değer varsayım. |
| Frenler | Stok frenler (ön 283 mm) | Fade ~400 °C'de başlar. | Disk ölçüsü: Nissan. Isı kapasitesi, soğuma ve fade eşiği: varsayım (ölçüm yok). |
| Frenler | Performans balata + çelik örgü hortum + DOT 5.1 | Fade 550 °C'de başlar; fren kuvveti +%10. | Veri sayfası sınıfı: performans yol/pist balatalarının çalışma aralığı ~100–650 °C. |
| Frenler | Büyük disk kiti (330 mm, 4 pistonlu) | Isı kapasitesi ×1,5, soğuma ×1,3, kuvvet +%30; +6 kg. | Varsayım: disk kütlesi çap ve kalınlıkla ölçeklendi (330×32 mm ≈ 11 kg/disk). |
| Frenler | Karbon-seramik | Fade 900 °C'ye kadar yok; −10 kg. | Literatür: karbon-seramik disklerde çalışma sıcaklığı ~900–1000 °C, kütle çelik diskin ~yarısı. |

## Leaf e+ ile doğrulama

**Veri.** 2019 Nissan Leaf e+, Argonne National Laboratory şasi dinamometresi; UDDS, HWY ve US06 döngüleri; saniyelik hız, SOC, batarya akımı ve gerilimi, motor torku ve devri, motor ve inverter sıcaklığı.

**Modlar.**

- **Tahmin Modu:** simülasyon yalnız hız profilini alır; torku, akımı, gerilimi, SOC'yi ve sıcaklıkları kendisi hesaplar.
- **Doğrulama Modu:** ölçülen motor torku girdi olarak verilir. Tork tahmininin hatası ayrılır; yalnız batarya, elektrik ve ısı modelleri sınanır.

İki modda da modifiye hesaplarındaki modelin aynısı çalışır; yalnız kütle dinamometre test ağırlığıdır (1928 kg).

**Kalibrasyon** (`src/validation/calibrate.ts`). Araç özellikleri (kütle, dişli, teker, Cd·A, hücre sayısı) kalibre edilmez; Leaf'in yayımlanmış değerlerinden alınır. Veriden türetilenler:

1. Yardımcı yük: araç dururken ortalama V·I.
2. Kapasite: SOC–Ah regresyonunun eğimi.
3. Batarya: `V = a + b·SOC − R0·I − R1·I_süzülmüş(τ)`; τ ızgarada taranır.
4. Motor kaybı: `V·I − T·ω − yardımcı − P_inv(T)` üzerinde negatif olmayan en küçük kareler.
5. Yol yükü: tahrik örneklerinde `T·G·η/r − ½ρCdA·v² = m_etkin·a + F0 + c1·v`.
6. Rejenerasyon payı ve tavanı: frenleme örnekleri. Batarya şarj sınırına dayanmış örnekler (akım sabitken tork değişiyor) paya katılmaz. Düşük hız sönüm hızı ızgara taramasıyla veriden seçilir.
7. Isıl ağ: ölçülen torkla sürülen modelin motor ve inverter sıcaklığı hatasını en aza indiren 8 parametre.

### Model değerlerinin kaynağı

ÖZELLİK: Leaf'in yayımlanmış değeri · VERİ: dinamometre verisinden kalibre edildi · VARSAYIM: literatür, ölçümle doğrulanmadı.

| Değer | Sayı | Sınıf | Nasıl elde edildi |
|---|---|---|---|
| Test ağırlığı (dinamometre) | 1928 kg | ÖZELLİK | Veri dosyası (Argonne; EPA ETW 4250 lb) |
| Boş ağırlık (yol aracı) | 1731 kg + 75 kg sürücü | ÖZELLİK | Yayımlanmış değer; sürücü kütlesi varsayım |
| Dişli oranı / teker yarıçapı | 8,139 / 0,3165 m | ÖZELLİK | Veri dosyası; ölçülen motor devri/hız oranıyla %0,1 içinde tutarlı |
| Cd · ön alan | 0,28 · 2,276 m² = 0,637 m² | ÖZELLİK | Nissan; veriden serbest uydurma 0,620 m² verir |
| Batarya dizilimi | 96s3p, nominal 176 Ah | ÖZELLİK | Yayımlanmış değer |
| Motor gücü / torku / hız sınırlayıcı | 160 kW / 340 Nm / 157 km/h | ÖZELLİK | Nissan (fabrika yazılım sınırları) |
| Yardımcı yük | 199 W | VERİ | Araç dururken ortalama V·I |
| Batarya kapasitesi | 173,5 Ah | VERİ | SOC–Ah regresyonunun eğimi |
| Batarya R0 / R1 / τ | 36,5 mΩ / 50,4 mΩ / 40 s | VERİ | V = OCV − R0·I − V_RC regresyonu; gerilim RMSE 0,27 V |
| OCV (ölçülen pencere) | %86,1: 386,8 V · %97,5: 401,6 V | VERİ | Pencere dışı SOC için genel NMC eğrisi (VARSAYIM) |
| Motor kaybı katsayıları | kc 22,3 mW/Nm² · ki 1,53 W·s/rad · kp 3,65 % | VERİ | V·I − T·ω − yardımcı − inverter kaybı regresyonu; RMSE 537 W |
| Dönen kütle eşdeğeri | 51,5 kg | VERİ | Tahrik örneklerinde kuvvet–ivme regresyonu |
| Yuvarlanma direnci Crr / hız terimi | 0,0089 / 1,99 N·s/m | VERİ | Aynı regresyon; kuvvet RMSE 116 N |
| Rejenerasyon payı / güç tavanı | %94 / 42,8 kW | VERİ | Frenleme örnekleri; batarya şarj sınırına dayanmış 42 örnek dışarıda; tavan = veride görülen en büyük değer |
| Rejenerasyon düşük hız sönümü | 0,25 m/s (0,9 km/h) | VERİ | 15 km/h altındaki 124 frenleme örneğinde tork hatasını en aza indiren ızgara değeri (önceden 2 m/s varsayımdı) |
| Sargı ısı kapasitesi / direnci | 2.354 J/K / 0,113 K/W | VERİ | Motor + inverter sıcaklığı uydurması; RMSE 0,66 °C |
| Stator ısı kapasitesi / suya direnç | 5.875 J/K / 0,0139 K/W | VERİ | Aynı uydurma |
| Su devresi kapasitesi / radyatör | 74,9 kJ/K / 177 + 2,83·v W/K | VERİ | Zayıf belirlenir: veride su yalnız ~5 K ısınıyor |
| Dişli verimi | %97 | VARSAYIM | Tek kademeli redüktör için tipik; veriden ayrıştırılamıyor |
| Inverter kaybı (Si IGBT) | 3,84·I + 0,0036·I² W | VARSAYIM | Veri sayfası sınıfı hesap; veri yalnız motor+inverter toplamını verir |
| Tork sabiti | 0,64 Nm/A | VARSAYIM | ORNL 2012 Leaf testine dayalı |
| Motor donanım zarfı | 360 Nm / 180 kW / 11000 rpm | VARSAYIM | Fabrika sınırının üstü ölçülmedi |
| Batarya akım sınırları | tepe 580 A / sürekli 264 A, BMS %85 | VARSAYIM | Veride en çok 257 A görülüyor |
| Batarya ısı kapasitesi / ısı atımı | 370 kJ/K / 12 W/K | VARSAYIM | Veride batarya sıcaklığı yok |
| Lastik tutuşu μ | 0,90 (yanal 0,88) | VARSAYIM | Eko yaz lastiği, kuru asfalt |
| Isıl sınırlar | sargı 150–180 °C · T_j 150 °C · batarya 48–60 °C | VARSAYIM | Yalıtım sınıfı ve tipik BMS eşikleri |
| Fren ve şasi değerleri | fade 400 °C · CG 0,52 m · ön %58 | VARSAYIM | Ölçüm yok |

### Sonuç tablosu: 3 döngü × 2 mod

Birimler sinyalin birimidir. Tablolardaki sayılar `npm run report` çıktısıdır (ondalık ayırıcı nokta).

| Döngü | Mod | Sinyal | MAE | RMSE | MAPE % (klasik) | Eşikli MAPE % (ölçüm > aralığın %5'i) | wMAPE % | nRMSE % (aralık) |
|---|---|---|---|---|---|---|---|---|
| UDDS | Tahmin Modu | Motor torku (Nm) | 4.20 | 7.91 | 113.1 | 13.7 | 14.1 | 3.1 |
| UDDS | Tahmin Modu | Batarya akımı (A) | 1.91 | 3.98 | 53.3 | 11.2 | 11.4 | 2.6 |
| UDDS | Tahmin Modu | Batarya gerilimi (V) | 0.26 | 0.32 | 0.1 | 0.1 | 0.1 | 5.0 |
| UDDS | Tahmin Modu | SOC (%) | 0.06 | 0.07 | 0.1 | 0.1 | 0.1 | 3.2 |
| UDDS | Tahmin Modu | Motor sıcaklığı (°C) | 0.56 | 0.68 | 1.6 | 1.6 | 1.6 | 4.5 |
| UDDS | Tahmin Modu | Inverter sıcaklığı (°C) | 0.54 | 0.65 | 2.2 | 2.2 | 2.2 | 13.0 |
| UDDS | Doğrulama Modu | Batarya akımı (A) | 0.58 | 0.87 | 18.3 | 4.0 | 3.5 | 0.6 |
| UDDS | Doğrulama Modu | Batarya gerilimi (V) | 0.21 | 0.28 | 0.1 | 0.1 | 0.1 | 4.3 |
| UDDS | Doğrulama Modu | SOC (%) | 0.07 | 0.08 | 0.1 | 0.1 | 0.1 | 3.6 |
| UDDS | Doğrulama Modu | Motor sıcaklığı (°C) | 0.39 | 0.50 | 1.2 | 1.2 | 1.1 | 3.3 |
| UDDS | Doğrulama Modu | Inverter sıcaklığı (°C) | 0.52 | 0.62 | 2.1 | 2.1 | 2.1 | 12.4 |
| HWY | Tahmin Modu | Motor torku (Nm) | 1.52 | 2.75 | 11.6 | 6.2 | 7.0 | 1.3 |
| HWY | Tahmin Modu | Batarya akımı (A) | 2.00 | 2.95 | 16.0 | 6.8 | 6.4 | 1.7 |
| HWY | Tahmin Modu | Batarya gerilimi (V) | 0.16 | 0.20 | 0.0 | 0.0 | 0.0 | 2.3 |
| HWY | Tahmin Modu | SOC (%) | 0.05 | 0.06 | 0.1 | 0.1 | 0.1 | 1.8 |
| HWY | Tahmin Modu | Motor sıcaklığı (°C) | 0.58 | 0.72 | 1.4 | 1.4 | 1.4 | 9.0 |
| HWY | Tahmin Modu | Inverter sıcaklığı (°C) | 0.40 | 0.46 | 1.6 | 1.6 | 1.6 | 23.1 |
| HWY | Doğrulama Modu | Batarya akımı (A) | 0.97 | 1.27 | 4.8 | 3.5 | 3.1 | 0.7 |
| HWY | Doğrulama Modu | Batarya gerilimi (V) | 0.14 | 0.18 | 0.0 | 0.0 | 0.0 | 2.0 |
| HWY | Doğrulama Modu | SOC (%) | 0.06 | 0.07 | 0.1 | 0.1 | 0.1 | 1.9 |
| HWY | Doğrulama Modu | Motor sıcaklığı (°C) | 0.57 | 0.70 | 1.4 | 1.4 | 1.4 | 8.8 |
| HWY | Doğrulama Modu | Inverter sıcaklığı (°C) | 0.40 | 0.46 | 1.6 | 1.6 | 1.6 | 23.1 |
| US06 | Tahmin Modu | Motor torku (Nm) | 5.15 | 9.68 | 60.9 | 9.3 | 10.8 | 2.3 |
| US06 | Tahmin Modu | Batarya akımı (A) | 5.27 | 8.22 | 28.9 | 10.7 | 9.6 | 2.3 |
| US06 | Tahmin Modu | Batarya gerilimi (V) | 0.35 | 0.46 | 0.1 | 0.1 | 0.1 | 2.5 |
| US06 | Tahmin Modu | SOC (%) | 0.04 | 0.05 | 0.0 | 0.0 | 0.0 | 1.4 |
| US06 | Tahmin Modu | Motor sıcaklığı (°C) | 0.80 | 1.07 | 1.6 | 1.6 | 1.5 | 3.8 |
| US06 | Tahmin Modu | Inverter sıcaklığı (°C) | 0.54 | 0.79 | 1.9 | 1.9 | 1.9 | 15.9 |
| US06 | Doğrulama Modu | Batarya akımı (A) | 1.46 | 2.20 | 6.5 | 3.0 | 2.7 | 0.6 |
| US06 | Doğrulama Modu | Batarya gerilimi (V) | 0.30 | 0.38 | 0.1 | 0.1 | 0.1 | 2.1 |
| US06 | Doğrulama Modu | SOC (%) | 0.05 | 0.06 | 0.1 | 0.1 | 0.1 | 1.6 |
| US06 | Doğrulama Modu | Motor sıcaklığı (°C) | 0.76 | 0.97 | 1.5 | 1.5 | 1.5 | 3.5 |
| US06 | Doğrulama Modu | Inverter sıcaklığı (°C) | 0.53 | 0.78 | 1.9 | 1.9 | 1.9 | 15.6 |

| Döngü | Mod | Ölçülen enerji (Wh) | Simülasyon (Wh) | Fark % | Ölçülen Wh/km | Sim Wh/km | Son SOC ölçüm / sim (%) |
|---|---|---|---|---|---|---|---|
| UDDS | Tahmin Modu | 1539 | 1448 | -5.9 | 128.4 | 120.8 | 95.3 / 95.40 |
| UDDS | Doğrulama Modu | 1539 | 1555 | 1.1 | 128.4 | 129.8 | 95.3 / 95.24 |
| HWY | Tahmin Modu | 2256 | 2315 | 2.6 | 136.6 | 140.2 | 92.0 / 91.91 |
| HWY | Doğrulama Modu | 2256 | 2319 | 2.8 | 136.6 | 140.4 | 92.0 / 91.90 |
| US06 | Tahmin Modu | 2426 | 2383 | -1.8 | 188.5 | 185.1 | 86.2 / 86.30 |
| US06 | Doğrulama Modu | 2426 | 2374 | -2.1 | 188.5 | 184.5 | 86.2 / 86.32 |

**Nasıl okunmalı.**

- **Eşikli MAPE** yalnız ölçümün, ölçüm aralığının %5'inden büyük olduğu örneklerde yüzde hatadır. Eşik veriden seçildi: örnek başına yüzde hata bu eşiğin altında 1/|ölçüm| gibi patlar, üstünde aşağı yukarı sabit kalır (gerekçe ve sayılar: [docs/HATA-ANALIZI.md](docs/HATA-ANALIZI.md)). Gerilim, SOC ve sıcaklıkta ölçüm sıfırdan uzak olduğu için iki MAPE aynıdır.
- **Klasik MAPE** akım ve torkta çok büyük çıkar (UDDS torkunda %113,1). Nedeni model değil, ölçümün sıfıra çok yakın olduğu anlardır: duruş, kalkış ve duruşun 1 saniyelik örneklemeye denk gelen kenarları, frenlemede akımın sıfırdan geçtiği saniyeler. UDDS torkunda klasik MAPE toplamının %91,6'sı ölçümün aralığın %5'inden küçük olduğu örneklerden gelir; aynı satırda eşikli MAPE %13,7, nRMSE %3,1'dir. Klasik MAPE gizlenmez; ölçüler birlikte raporlanır.
- Döngü enerjisi hatası beş durumda **−2,1 % ile +2,8 %** arasında; UDDS tahmin modunda **−5,9 %**. UDDS batarya neredeyse doluyken başlar ve orada bataryanın şarj sınırı frenlemede geri kazanılan enerjiyi kısar; bu sınır modelde yok (aşağıdaki "Hata analizi turu" ve "Bilinen sınırlamalar"). Menzil hesabı bu tüketim modeline dayanır.
- Sıcaklıklarda nRMSE büyük görünür (inverterde %12–23) çünkü ölçümün aralığı dardır: inverter sıcaklığı döngü boyunca 2–5 °C değişir ve sensör tam derece verir. Yalnız bu yuvarlama HWY inverter sıcaklığında %14,4 nRMSE tabanı oluşturur. Mutlak hata 0,4–0,8 °C'dir.
- Doğrulama modunda akım RMSE değeri tahmin modunun %22–43 kadarıdır: tahmin modundaki hatanın büyük kısmı tork tahmininden (yol yükü ve rejenerasyon) gelir.

### Hata analizi turu: önce / sonra

Klasik MAPE'nin büyük çıktığı satırlar baştan sona incelendi; ayrıntılar ve bütün ara tablolar [docs/HATA-ANALIZI.md](docs/HATA-ANALIZI.md) belgesindedir (`npm run analiz` koddan üretir). Özet:

- **Büyük klasik MAPE'nin kaynağı:** ölçümün sıfıra çok yakın olduğu örnekler. Simülasyon ±3 s kaydırılınca hata her sinyalde artıyor, ivme için merkezi fark en iyi sonucu veriyor; yani zaman kayması yok. Sabit hızda ortalama tork ölçümle uyumlu, dolayısıyla yol yükü doğru.
- **Bulunan ve düzeltilen model hataları** (ikisi de rejenerasyonda, ikisi de veriden kalibre ediliyor):
  1. Önceki model rejeneratif torku 7,2 km/h altında hızla orantılı azaltıyordu (varsayım). Ölçüm rejenerasyonun neredeyse durana kadar sürdüğünü gösterdi (UDDS'de 0–2 km/h bandında bile ölçülen fren torku, gereken torkun 0,78 katı). Sönüm hızı artık veriden seçiliyor (0,25 m/s).
  2. UDDS'de batarya neredeyse doluyken frenleme akımı batarya yönetimince sınırlanıyor; bu örnekler eskiden "fren payı" uydurmasına girip payı %87'ye çekiyordu. Artık dışarıda bırakılıyor; pay %94 oldu (HWY tek başına 0,93, US06 tek başına 0,96 verir).
- **Kabul ölçütü:** her değişiklik, kalibrasyon dışında bırakılan döngüdeki performansa göre değerlendirildi. Dışarıda bırakılan üç döngünün ortalamasında tork RMSE 8,31 → 7,33 Nm, akım RMSE 5,62 → 5,43 A, |enerji farkı| %2,68 → %2,49 oldu. Dışarıda bırakılan UDDS'de akım RMSE 4,19 → 4,22 A ve |enerji farkı| %1,37 → %1,72 ile biraz kötüleşti.
- **Kötüleşen ölçüler (kalibrasyon içi):** UDDS tahmin modunda enerji farkı −2,6 % → −5,9 %, akım RMSE 3,53 → 3,98 A; SOC, gerilim ve motor sıcaklığı hataları da biraz arttı. Önceki pay, modelde olmayan şarj sınırını UDDS'ye uyacak biçimde gizliyordu. Sınırın kendisi yalnız UDDS'de görüldüğü için çapraz doğrulamayla sınanamıyor ve modele eklenmedi.
- **Klasik MAPE bazı satırlarda yükseldi.** UDDS torkunda klasik MAPE %101,3 → %113,1 çıkarken tork RMSE 8,01 → 7,91 Nm ve eşikli MAPE %14,1 → %13,7 düştü: düzeltilen düşük hız rejenerasyonu duruşa yaklaşırken ölçüme yaklaştı (bu evrede tork MAE 15,21 → 12,40 Nm), ama son saniyelerde ölçüm sıfıra çok yakın olduğu için yüzde hata büyüdü. UDDS akımında klasik MAPE %38,8 → %53,3 çıktı; orada akım RMSE de (3,53 → 3,98 A) şarj sınırı yüzünden arttı.
- **Denenen ama alınmayan:** kayıp modeline girdap akımı (ω²) terimi. Dışarıda bırakılan döngüde iyileştirmedi; yüksek devir verisi yalnız US06'da olduğu için terim veriden ayrıştırılamıyor.
- Bu turda modifiye senaryoları da biraz değişti (ör. stok menzil 325 → 332 km, tekrarlı hızlanmada 20. tekrar 7,91 → 8,14 s): daha fazla rejenerasyon hem menzili hem frenlemede motor ısınmasını artırıyor.

"Önceki model", bu turdan önceki kalibrasyonun aynı kodla yeniden üretilmiş hâlidir (`LEGACY_CALIBRATION_OPTIONS`); tablolar `npm run report` çıktısıdır.

**Hata tablosu (önceki → güncel):**

| Döngü | Mod | Sinyal | MAE | RMSE | MAPE % (klasik) | Eşikli MAPE % (>%5) | nRMSE % |
|---|---|---|---|---|---|---|---|
| UDDS | Tahmin Modu | Motor torku (Nm) | 4.21 → 4.20 | 8.01 → 7.91 | 101.3 → 113.1 | 14.1 → 13.7 | 3.1 → 3.1 |
| UDDS | Tahmin Modu | Batarya akımı (A) | 1.84 → 1.91 | 3.53 → 3.98 | 38.8 → 53.3 | 10.9 → 11.2 | 2.3 → 2.6 |
| UDDS | Tahmin Modu | Batarya gerilimi (V) | 0.22 → 0.26 | 0.28 → 0.32 | 0.1 → 0.1 | 0.1 → 0.1 | 4.4 → 5.0 |
| UDDS | Tahmin Modu | SOC (%) | 0.03 → 0.06 | 0.04 → 0.07 | 0.0 → 0.1 | 0.0 → 0.1 | 1.8 → 3.2 |
| UDDS | Tahmin Modu | Motor sıcaklığı (°C) | 0.44 → 0.56 | 0.53 → 0.68 | 1.3 → 1.6 | 1.3 → 1.6 | 3.5 → 4.5 |
| UDDS | Tahmin Modu | Inverter sıcaklığı (°C) | 0.54 → 0.54 | 0.63 → 0.65 | 2.2 → 2.2 | 2.2 → 2.2 | 12.7 → 13.0 |
| UDDS | Doğrulama Modu | Batarya akımı (A) | 0.58 → 0.58 | 0.87 → 0.87 | 18.3 → 18.3 | 4.0 → 4.0 | 0.6 → 0.6 |
| UDDS | Doğrulama Modu | Batarya gerilimi (V) | 0.21 → 0.21 | 0.28 → 0.28 | 0.1 → 0.1 | 0.1 → 0.1 | 4.3 → 4.3 |
| UDDS | Doğrulama Modu | SOC (%) | 0.07 → 0.07 | 0.08 → 0.08 | 0.1 → 0.1 | 0.1 → 0.1 | 3.6 → 3.6 |
| UDDS | Doğrulama Modu | Motor sıcaklığı (°C) | 0.39 → 0.39 | 0.50 → 0.50 | 1.2 → 1.2 | 1.2 → 1.2 | 3.3 → 3.3 |
| UDDS | Doğrulama Modu | Inverter sıcaklığı (°C) | 0.52 → 0.52 | 0.62 → 0.62 | 2.1 → 2.1 | 2.1 → 2.1 | 12.4 → 12.4 |
| HWY | Tahmin Modu | Motor torku (Nm) | 1.60 → 1.52 | 3.03 → 2.75 | 11.7 → 11.6 | 6.4 → 6.2 | 1.4 → 1.3 |
| HWY | Tahmin Modu | Batarya akımı (A) | 2.05 → 2.00 | 3.02 → 2.95 | 15.9 → 16.0 | 7.0 → 6.8 | 1.8 → 1.7 |
| HWY | Tahmin Modu | Batarya gerilimi (V) | 0.16 → 0.16 | 0.21 → 0.20 | 0.0 → 0.0 | 0.0 → 0.0 | 2.3 → 2.3 |
| HWY | Tahmin Modu | SOC (%) | 0.06 → 0.05 | 0.07 → 0.06 | 0.1 → 0.1 | 0.1 → 0.1 | 2.0 → 1.8 |
| HWY | Tahmin Modu | Motor sıcaklığı (°C) | 0.58 → 0.58 | 0.72 → 0.72 | 1.4 → 1.4 | 1.4 → 1.4 | 9.0 → 9.0 |
| HWY | Tahmin Modu | Inverter sıcaklığı (°C) | 0.40 → 0.40 | 0.46 → 0.46 | 1.6 → 1.6 | 1.6 → 1.6 | 23.1 → 23.1 |
| HWY | Doğrulama Modu | Batarya akımı (A) | 0.97 → 0.97 | 1.27 → 1.27 | 4.8 → 4.8 | 3.5 → 3.5 | 0.7 → 0.7 |
| HWY | Doğrulama Modu | Batarya gerilimi (V) | 0.14 → 0.14 | 0.18 → 0.18 | 0.0 → 0.0 | 0.0 → 0.0 | 2.0 → 2.0 |
| HWY | Doğrulama Modu | SOC (%) | 0.06 → 0.06 | 0.07 → 0.07 | 0.1 → 0.1 | 0.1 → 0.1 | 1.9 → 1.9 |
| HWY | Doğrulama Modu | Motor sıcaklığı (°C) | 0.57 → 0.57 | 0.70 → 0.70 | 1.4 → 1.4 | 1.4 → 1.4 | 8.8 → 8.8 |
| HWY | Doğrulama Modu | Inverter sıcaklığı (°C) | 0.40 → 0.40 | 0.46 → 0.46 | 1.6 → 1.6 | 1.6 → 1.6 | 23.1 → 23.1 |
| US06 | Tahmin Modu | Motor torku (Nm) | 5.88 → 5.15 | 11.56 → 9.68 | 60.4 → 60.9 | 10.7 → 9.3 | 2.7 → 2.3 |
| US06 | Tahmin Modu | Batarya akımı (A) | 5.52 → 5.27 | 8.46 → 8.22 | 28.2 → 28.9 | 11.3 → 10.7 | 2.3 → 2.3 |
| US06 | Tahmin Modu | Batarya gerilimi (V) | 0.38 → 0.35 | 0.48 → 0.46 | 0.1 → 0.1 | 0.1 → 0.1 | 2.7 → 2.5 |
| US06 | Tahmin Modu | SOC (%) | 0.02 → 0.04 | 0.03 → 0.05 | 0.0 → 0.0 | 0.0 → 0.0 | 0.8 → 1.4 |
| US06 | Tahmin Modu | Motor sıcaklığı (°C) | 0.89 → 0.80 | 1.26 → 1.07 | 1.7 → 1.6 | 1.7 → 1.6 | 4.5 → 3.8 |
| US06 | Tahmin Modu | Inverter sıcaklığı (°C) | 0.54 → 0.54 | 0.81 → 0.79 | 1.9 → 1.9 | 1.9 → 1.9 | 16.1 → 15.9 |
| US06 | Doğrulama Modu | Batarya akımı (A) | 1.46 → 1.46 | 2.20 → 2.20 | 6.5 → 6.5 | 3.0 → 3.0 | 0.6 → 0.6 |
| US06 | Doğrulama Modu | Batarya gerilimi (V) | 0.30 → 0.30 | 0.38 → 0.38 | 0.1 → 0.1 | 0.1 → 0.1 | 2.1 → 2.1 |
| US06 | Doğrulama Modu | SOC (%) | 0.05 → 0.05 | 0.06 → 0.06 | 0.1 → 0.1 | 0.1 → 0.1 | 1.6 → 1.6 |
| US06 | Doğrulama Modu | Motor sıcaklığı (°C) | 0.76 → 0.76 | 0.97 → 0.97 | 1.5 → 1.5 | 1.5 → 1.5 | 3.5 → 3.5 |
| US06 | Doğrulama Modu | Inverter sıcaklığı (°C) | 0.53 → 0.53 | 0.78 → 0.78 | 1.9 → 1.9 | 1.9 → 1.9 | 15.6 → 15.6 |

| Döngü | Mod | Enerji farkı % | Sim Wh/km | Son SOC sim (%) |
|---|---|---|---|---|
| UDDS | Tahmin Modu | -2.6 → -5.9 | 125.0 → 120.8 | 95.33 → 95.40 |
| UDDS | Doğrulama Modu | 1.1 → 1.1 | 129.8 → 129.8 | 95.24 → 95.24 |
| HWY | Tahmin Modu | 3.3 → 2.6 | 141.1 → 140.2 | 91.89 → 91.91 |
| HWY | Doğrulama Modu | 2.8 → 2.8 | 140.4 → 140.4 | 91.90 → 91.90 |
| US06 | Tahmin Modu | 0.2 → -1.8 | 188.8 → 185.1 | 86.24 → 86.30 |
| US06 | Doğrulama Modu | -2.1 → -2.1 | 184.5 → 184.5 | 86.32 → 86.32 |

**Çapraz doğrulama (önceki → güncel):**

| Dışarıda bırakılan | Mod | Sinyal | MAE | nRMSE % | Enerji farkı % |
|---|---|---|---|---|---|
| UDDS | Tahmin Modu | Motor torku (Nm) | 4.54 → 4.46 | 3.3 → 3.2 | — |
| UDDS | Tahmin Modu | Batarya akımı (A) | 2.14 → 2.15 | 2.8 → 2.8 | — |
| UDDS | Tahmin Modu | Batarya gerilimi (V) | 0.45 → 0.45 | 9.5 → 9.5 | — |
| UDDS | Tahmin Modu | SOC (%) | 0.03 → 0.03 | 1.7 → 1.7 | — |
| UDDS | Tahmin Modu | Motor sıcaklığı (°C) | 1.62 → 1.71 | 12.5 → 13.2 | — |
| UDDS | Tahmin Modu | Inverter sıcaklığı (°C) | 1.27 → 1.29 | 29.4 → 29.8 | — |
| UDDS | Tahmin Modu | Döngü enerjisi (Wh) | — | — | -1.4 → -1.7 |
| UDDS | Doğrulama Modu | Batarya akımı (A) | 0.60 → 0.60 | 0.6 → 0.6 | — |
| UDDS | Doğrulama Modu | Batarya gerilimi (V) | 0.52 → 0.52 | 10.3 → 10.3 | — |
| UDDS | Doğrulama Modu | SOC (%) | 0.08 → 0.08 | 3.8 → 3.8 | — |
| UDDS | Doğrulama Modu | Motor sıcaklığı (°C) | 1.05 → 1.05 | 7.9 → 7.9 | — |
| UDDS | Doğrulama Modu | Inverter sıcaklığı (°C) | 1.13 → 1.13 | 26.8 → 26.8 | — |
| UDDS | Doğrulama Modu | Döngü enerjisi (Wh) | — | — | 1.2 → 1.2 |
| HWY | Tahmin Modu | Motor torku (Nm) | 1.61 → 1.52 | 1.4 → 1.3 | — |
| HWY | Tahmin Modu | Batarya akımı (A) | 2.32 → 2.26 | 1.9 → 1.8 | — |
| HWY | Tahmin Modu | Batarya gerilimi (V) | 0.17 → 0.17 | 2.4 → 2.3 | — |
| HWY | Tahmin Modu | SOC (%) | 0.09 → 0.08 | 3.2 → 3.0 | — |
| HWY | Tahmin Modu | Motor sıcaklığı (°C) | 0.59 → 0.59 | 9.3 → 9.3 | — |
| HWY | Tahmin Modu | Inverter sıcaklığı (°C) | 0.39 → 0.39 | 24.6 → 24.6 | — |
| HWY | Tahmin Modu | Döngü enerjisi (Wh) | — | — | 5.5 → 4.8 |
| HWY | Doğrulama Modu | Batarya akımı (A) | 1.39 → 1.39 | 1.0 → 1.0 | — |
| HWY | Doğrulama Modu | Batarya gerilimi (V) | 0.15 → 0.15 | 2.0 → 2.0 | — |
| HWY | Doğrulama Modu | SOC (%) | 0.09 → 0.09 | 3.0 → 3.0 | — |
| HWY | Doğrulama Modu | Motor sıcaklığı (°C) | 0.58 → 0.58 | 9.1 → 9.1 | — |
| HWY | Doğrulama Modu | Inverter sıcaklığı (°C) | 0.39 → 0.39 | 24.6 → 24.6 | — |
| HWY | Doğrulama Modu | Döngü enerjisi (Wh) | — | — | 4.9 → 4.9 |
| US06 | Tahmin Modu | Motor torku (Nm) | 6.90 → 5.89 | 3.1 → 2.6 | — |
| US06 | Tahmin Modu | Batarya akımı (A) | 6.27 → 5.81 | 2.6 → 2.5 | — |
| US06 | Tahmin Modu | Batarya gerilimi (V) | 1.00 → 1.05 | 6.5 → 6.9 | — |
| US06 | Tahmin Modu | SOC (%) | 0.03 → 0.05 | 0.8 → 1.5 | — |
| US06 | Tahmin Modu | Motor sıcaklığı (°C) | 1.17 → 0.96 | 5.7 → 4.7 | — |
| US06 | Tahmin Modu | Inverter sıcaklığı (°C) | 0.59 → 0.59 | 16.8 → 16.5 | — |
| US06 | Tahmin Modu | Döngü enerjisi (Wh) | — | — | 1.2 → -1.0 |
| US06 | Doğrulama Modu | Batarya akımı (A) | 2.01 → 2.01 | 0.8 → 0.8 | — |
| US06 | Doğrulama Modu | Batarya gerilimi (V) | 1.14 → 1.14 | 7.3 → 7.3 | — |
| US06 | Doğrulama Modu | SOC (%) | 0.08 → 0.08 | 2.8 → 2.8 | — |
| US06 | Doğrulama Modu | Motor sıcaklığı (°C) | 0.80 → 0.80 | 3.8 → 3.8 | — |
| US06 | Doğrulama Modu | Inverter sıcaklığı (°C) | 0.60 → 0.60 | 16.2 → 16.2 | — |
| US06 | Doğrulama Modu | Döngü enerjisi (Wh) | — | — | -3.9 → -3.9 |

### Çapraz doğrulama

Model, doğrulandığı üç döngüden kalibre edildiği için yukarıdaki hatalar iyimser olabilir. Bunu ölçmek için her döngü sırayla kalibrasyondan çıkarıldı, model kalan iki döngüyle kalibre edildi ve yalnız dışarıda bırakılan döngüde sınandı:

| Dışarıda bırakılan | Mod | Sinyal | MAE | nRMSE % | Enerji farkı % |
|---|---|---|---|---|---|
| UDDS | Tahmin Modu | Motor torku (Nm) | 4.46 | 3.2 | — |
| UDDS | Tahmin Modu | Batarya akımı (A) | 2.15 | 2.8 | — |
| UDDS | Tahmin Modu | Batarya gerilimi (V) | 0.45 | 9.5 | — |
| UDDS | Tahmin Modu | SOC (%) | 0.03 | 1.7 | — |
| UDDS | Tahmin Modu | Motor sıcaklığı (°C) | 1.71 | 13.2 | — |
| UDDS | Tahmin Modu | Inverter sıcaklığı (°C) | 1.29 | 29.8 | — |
| UDDS | Tahmin Modu | Döngü enerjisi (Wh) | — | — | -1.7 |
| UDDS | Doğrulama Modu | Batarya akımı (A) | 0.60 | 0.6 | — |
| UDDS | Doğrulama Modu | Batarya gerilimi (V) | 0.52 | 10.3 | — |
| UDDS | Doğrulama Modu | SOC (%) | 0.08 | 3.8 | — |
| UDDS | Doğrulama Modu | Motor sıcaklığı (°C) | 1.05 | 7.9 | — |
| UDDS | Doğrulama Modu | Inverter sıcaklığı (°C) | 1.13 | 26.8 | — |
| UDDS | Doğrulama Modu | Döngü enerjisi (Wh) | — | — | 1.2 |
| HWY | Tahmin Modu | Motor torku (Nm) | 1.52 | 1.3 | — |
| HWY | Tahmin Modu | Batarya akımı (A) | 2.26 | 1.8 | — |
| HWY | Tahmin Modu | Batarya gerilimi (V) | 0.17 | 2.3 | — |
| HWY | Tahmin Modu | SOC (%) | 0.08 | 3.0 | — |
| HWY | Tahmin Modu | Motor sıcaklığı (°C) | 0.59 | 9.3 | — |
| HWY | Tahmin Modu | Inverter sıcaklığı (°C) | 0.39 | 24.6 | — |
| HWY | Tahmin Modu | Döngü enerjisi (Wh) | — | — | 4.8 |
| HWY | Doğrulama Modu | Batarya akımı (A) | 1.39 | 1.0 | — |
| HWY | Doğrulama Modu | Batarya gerilimi (V) | 0.15 | 2.0 | — |
| HWY | Doğrulama Modu | SOC (%) | 0.09 | 3.0 | — |
| HWY | Doğrulama Modu | Motor sıcaklığı (°C) | 0.58 | 9.1 | — |
| HWY | Doğrulama Modu | Inverter sıcaklığı (°C) | 0.39 | 24.6 | — |
| HWY | Doğrulama Modu | Döngü enerjisi (Wh) | — | — | 4.9 |
| US06 | Tahmin Modu | Motor torku (Nm) | 5.89 | 2.6 | — |
| US06 | Tahmin Modu | Batarya akımı (A) | 5.81 | 2.5 | — |
| US06 | Tahmin Modu | Batarya gerilimi (V) | 1.05 | 6.9 | — |
| US06 | Tahmin Modu | SOC (%) | 0.05 | 1.5 | — |
| US06 | Tahmin Modu | Motor sıcaklığı (°C) | 0.96 | 4.7 | — |
| US06 | Tahmin Modu | Inverter sıcaklığı (°C) | 0.59 | 16.5 | — |
| US06 | Tahmin Modu | Döngü enerjisi (Wh) | — | — | -1.0 |
| US06 | Doğrulama Modu | Batarya akımı (A) | 2.01 | 0.8 | — |
| US06 | Doğrulama Modu | Batarya gerilimi (V) | 1.14 | 7.3 | — |
| US06 | Doğrulama Modu | SOC (%) | 0.08 | 2.8 | — |
| US06 | Doğrulama Modu | Motor sıcaklığı (°C) | 0.80 | 3.8 | — |
| US06 | Doğrulama Modu | Inverter sıcaklığı (°C) | 0.60 | 16.2 | — |
| US06 | Doğrulama Modu | Döngü enerjisi (Wh) | — | — | -3.9 |

Dışarıda bırakılan döngüde enerji hatası **−3,9 % ile +4,9 %** arasına, motor sıcaklığı hatası en çok 1,7 °C'ye, gerilim hatası en çok 1,1 V'a çıkıyor. Sıcaklık hatasının büyüdüğü yer UDDS'nin dışarıda bırakıldığı satırlar: HWY ve US06'da soğutma suyu neredeyse hiç ısınmadığı için su devresinin ısı kapasitesi o iki döngüden belirlenemiyor. Yani tablodaki hataların bir kısmı aynı veriye uydurmadan geliyor; model görmediği döngüde biraz daha kötü ama aynı mertebede.

### Yayımlanmış değerlerle çapraz kontrol

Bunlar kalibrasyonda kullanılmadı (sayılar ve farklar `npm run report` çıktısıdır):

| Ölçü | Simülasyon (stok) | Yayımlanan | Not |
|---|---|---|---|
| 0-100 km/h | 7,43 s | 6,9–7,3 s | Simülasyon en iyi yayımlanan değerden %7,6, en kötüsünden %1,7 yavaş. Lastik tutuşu (μ = 0,90) varsayımdır. |
| Maksimum hız | 157 km/h | 157 km/h | Hız sınırlayıcı yayımlanan değerden alındığı için bağımsız bir kontrol değildir. |
| Menzil (EPA etiketi benzeri) | 332 km | 346 km (SV/SL Plus), 364 km (S Plus) | %4,1–8,8 düşük. Bu veri setindeki ölçülen tüketim EPA sertifika değerlerinden yüksek; model bu veriyle tutarlıdır. |

## Modifiye sonuçları ne kadar güvenilir?

- **Doğrulanan:** yalnız stok araç, yalnız veri aralığında: hız ≤ 129 km/h, motor torku ≤ 238 Nm, batarya gücü ≤ ~97 kW, akım ≤ 257 A, SOC %86–97,5, motor sıcaklığı 23–67 °C.
- **Ekstrapolasyon (stokta bile):** tam güç (160 kW), 257 A üstü akım, %86 altı SOC, tekrarlı tam gaz ve pistteki 100 °C üstü sıcaklıklar.
- **Hiç ölçülmeyen:** batarya sıcaklığı, inverter jonksiyon sıcaklığı, fren ve lastik davranışı, motor ve bataryanın fabrika sınırının üstündeki kapasitesi.
- **Modifiye kademeleri:** hiçbiri araç üzerinde ölçülmedi. Değerler veri sayfası sınıfı, literatür ya da varsayımdır (yukarıdaki tablo).

Pratik sonuç: uygulama, paketleri birbirine göre sıralamak, darboğazın nerede olduğunu ve bir modifiyenin başka bir parçayı sınıra itip itmediğini görmek için güvenilirdir. Mutlak sayılar (özellikle güç parçaları değiştiğinde) ±%10 ve üstü sapabilir. Yalnız kütle, aerodinamik ve lastik değişiklikleri doğrulanmış yol yükü denkleminin girdilerini değiştirdiği için daha güvenilirdir. Uygulama her paket için bu değerlendirmeyi sonuç panelinde gösterir.

## Örnek senaryolar

Koşullar: ortam 25 °C, başlangıç SOC %90. "Tekerlek gücü/torku" güç aktarmanın verebildiği tepe değerdir (çekiş sınırı hariç).

| Paket | 0-100 (s) | Maks. hız (km/h) | Tekerlek gücü (kW) | Tekerlek torku (Nm) | Menzil EPA-benzeri (km) | 120 km/h menzil (km) | Tepe akım | Darboğaz | 0-100: 1. → 20. tekrar (s) | Tekrarlı test tepe sargı / inverter T_j / batarya (°C) | Tur: 1. → 12. (s) | Kütle (kg) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Stok | 7.43 | 157 | 155 | 2684 | 332 | 288 | 459 (2.6C) | Yazılım (güç sınırı) | 7.42 → 8.14 | 161 / 87 / 32.2 | 87.04 → 89.40 | 1806 |
| Yalnız motor (en üst) | 7.53 | 157 | 155 | 2653 | 324 | 284 | 459 (2.6C) | Yazılım (güç sınırı) | 7.53 → 7.53 | 79 / 98 / 32.2 | 86.91 → 87.25 | 1831 |
| Motor + batarya + yazılım | 7.11 | 263 | 214 | 2653 | 424 | 375 | 617 (2.7C) | Inverter (faz akımı) | 7.11 → 7.12 | 86 / 102 / 31.2 | 84.83 → 86.09 | 1901 |
| Tam güç zinciri | 6.04 | 263 | 338 | 4263 | 405 | 364 | 902 (3.9C) | Inverter (faz akımı) | 6.04 → 6.04 | 85 / 75 / 31.4 | 78.51 → 80.66 | 1928 |
| Hafif + aerodinamik (menzil) | 7.32 | 157 | 155 | 2684 | 353 | 314 | 459 (2.6C) | Yazılım (güç sınırı) | 7.32 → 7.33 | 153 / 84 / 32.0 | 86.62 → 88.60 | 1724 |
| Pist paketi | 5.23 | 227 | 257 | 3553 | 216 | 178 | 732 (5.8C) | Motor (güç/gerilim sınırı) | 5.23 → 5.23 | 102 / 77 / 32.6 | 73.70 → 74.38 | 1556 |

- **Stok:** darboğaz yazılım güç sınırı (160 kW motor mili → 155 kW tekerlek). 74 km/h'e kadar lastik çekişi sınırlar. 18. hızlanmada ve pistte 6. turda motor sargısı ısınıp güç düşürür.
- **Yalnız motor (en üst kademe):** tekere giden güç değişmez (155 kW); darboğaz yazılım güç sınırında kalır, sıradaki halkalar inverter (158 kW) ve batarya akımıdır (168 kW). +25 kg yüzünden 0-100 0,10 s kötüleşir. Büyük motor daha serin çalıştığı için ısıl güç düşürme ortadan kalkar.
- **Motor + batarya + yazılım:** güç 214 kW'a çıkar ve darboğaz stok invertere (faz akımı) geçer. 96 km/h'e kadar çekiş sınırlı olduğundan 0-100 yalnız 0,32 s iyileşir.
- **Tam güç zinciri** (ayrıca yüksek akımlı SiC inverter, soğutma, UHP lastik, LSD): 338 kW; 0-100 6,04 s. 116 km/h'e kadar güç yere aktarılamaz (önden çekiş).
- **Hafif + aerodinamik:** menzil 332 → 353 km (+%6), 120 km/h menzili 288 → 314 km (+%9). Aerodinamik otoyolda, hafifletme şehirde ve hızlanmada daha çok kazandırır.
- **Pist paketi:** tur zamanı 87,0 → 73,7 s; ancak menzil 332 → 216 km (−%35, kritik uyarı).

## Bilinen sınırlamalar

- **Menzil mutlak değeri.** Bu veri setinde ölçülen tüketim (UDDS 128, HWY 137 Wh/km) EPA sertifika değerlerinden yüksek; simülasyonun "EPA etiketi benzeri" menzili resmi etiketten %4,1–8,8 düşük çıkıyor. Klima, ısıtma, soğuk hava ve şarj kayıpları modellenmez.
- **Kalibrasyon ve doğrulama aynı veri.** Çapraz doğrulama bunu kısmen ölçer; ama yalnız üç döngü ve tek araç var.
- **Batarya doluyken şarj sınırı yok.** UDDS'de batarya SOC %95,3 ve üstündeyken frenleme akımı batarya yönetimince sınırlanıyor (sınıra dayanmış örneklerde ortalama 27,6 A; döngünün en büyük şarj akımı 36,2 A, oysa US06'da 104,3 A görülüyor); model bu sınırı içermez, bu yüzden UDDS tahmin modunda geri kazanılan enerjiyi fazla bulur (enerji farkı −5,9 %). Sınır yalnız bu döngüde görüldüğü için veriden güvenilir biçimde kurulamıyor ve çapraz doğrulamayla sınanamıyor. Uygulamadaki hazır senaryolar SOC %90'dan başladığı için bu bölgeye girmez. Başlangıç şarjı bu eşiğin üstüne çıkarılırsa Simülasyon ve Kendi Sürüşüm ekranları "Batarya doluyken frenleme kazancı iyimser olabilir" bilgi uyarısını gösterir; eşik kalibrasyonda veriden hesaplanır.
- **Klasik MAPE akım ve torkta büyük kalır.** Ölçümün sıfıra çok yakın olduğu anlar (duruş, 1 s örneklemenin kenarları, frenlemede sıfır geçişi) yüzde hatayı şişirir; bu bir model hatası değildir ve modeli düzeltmek onu küçültmeyebilir (hata analizi turunda bazı satırlarda büyüdü). Eşikli MAPE, MAE ve nRMSE birlikte okunmalıdır.
- **Motor kaybının bakır/demir paylaşımı** veriden kesin ayrılamıyor (tork ve güç terimleri eşdoğrusal). Sargı ısınma hızı ısıl kalibrasyonla sabitlendiği için sıcaklık tahmini bu belirsizlikten az etkilenir; ama motor verim haritasının tam yük bölgesi belirsizdir.
- **Inverter kaybı literatürdendir.** Veri yalnız motor + inverter toplam kaybını verir; SiC/GaN kazancı bu paylaşıma bağlıdır.
- **Soğutma devresi parametreleri zayıf belirlenir:** veride soğutma suyu yalnız ~5 K ısınıyor; inverter sensör direnci arama sınırına dayandı. Pistteki yüksek ısı yüklerinde su sıcaklığı tahmini bu yüzden kabadır.
- **Batarya:** OCV eğrisi yalnız %86–97,5 SOC aralığında veriden; altı genel NMC eğrisi. İç direncin sıcaklığa ve SOC'ye bağımlılığı, yaşlanma ve hücreler arası dengesizlik yok. Batarya ısı modeli ölçümsüzdür.
- **Motor donanım zarfı varsayımdır** (180 kW / 360 Nm): fabrika yazılım sınırının üstünde ölçüm yok. "Yazılım" kademelerinin stok donanımda verdiği kazanç doğrudan bu varsayıma bağlıdır.
- **Diğer motorların kayıp ve ısıl değerleri** stok modelin ölçeklenmiş hâlidir; gerçek bir ünitenin verim haritası değildir.
- **Pist ve çekiş modeli basittir:** nokta-kütle, ideal sürücü, sabit sürtünme katsayısı; lastik sıcaklığı ve aşınması, süspansiyon, alçaltmanın ağırlık merkezine etkisi yok. Tur zamanının mutlak değeri değil, paketler arası farkı anlamlıdır. Tur simülasyonu 4 m adımlıdır; 2 m adımla tur zamanı yaklaşık %1 kısalır.
- **Fren modeli** tek bir ön disk düğümüdür; fade eşikleri varsayımdır.
- **Maksimum hız** yalnız güç, hava direnci, dişli ve sınırlayıcıdan hesaplanır; lastik hız sınıfı ve yüksek hız dengesi yalnız uyarı olarak belirtilir.
- **Kademeler arası uyumluluk** (fiziksel sığma, haberleşme, soğutma bağlantıları) ve maliyet modellenmez.
- **Taban araç tektir:** yalnız Leaf e+. Başka bir araç için kendi verisiyle yeniden kalibrasyon gerekir.

## Geliştirme notları

- Yeni bir kademe eklemek için `src/vehicle/catalog.ts` içine `apply` fonksiyonu ve `source` metniyle bir giriş eklemek yeterlidir; sonuçlar, uyarılar ve 3D paneller aynı `VehicleConfig` nesnesini okuduğu için başka yerde değişiklik gerekmez. `tests/simulate-catalog.test.ts` her kademenin ya bir sonucu değiştirdiğini ya da nedeninin yazıldığını denetler.
- Fizik parametrelerini değiştirdikten sonra `npm run calibrate`, `npm test`, `npm run report`, `npm run analiz` ve `npm run belge` çalıştırın; kalibrasyon dosyası, README hata tablosu ve hata analizi belgesinin koddan yeniden üretilenle aynı olduğu `npm run verify` ile denetlenir.
- Bir model değişikliği, kalibrasyon dışında bırakılan döngüdeki performansa göre değerlendirilir ("bir döngüyü dışarıda bırak"). Yalnız kalibrasyon verisinde iyileşen değişiklik kabul edilmez. Önceki modelle karşılaştırma için `calibrate(cycles, LEGACY_CALIBRATION_OPTIONS)` kullanılabilir.
