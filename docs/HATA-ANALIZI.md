# Hata analizi: büyük yüzde hatalar nereden geliyor?

Bu belge `npm run analiz` ile koddan üretilir (`src/validation/errorAnalysis.ts`); içindeki her sayı güncel kalibrasyon ve Argonne dinamometre verisiyle yeniden hesaplanır. `npm run verify` belgenin güncel olduğunu denetler. "Önceki model", bu analizden önceki kalibrasyonun aynı kodla (`LEGACY_CALIBRATION_OPTIONS`) yeniden üretilmiş hâlidir.

## Özet

| Döngü | Mod | Sinyal | Klasik MAPE | Eşikli MAPE (\|ö\| > aralığın %5'i) | Klasik MAPE toplamında \|ö\| ≤ %5·aralık örneklerinin payı | Bu örneklerin oranı | Ortanca örnek hatası | En büyük pay hangi evreden |
|---|---|---|---|---|---|---|---|---|
| UDDS | Tahmin Modu | Motor torku | %113,1 | %13,7 | %91,6 | %30,3 | %10,4 | duruş (%61,2) |
| UDDS | Tahmin Modu | Batarya akımı | %53,3 | %11,2 | %87,2 | %39,1 | %6,2 | yavaşlama (%60,2) |
| UDDS | Doğrulama Modu | Batarya akımı | %18,3 | %4,0 | %86,8 | %39,1 | %2,9 | yavaşlama (%45,4) |
| HWY | Tahmin Modu | Batarya akımı | %16,0 | %6,8 | %61,6 | %9,2 | %4,7 | yavaşlama (%69,9) |
| US06 | Tahmin Modu | Motor torku | %60,9 | %9,3 | %89,7 | %32,3 | %8,5 | yavaşlama (%42,1) |
| US06 | Tahmin Modu | Batarya akımı | %28,9 | %10,7 | %71,3 | %22,9 | %6,5 | yavaşlama (%71,2) |

- Klasik MAPE'si %15'i geçen her satırda, MAPE toplamının en az %62 kadarı ölçümün aralığın %5'inden küçük olduğu örneklerden gelir: bu anlarda ölçüm birkaç Nm ya da A iken simülasyonun birkaç Nm/A sapması yüzde olarak yüzlerce, binlerce yüzdeye çıkar. Aynı sinyallerin ortanca örnek hatası ve eşikli MAPE çok daha küçüktür.
- Torkta en büyük pay duruştan gelir: duruşta ölçülen tork çoğunlukla tam 0 (MAPE dışı), bir kısmı ±1 Nm içinde gürültü, bir kısmı da kalkışın ya da duruşun 1 saniyelik örneklemenin içine düştüğü kenar örnekleri (bölüm 2). Akımda en büyük pay frenlemeden gelir: frenlemede akım sıfırdan geçer.
- Bunun yanında gerçek model hataları da bulundu ve düzeltildi (bölüm 4): düşük hızda rejenerasyonun gereğinden erken sönümlenmesi ve rejenerasyon payının batarya şarj sınırına dayanmış örneklerle aşağı çekilmesi. Bu düzeltmeler dışarıda bırakılan döngülerde ortalama tork ve akım RMSE'sini düşürdü (bölüm 4.3); klasik MAPE ise bazı satırlarda yükseldi, nedeni bölüm 4.4'te.

## 1. Klasik MAPE'yi hangi örnekler şişiriyor? (ölçümün büyüklüğüne göre)

Örnekler |ölçüm| / ölçüm aralığı oranına göre gruplandı. "MAPE payı", o grubun klasik MAPE toplamındaki payıdır; "grup MAPE" grubun kendi içindeki ortalama yüzde hatasıdır. Ölçümü tam sıfır olan örnekler klasik MAPE'ye zaten girmez (bölme tanımsız).

### UDDS · Tahmin Modu · Motor torku — klasik MAPE %113,1; aralık 259,1 Nm; ölçümü tam sıfır olan örnek: 229

| \|ö\| / aralık | Örnek | Örneklerin oranı | MAPE payı | Grup MAPE | Grup MAE |
|---|---|---|---|---|---|
| 0,0–0,5 % | 62 | %5,4 | %78,8 | %1.662,2 | 2,45 |
| 0,5–1,0 % | 44 | %3,8 | %5,6 | %165,6 | 3,01 |
| 1,0–2,0 % | 54 | %4,7 | %2,8 | %67,3 | 2,52 |
| 2,0–5,0 % | 191 | %16,5 | %4,5 | %30,8 | 2,65 |
| 5,0–10,0 % | 248 | %21,4 | %2,8 | %14,7 | 2,76 |
| 10,0–20,0 % | 274 | %23,7 | %3,5 | %16,8 | 6,46 |
| 20,0–∞ % | 284 | %24,5 | %2,1 | %9,8 | 7,29 |

MAPE toplamındaki pay: en büyük yüzde hatalı %1 örnek → %74,6, en büyük %5 örnek → %82,5. Ortanca örnek hatası %10,4.

### UDDS · Tahmin Modu · Batarya akımı — klasik MAPE %53,3; aralık 151,4 A; ölçümü tam sıfır olan örnek: 9

| \|ö\| / aralık | Örnek | Örneklerin oranı | MAPE payı | Grup MAPE | Grup MAE |
|---|---|---|---|---|---|
| 0,0–0,5 % | 275 | %20,0 | %57,2 | %152,6 | 0,12 |
| 0,5–1,0 % | 76 | %5,5 | %16,5 | %159,4 | 2,17 |
| 1,0–2,0 % | 68 | %4,9 | %9,7 | %104,3 | 2,42 |
| 2,0–5,0 % | 119 | %8,6 | %3,9 | %24,0 | 1,26 |
| 5,0–10,0 % | 213 | %15,5 | %3,6 | %12,5 | 1,38 |
| 10,0–20,0 % | 392 | %28,5 | %7,5 | %14,0 | 3,41 |
| 20,0–∞ % | 234 | %17,0 | %1,6 | %5,1 | 2,18 |

MAPE toplamındaki pay: en büyük yüzde hatalı %1 örnek → %61,4, en büyük %5 örnek → %77,3. Ortanca örnek hatası %6,2.

### UDDS · Doğrulama Modu · Batarya akımı — klasik MAPE %18,3; aralık 151,4 A; ölçümü tam sıfır olan örnek: 9

| \|ö\| / aralık | Örnek | Örneklerin oranı | MAPE payı | Grup MAPE | Grup MAE |
|---|---|---|---|---|---|
| 0,0–0,5 % | 275 | %20,0 | %66,9 | %61,3 | 0,06 |
| 0,5–1,0 % | 76 | %5,5 | %8,1 | %26,9 | 0,33 |
| 1,0–2,0 % | 68 | %4,9 | %6,1 | %22,5 | 0,55 |
| 2,0–5,0 % | 119 | %8,6 | %5,8 | %12,3 | 0,64 |
| 5,0–10,0 % | 213 | %15,5 | %6,1 | %7,3 | 0,79 |
| 10,0–20,0 % | 392 | %28,5 | %5,2 | %3,3 | 0,73 |
| 20,0–∞ % | 234 | %17,0 | %1,8 | %2,0 | 0,85 |

MAPE toplamındaki pay: en büyük yüzde hatalı %1 örnek → %64,6, en büyük %5 örnek → %75,3. Ortanca örnek hatası %2,9.

### HWY · Tahmin Modu · Motor torku — klasik MAPE %11,6; aralık 216,0 Nm; ölçümü tam sıfır olan örnek: 36

| \|ö\| / aralık | Örnek | Örneklerin oranı | MAPE payı | Grup MAPE | Grup MAE |
|---|---|---|---|---|---|
| 0,0–0,5 % | 7 | %1,0 | %21,3 | %258,8 | 1,50 |
| 0,5–1,0 % | 6 | %0,8 | %10,4 | %146,7 | 1,88 |
| 1,0–2,0 % | 17 | %2,3 | %9,9 | %49,4 | 1,59 |
| 2,0–5,0 % | 70 | %9,5 | %11,9 | %14,5 | 1,07 |
| 5,0–10,0 % | 343 | %46,7 | %27,9 | %6,9 | 1,09 |
| 10,0–20,0 % | 245 | %33,4 | %15,6 | %5,4 | 1,61 |
| 20,0–∞ % | 46 | %6,3 | %3,0 | %5,6 | 3,83 |

MAPE toplamındaki pay: en büyük yüzde hatalı %1 örnek → %31,7, en büyük %5 örnek → %50,1. Ortanca örnek hatası %4,6.

### HWY · Tahmin Modu · Batarya akımı — klasik MAPE %16,0; aralık 171,0 A; ölçümü tam sıfır olan örnek: 1

| \|ö\| / aralık | Örnek | Örneklerin oranı | MAPE payı | Grup MAPE | Grup MAE |
|---|---|---|---|---|---|
| 0,0–0,5 % | 10 | %1,3 | %7,3 | %90,1 | 0,31 |
| 0,5–1,0 % | 3 | %0,4 | %2,5 | %103,8 | 1,28 |
| 1,0–2,0 % | 34 | %4,4 | %44,9 | %163,1 | 4,37 |
| 2,0–5,0 % | 24 | %3,1 | %6,8 | %35,2 | 2,11 |
| 5,0–10,0 % | 77 | %10,0 | %9,3 | %14,9 | 1,90 |
| 10,0–20,0 % | 316 | %41,1 | %17,9 | %7,0 | 1,75 |
| 20,0–∞ % | 305 | %39,7 | %11,1 | %4,5 | 2,09 |

MAPE toplamındaki pay: en büyük yüzde hatalı %1 örnek → %31,0, en büyük %5 örnek → %58,7. Ortanca örnek hatası %4,7.

### HWY · Doğrulama Modu · Batarya akımı — klasik MAPE %4,8; aralık 171,0 A; ölçümü tam sıfır olan örnek: 1

| \|ö\| / aralık | Örnek | Örneklerin oranı | MAPE payı | Grup MAPE | Grup MAE |
|---|---|---|---|---|---|
| 0,0–0,5 % | 10 | %1,3 | %12,3 | %45,1 | 0,17 |
| 0,5–1,0 % | 3 | %0,4 | %2,7 | %33,5 | 0,41 |
| 1,0–2,0 % | 34 | %4,4 | %8,1 | %8,7 | 0,23 |
| 2,0–5,0 % | 24 | %3,1 | %9,8 | %14,9 | 0,87 |
| 5,0–10,0 % | 77 | %10,0 | %15,5 | %7,4 | 0,95 |
| 10,0–20,0 % | 316 | %41,1 | %29,2 | %3,4 | 0,87 |
| 20,0–∞ % | 305 | %39,7 | %22,4 | %2,7 | 1,22 |

MAPE toplamındaki pay: en büyük yüzde hatalı %1 örnek → %20,1, en büyük %5 örnek → %36,0. Ortanca örnek hatası %2,8.

### US06 · Tahmin Modu · Motor torku — klasik MAPE %60,9; aralık 429,1 Nm; ölçümü tam sıfır olan örnek: 65

| \|ö\| / aralık | Örnek | Örneklerin oranı | MAPE payı | Grup MAPE | Grup MAE |
|---|---|---|---|---|---|
| 0,0–0,5 % | 31 | %5,4 | %69,6 | %786,7 | 2,70 |
| 0,5–1,0 % | 15 | %2,6 | %4,8 | %111,1 | 3,43 |
| 1,0–2,0 % | 13 | %2,3 | %4,7 | %126,9 | 7,04 |
| 2,0–5,0 % | 127 | %22,1 | %10,6 | %29,4 | 4,22 |
| 5,0–10,0 % | 186 | %32,3 | %5,1 | %9,6 | 2,93 |
| 10,0–20,0 % | 83 | %14,4 | %2,3 | %9,7 | 5,67 |
| 20,0–∞ % | 120 | %20,9 | %2,9 | %8,4 | 11,74 |

MAPE toplamındaki pay: en büyük yüzde hatalı %1 örnek → %62,0, en büyük %5 örnek → %74,0. Ortanca örnek hatası %8,5.

### US06 · Tahmin Modu · Batarya akımı — klasik MAPE %28,9; aralık 361,4 A; ölçümü tam sıfır olan örnek: 2

| \|ö\| / aralık | Örnek | Örneklerin oranı | MAPE payı | Grup MAPE | Grup MAE |
|---|---|---|---|---|---|
| 0,0–0,5 % | 92 | %14,4 | %33,9 | %67,8 | 0,40 |
| 0,5–1,0 % | 13 | %2,0 | %17,7 | %250,7 | 7,19 |
| 1,0–2,0 % | 9 | %1,4 | %8,3 | %169,0 | 8,11 |
| 2,0–5,0 % | 32 | %5,0 | %11,6 | %66,5 | 7,60 |
| 5,0–10,0 % | 85 | %13,3 | %10,7 | %23,3 | 6,57 |
| 10,0–20,0 % | 213 | %33,4 | %11,5 | %9,9 | 5,12 |
| 20,0–∞ % | 194 | %30,4 | %6,5 | %6,1 | 6,58 |

MAPE toplamındaki pay: en büyük yüzde hatalı %1 örnek → %42,7, en büyük %5 örnek → %65,0. Ortanca örnek hatası %6,5.

### US06 · Doğrulama Modu · Batarya akımı — klasik MAPE %6,5; aralık 361,4 A; ölçümü tam sıfır olan örnek: 2

| \|ö\| / aralık | Örnek | Örneklerin oranı | MAPE payı | Grup MAPE | Grup MAE |
|---|---|---|---|---|---|
| 0,0–0,5 % | 92 | %14,4 | %39,5 | %18,0 | 0,14 |
| 0,5–1,0 % | 13 | %2,0 | %4,9 | %15,8 | 0,40 |
| 1,0–2,0 % | 9 | %1,4 | %6,0 | %27,8 | 1,39 |
| 2,0–5,0 % | 32 | %5,0 | %14,4 | %18,8 | 2,33 |
| 5,0–10,0 % | 85 | %13,3 | %11,8 | %5,8 | 1,67 |
| 10,0–20,0 % | 213 | %33,4 | %14,7 | %2,9 | 1,48 |
| 20,0–∞ % | 194 | %30,4 | %8,7 | %1,9 | 1,92 |

MAPE toplamındaki pay: en büyük yüzde hatalı %1 örnek → %32,1, en büyük %5 örnek → %51,9. Ortanca örnek hatası %2,4.

### Eşik seçimi (aralığın %5'i)

Eşik arttıkça MAPE ve hesaba giren (kalan) örneklerin oranı:

| Döngü · mod · sinyal | eşik %0 | eşik %2 | eşik %5 | eşik %10 | eşik %20 |
|---|---|---|---|---|---|
| UDDS · Tahmin Modu · Motor torku | %113,1 (kalan %83) | %16,9 (kalan %72) | %13,7 (kalan %58) | %13,2 (kalan %40) | %9,8 (kalan %20) |
| UDDS · Tahmin Modu · Batarya akımı | %53,3 (kalan %99) | %12,8 (kalan %69) | %11,2 (kalan %61) | %10,7 (kalan %45) | %5,1 (kalan %17) |
| UDDS · Doğrulama Modu · Batarya akımı | %18,3 (kalan %99) | %5,0 (kalan %69) | %4,0 (kalan %61) | %2,8 (kalan %45) | %2,0 (kalan %17) |
| HWY · Tahmin Modu · Motor torku | %11,6 (kalan %95) | %7,1 (kalan %91) | %6,2 (kalan %82) | %5,4 (kalan %38) | %5,6 (kalan %6) |
| HWY · Tahmin Modu · Batarya akımı | %16,0 (kalan %100) | %7,7 (kalan %94) | %6,8 (kalan %91) | %5,8 (kalan %81) | %4,5 (kalan %40) |
| HWY · Doğrulama Modu · Batarya akımı | %4,8 (kalan %100) | %3,9 (kalan %94) | %3,5 (kalan %91) | %3,0 (kalan %81) | %2,7 (kalan %40) |
| US06 · Tahmin Modu · Motor torku | %60,9 (kalan %90) | %14,2 (kalan %81) | %9,3 (kalan %61) | %9,0 (kalan %32) | %8,4 (kalan %19) |
| US06 · Tahmin Modu · Batarya akımı | %28,9 (kalan %100) | %14,1 (kalan %82) | %10,7 (kalan %77) | %8,1 (kalan %64) | %6,1 (kalan %30) |
| US06 · Doğrulama Modu · Batarya akımı | %6,5 (kalan %100) | %4,0 (kalan %82) | %3,0 (kalan %77) | %2,4 (kalan %64) | %1,9 (kalan %30) |

Gerekçe: bölüm 1'deki gruplarda grup MAPE aralığın %5'inin altında hızla büyür, üstünde ise ölçüm büyüdükçe aşağı yukarı sabit kalır; yani bu eşiğin üstünde yüzde hata ölçümün büyüklüğünden bağımsız, anlamlı bir ölçüdür. Eşiği %10'a çıkarmak MAPE'yi az değiştirir ama örnek kaybını büyütür (HWY torku: kalan örnek oranı %5 eşikte %82, %10 eşikte %38; otoyolda tork çoğunlukla aralığın %5–10 bandındadır). Klasik MAPE gizlenmez; eşikli MAPE onun yanında raporlanır.

## 2. Evrelere göre

Evre tanımı (`classifyPhase`): duruş v < 0,1 km/h; v < 10 km/h iken ivme ≥ 0 kalkış, < 0 duruşa yaklaşma; üstünde ivme > 0,1 m/s² hızlanma, < −0,1 m/s² yavaşlama, arası sabit hız. "Ort. ölçüm / sim" evredeki ortalama değerlerdir: sabit hız satırı yol yükü modelinin, yavaşlama ve duruşa yaklaşma satırları rejenerasyon modelinin denetimidir.

Duruştaki ölçülen tork (simülasyon duruşta 0 verir):

| Döngü | Duruş örneği | Tork tam 0 (MAPE dışı) | 0 < \|T\| ≤ 1 Nm (gürültü) | \|T\| > 1 Nm (kalkış/duruş kenarı) |
|---|---|---|---|---|
| UDDS | 251 | 159 | 39 | 53 |
| HWY | 10 | 6 | 1 | 3 |
| US06 | 87 | 52 | 14 | 21 |

### UDDS · Tahmin Modu · Motor torku

| Evre | Örnek | MAPE payı | Evre MAPE | MAE | Ort. ölçüm / sim |
|---|---|---|---|---|---|
| duruş | 251 | %61,2 | %871,1 | 1,30 | 1,33 / 1,59 |
| kalkış (v < 10 km/h) | 43 | %0,2 | %6,2 | 3,93 | 85,96 / 87,30 |
| duruşa yaklaşma (v < 10 km/h) | 74 | %14,9 | %286,3 | 12,40 | -36,73 / -36,34 |
| hızlanma | 411 | %2,2 | %7,1 | 2,81 | 49,79 / 50,45 |
| sabit hız | 285 | %4,9 | %23,0 | 1,64 | 10,62 / 10,71 |
| yavaşlama | 322 | %16,5 | %82,2 | 8,63 | -32,10 / -37,25 |

### UDDS · Tahmin Modu · Batarya akımı

| Evre | Örnek | MAPE payı | Evre MAPE | MAE | Ort. ölçüm / sim |
|---|---|---|---|---|---|
| duruş | 251 | %1,3 | %3,8 | 0,04 | 0,55 / 0,52 |
| kalkış (v < 10 km/h) | 43 | %0,4 | %6,7 | 0,53 | 11,68 / 11,44 |
| duruşa yaklaşma (v < 10 km/h) | 74 | %27,6 | %307,1 | 0,52 | -2,13 / -2,05 |
| hızlanma | 411 | %3,3 | %5,9 | 1,64 | 34,15 / 34,61 |
| sabit hız | 285 | %7,2 | %18,6 | 1,29 | 12,53 / 12,72 |
| yavaşlama | 322 | %60,2 | %137,3 | 4,78 | -12,90 / -16,13 |

### UDDS · Doğrulama Modu · Batarya akımı

| Evre | Örnek | MAPE payı | Evre MAPE | MAE | Ort. ölçüm / sim |
|---|---|---|---|---|---|
| duruş | 251 | %3,1 | %3,1 | 0,03 | 0,55 / 0,54 |
| kalkış (v < 10 km/h) | 43 | %0,9 | %5,1 | 0,39 | 11,68 / 11,29 |
| duruşa yaklaşma (v < 10 km/h) | 74 | %34,3 | %131,0 | 0,24 | -2,13 / -2,25 |
| hızlanma | 411 | %5,1 | %3,1 | 0,84 | 34,15 / 34,31 |
| sabit hız | 285 | %11,2 | %9,9 | 0,76 | 12,53 / 12,79 |
| yavaşlama | 322 | %45,4 | %35,6 | 0,64 | -12,90 / -12,76 |

### HWY · Tahmin Modu · Motor torku

| Evre | Örnek | MAPE payı | Evre MAPE | MAE | Ort. ölçüm / sim |
|---|---|---|---|---|---|
| duruş | 10 | %3,8 | %81,1 | 4,09 | 0,94 / 2,79 |
| kalkış (v < 10 km/h) | 2 | %0,0 | %1,2 | 1,20 | 104,58 / 105,77 |
| duruşa yaklaşma (v < 10 km/h) | 4 | %1,6 | %33,7 | 8,76 | -36,68 / -36,61 |
| hızlanma | 210 | %10,3 | %4,2 | 1,32 | 35,06 / 35,23 |
| sabit hız | 390 | %34,8 | %7,6 | 0,96 | 16,82 / 16,91 |
| yavaşlama | 154 | %49,5 | %33,9 | 2,84 | -10,43 / -10,67 |

### HWY · Tahmin Modu · Batarya akımı

| Evre | Örnek | MAPE payı | Evre MAPE | MAE | Ort. ölçüm / sim |
|---|---|---|---|---|---|
| duruş | 10 | %0,3 | %3,9 | 0,05 | 0,60 / 0,55 |
| kalkış (v < 10 km/h) | 2 | %0,0 | %2,8 | 0,36 | 14,10 / 13,74 |
| duruşa yaklaşma (v < 10 km/h) | 4 | %0,4 | %17,8 | 0,43 | -2,31 / -2,14 |
| hızlanma | 210 | %7,7 | %4,5 | 2,01 | 47,86 / 49,15 |
| sabit hız | 390 | %21,6 | %6,8 | 1,55 | 29,19 / 29,99 |
| yavaşlama | 154 | %69,9 | %56,0 | 3,33 | -5,26 / -5,57 |

### HWY · Doğrulama Modu · Batarya akımı

| Evre | Örnek | MAPE payı | Evre MAPE | MAE | Ort. ölçüm / sim |
|---|---|---|---|---|---|
| duruş | 10 | %3,8 | %13,9 | 0,09 | 0,60 / 0,62 |
| kalkış (v < 10 km/h) | 2 | %0,2 | %4,0 | 0,51 | 14,10 / 13,59 |
| duruşa yaklaşma (v < 10 km/h) | 4 | %1,1 | %14,0 | 0,21 | -2,31 / -2,40 |
| hızlanma | 210 | %15,8 | %2,8 | 1,25 | 47,86 / 49,00 |
| sabit hız | 390 | %36,5 | %3,4 | 0,91 | 29,19 / 29,89 |
| yavaşlama | 154 | %42,5 | %10,1 | 0,84 | -5,26 / -4,84 |

### US06 · Tahmin Modu · Motor torku

| Evre | Örnek | MAPE payı | Evre MAPE | MAE | Ort. ölçüm / sim |
|---|---|---|---|---|---|
| duruş | 87 | %23,9 | %239,7 | 2,42 | 1,59 / 3,13 |
| kalkış (v < 10 km/h) | 8 | %0,9 | %39,9 | 28,08 | 155,40 / 136,11 |
| duruşa yaklaşma (v < 10 km/h) | 15 | %1,7 | %42,7 | 18,95 | -83,77 / -74,76 |
| hızlanma | 184 | %3,6 | %6,9 | 5,05 | 82,47 / 81,97 |
| sabit hız | 168 | %27,7 | %57,8 | 2,81 | 21,76 / 21,85 |
| yavaşlama | 178 | %42,1 | %88,9 | 6,60 | -43,22 / -42,38 |

### US06 · Tahmin Modu · Batarya akımı

| Evre | Örnek | MAPE payı | Evre MAPE | MAE | Ort. ölçüm / sim |
|---|---|---|---|---|---|
| duruş | 87 | %3,8 | %8,0 | 0,08 | 0,61 / 0,57 |
| kalkış (v < 10 km/h) | 8 | %1,9 | %43,4 | 4,37 | 21,93 / 18,39 |
| duruşa yaklaşma (v < 10 km/h) | 15 | %5,3 | %75,3 | 1,05 | -5,96 / -5,76 |
| hızlanma | 184 | %6,4 | %6,4 | 6,04 | 104,32 / 103,56 |
| sabit hız | 168 | %11,5 | %12,6 | 5,19 | 48,46 / 47,76 |
| yavaşlama | 178 | %71,2 | %73,7 | 7,47 | -25,89 / -26,58 |

### US06 · Doğrulama Modu · Batarya akımı

| Evre | Örnek | MAPE payı | Evre MAPE | MAE | Ort. ölçüm / sim |
|---|---|---|---|---|---|
| duruş | 87 | %12,0 | %5,8 | 0,07 | 0,61 / 0,57 |
| kalkış (v < 10 km/h) | 8 | %1,7 | %9,0 | 0,87 | 21,93 / 21,17 |
| duruşa yaklaşma (v < 10 km/h) | 15 | %6,1 | %19,6 | 0,49 | -5,96 / -6,39 |
| hızlanma | 184 | %8,1 | %1,8 | 1,78 | 104,32 / 103,50 |
| sabit hız | 168 | %14,0 | %3,5 | 1,56 | 48,46 / 47,46 |
| yavaşlama | 178 | %58,0 | %13,6 | 1,83 | -25,89 / -26,74 |

## 3. Zaman hizalaması (1 s örnekleme)

Simülasyon çıktısı L saniye kaydırılarak ölçümle karşılaştırıldı (RMSE, sinyal biriminde):

| Döngü · mod · sinyal | L = -3 s | L = -2 s | L = -1 s | L = 0 s | L = +1 s | L = +2 s | L = +3 s |
|---|---|---|---|---|---|---|---|
| UDDS · Tahmin Modu · Motor torku | 33,86 | 25,82 | 15,58 | 7,92 | 17,14 | 27,87 | 36,08 |
| UDDS · Tahmin Modu · Batarya akımı | 16,15 | 12,11 | 7,15 | 3,99 | 8,38 | 13,39 | 17,32 |
| UDDS · Doğrulama Modu · Batarya akımı | 16,23 | 12,42 | 7,37 | 0,87 | 7,74 | 12,58 | 16,28 |
| HWY · Tahmin Modu · Motor torku | 14,39 | 10,33 | 5,45 | 2,54 | 7,14 | 11,96 | 15,84 |
| HWY · Tahmin Modu · Batarya akımı | 15,94 | 11,13 | 5,43 | 2,96 | 8,65 | 13,99 | 18,30 |
| HWY · Doğrulama Modu · Batarya akımı | 17,23 | 12,74 | 7,27 | 1,28 | 7,69 | 13,09 | 17,51 |
| US06 · Tahmin Modu · Motor torku | 60,07 | 45,03 | 25,62 | 9,73 | 28,93 | 48,10 | 62,55 |
| US06 · Tahmin Modu · Batarya akımı | 46,85 | 34,00 | 17,40 | 8,26 | 25,68 | 40,55 | 51,55 |
| US06 · Doğrulama Modu · Batarya akımı | 50,08 | 38,32 | 23,38 | 2,21 | 24,86 | 39,31 | 50,87 |

Her sinyalde en küçük hata L = 0'dadır: tork, akım ve hız kanalları arasında saniye mertebesinde kayma yok. Doğrulama modunda (ölçülen tork girdi) akımın da L = 0'da en küçük olması, akım ve tork kanallarının birbirine göre kaymadığını gösterir.

İvme tanımı: tahrik örneklerinde yol yükü regresyonu, a = (1 − w)·geri fark + w·ileri fark ile (w = 0,5 simülasyondaki merkezi farktır):

| w (ileri fark ağırlığı) | Kuvvet RMSE (N) | Regresyondan çıkan etkin kütle (kg) |
|---|---|---|
| 0,00 | 209,3 | 1.852 |
| 0,25 | 148,9 | 1.936 |
| 0,50 | 115,6 | 1.980 |
| 0,75 | 138,4 | 1.977 |
| 1,00 | 198,7 | 1.928 |

En küçük hata merkezi farktadır (w = 0,5); simülasyonun ivme tanımı veriyle hizalıdır, değiştirilmedi.

## 4. Bulunan ve düzeltilen model hataları

### 4.1 Düşük hızda rejenerasyon gereğinden erken sönümleniyordu

Önceki model rejeneratif torku 2,0 m/s (7,2 km/h) altında hızla orantılı azaltıyordu; bu bir varsayımdı. Frenleme örneklerinde ölçülen tork, gereken fren kuvvetinin tamamı motorla karşılansaydı oluşacak torka (talep) oranlandı (ölçülen / talep):

| Döngü | 0–2 km/h | 2–4 km/h | 4–6 km/h | 6–10 km/h | 10–15 km/h | 15–20 km/h | 20–30 km/h | 30–50 km/h | 50–80 km/h | 80–200 km/h |
|---|---|---|---|---|---|---|---|---|---|---|
| UDDS | 0,78 (n=22) | 0,70 (n=23) | 1,01 (n=11) | 1,08 (n=18) | 1,00 (n=25) | 0,95 (n=22) | 0,82 (n=49) | 0,72 (n=158) | 0,72 (n=29) | 0,71 (n=6) |
| HWY | — | 0,84 (n=2) | 0,87 (n=1) | 1,13 (n=1) | 0,91 (n=1) | 1,05 (n=2) | 1,06 (n=2) | 1,02 (n=8) | 0,90 (n=53) | 0,60 (n=14) |
| US06 | 0,82 (n=2) | 1,25 (n=5) | 0,89 (n=3) | 1,03 (n=5) | 1,16 (n=5) | 0,92 (n=8) | 0,99 (n=8) | 0,94 (n=24) | 0,90 (n=31) | 0,96 (n=49) |

Ölçüm, rejenerasyonun 7,2 km/h altında da sürdüğünü gösteriyor. Sönüm hızı artık veriden seçiliyor (kalibrasyon adım 6): 15 km/h altındaki 124 frenleme örneğinde, her aday için tork RMSE:

| Sönüm hızı (m/s) | 0,25 | 0,50 | 0,75 | 1,00 | 1,25 | 1,50 | 2,00 | 2,50 | 3,00 |
|---|---|---|---|---|---|---|---|---|---|
| Tork RMSE (Nm) | **15,9** | 16,2 | 16,3 | 16,7 | 17,6 | 18,7 | 21,7 | 25,1 | 28,4 |

Seçilen: 0,25 m/s. Not: 1 s örneklemede yaklaşık 1 m/s altındaki adaylar birbirinden zor ayrılır (hata farkı küçük); 2,0 m/s ve üstü açıkça daha kötüdür.

### 4.2 Rejenerasyon payı batarya şarj sınırıyla aşağı çekiliyordu

UDDS, batarya neredeyse doluyken (SOC %97,5) başlar. Bu döngüde frenlemede ölçülen şarj akımı birkaç saniye sabit kalırken tork değişiyor: torku sürücünün fren talebi değil, bataryanın (BMS) şarj akımı sınırı belirliyor. Bu örnekler (`isChargeLimitedSample`: akım ±1 A içinde sabit, tork 2 s içinde %10'dan fazla değişiyor) eskiden fren payı uydurmasına giriyor ve payı aşağı çekiyordu:

| Döngü | SOC başlangıç → son | En büyük şarj akımı (A) | Şarj sınırına dayanmış örnek | Bu örneklerde ort. şarj akımı (A) | Bu örneklerin görüldüğü en düşük SOC | Tahmin modu akım hata kareleri toplamındaki payı | Tek başına pay (bu örnekler dahil → hariç) |
|---|---|---|---|---|---|---|---|
| UDDS | 97,5 → 95,3 | 36,2 | 40 | 27,6 | %95,3 | %59,5 | 0,780 → 0,911 |
| HWY | 95,3 → 92,0 | 81,0 | 2 | 80,1 | %91,9 | %2,1 | 0,929 → 0,929 |
| US06 | 89,9 → 86,2 | 104,3 | 3 | 91,5 | %86,1 | %0,4 | 0,962 → 0,962 |

Düzeltme: bu örnekler pay uydurmasından çıkarıldı (üç döngüyle kalibrasyonda 42 örnek); pay 0,941 oldu. Şarj sınırının kendisi modele eklenmedi: belirgin biçimde yalnız UDDS'de görülüyor; HWY ve US06 bu SOC'ye hiç çıkmıyor. Dolayısıyla "bir döngüyü dışarıda bırak" sınamasıyla doğrulanamaz (UDDS dışarıdayken sınır öğrenilemez, HWY/US06 dışarıdayken etkisi olmaz). Bu yüzden UDDS tahmin modunda simülasyon frenlemede ölçümden fazla enerji geri kazanır; UDDS akım hatasının en büyük kalemi budur (tablodaki pay).

### 4.3 Düzeltmelerin tek tek etkisi (tahmin modu)

Her değişiklik, kalibrasyon dışında bırakılan döngüdeki performansa göre değerlendirildi ("dışarıda": model diğer iki döngüyle kalibre edildi). Doğrulama modu bu değişikliklerden etkilenmez (tork ölçümden gelir).

**Dışarıda bırakılan döngü (asıl ölçüt):**

| Değişiklik | Döngü | Tork MAE / RMSE (Nm) | Tork MAPE klasik / eşikli | Akım MAE / RMSE (A) | Akım MAPE klasik / eşikli | Enerji farkı | Pay | Sönüm (m/s) |
|---|---|---|---|---|---|---|---|---|
| Önceki model | UDDS | 4,54 / 8,63 | %108,7 / %15,4 | 2,14 / 4,19 | %41,9 / %12,9 | −1,37 % | 0,967 | 2,00 |
| Önceki model | HWY | 1,61 / 3,06 | %11,8 / %6,5 | 2,32 / 3,23 | %16,7 / %8,1 | +5,48 % | 0,867 | 2,00 |
| Önceki model | US06 | 6,90 / 13,24 | %61,3 / %12,5 | 6,27 / 9,43 | %28,7 / %12,5 | +1,19 % | 0,822 | 2,00 |
| + sönüm hızı veriden | UDDS | 4,45 / 8,19 | %118,1 / %14,7 | 2,14 / 4,19 | %54,2 / %12,9 | −1,56 % | 0,967 | 0,25 |
| + sönüm hızı veriden | HWY | 1,59 / 2,97 | %11,7 / %6,4 | 2,32 / 3,23 | %16,6 / %8,1 | +5,47 % | 0,867 | 0,25 |
| + sönüm hızı veriden | US06 | 6,63 / 12,14 | %61,3 / %11,8 | 6,27 / 9,43 | %29,0 / %12,5 | +1,16 % | 0,822 | 0,25 |
| + şarj sınırı örnekleri paydan çıkarıldı | UDDS | 4,54 / 8,66 | %108,7 / %15,5 | 2,15 / 4,22 | %42,0 / %12,9 | −1,53 % | 0,971 | 2,00 |
| + şarj sınırı örnekleri paydan çıkarıldı | HWY | 1,53 / 2,83 | %11,6 / %6,2 | 2,26 / 3,13 | %16,8 / %7,8 | +4,78 % | 0,938 | 2,00 |
| + şarj sınırı örnekleri paydan çıkarıldı | US06 | 6,08 / 11,94 | %61,7 / %10,8 | 5,81 / 8,93 | %28,8 / %11,4 | −0,93 % | 0,928 | 2,00 |
| İkisi birlikte (güncel model) | UDDS | 4,46 / 8,23 | %118,2 / %14,7 | 2,15 / 4,22 | %54,4 / %12,9 | −1,72 % | 0,971 | 0,25 |
| İkisi birlikte (güncel model) | HWY | 1,52 / 2,75 | %11,6 / %6,2 | 2,26 / 3,13 | %16,8 / %7,8 | +4,77 % | 0,938 | 0,25 |
| İkisi birlikte (güncel model) | US06 | 5,89 / 11,01 | %61,7 / %10,5 | 5,81 / 8,93 | %29,2 / %11,4 | −0,96 % | 0,928 | 1,00 |

**Kalibrasyon içi (üç döngüyle kalibre):**

| Değişiklik | Döngü | Tork MAE / RMSE (Nm) | Tork MAPE klasik / eşikli | Akım MAE / RMSE (A) | Akım MAPE klasik / eşikli | Enerji farkı | Pay | Sönüm (m/s) |
|---|---|---|---|---|---|---|---|---|
| Önceki model | UDDS | 4,21 / 8,01 | %101,3 / %14,1 | 1,84 / 3,53 | %38,8 / %10,9 | −2,65 % | 0,873 | 2,00 |
| Önceki model | HWY | 1,60 / 3,03 | %11,7 / %6,4 | 2,05 / 3,02 | %15,9 / %7,0 | +3,27 % | 0,873 | 2,00 |
| Önceki model | US06 | 5,88 / 11,56 | %60,4 / %10,7 | 5,52 / 8,46 | %28,2 / %11,3 | +0,17 % | 0,873 | 2,00 |
| + sönüm hızı veriden | UDDS | 4,11 / 7,44 | %111,0 / %13,2 | 1,83 / 3,53 | %49,3 / %10,9 | −2,83 % | 0,873 | 0,25 |
| + sönüm hızı veriden | HWY | 1,58 / 2,94 | %11,7 / %6,4 | 2,05 / 3,02 | %15,8 / %7,0 | +3,26 % | 0,873 | 0,25 |
| + sönüm hızı veriden | US06 | 5,60 / 10,32 | %60,5 / %10,1 | 5,52 / 8,46 | %28,6 / %11,3 | +0,13 % | 0,873 | 0,25 |
| + şarj sınırı örnekleri paydan çıkarıldı | UDDS | 4,27 / 8,34 | %102,5 / %14,4 | 1,92 / 3,98 | %40,9 / %11,2 | −5,73 % | 0,941 | 2,00 |
| + şarj sınırı örnekleri paydan çıkarıldı | HWY | 1,53 / 2,82 | %11,6 / %6,2 | 2,01 / 2,95 | %16,1 / %6,8 | +2,61 % | 0,941 | 2,00 |
| + şarj sınırı örnekleri paydan çıkarıldı | US06 | 5,44 / 10,96 | %60,9 / %9,9 | 5,27 / 8,23 | %28,4 / %10,7 | −1,72 % | 0,941 | 2,00 |
| İkisi birlikte (güncel model) | UDDS | 4,20 / 7,91 | %113,1 / %13,7 | 1,91 / 3,98 | %53,3 / %11,2 | −5,93 % | 0,941 | 0,25 |
| İkisi birlikte (güncel model) | HWY | 1,52 / 2,75 | %11,6 / %6,2 | 2,00 / 2,95 | %16,0 / %6,8 | +2,60 % | 0,941 | 0,25 |
| İkisi birlikte (güncel model) | US06 | 5,15 / 9,68 | %60,9 / %9,3 | 5,27 / 8,22 | %28,9 / %10,7 | −1,76 % | 0,941 | 0,25 |

Dışarıda bırakılan üç döngünün ortalaması (önceki → güncel): tork RMSE 8,31 → 7,33 Nm, akım RMSE 5,62 → 5,43 A, |enerji farkı| %2,68 → %2,49.

Dışarıda bırakılan döngüde önceki modelden kötüleşen ölçüler (hepsi yazılır):
- + sönüm hızı veriden · UDDS: |enerji farkı| %1,37 → %1,56
- + şarj sınırı örnekleri paydan çıkarıldı · UDDS: tork RMSE 8,63 → 8,66, akım RMSE 4,19 → 4,22, |enerji farkı| %1,37 → %1,53
- İkisi birlikte (güncel model) · UDDS: akım RMSE 4,19 → 4,22, |enerji farkı| %1,37 → %1,72

Kalibrasyon içinde UDDS kötüleşiyor (enerji farkı −2,65 % → −5,93 %, akım RMSE 3,53 → 3,98 A): önceki pay, modelde olmayan şarj sınırını UDDS'ye uyacak biçimde gizliyordu. Pay artık sınırdan arındırılmış olduğu için UDDS'de bu eksiklik açıkça görünüyor; dışarıda bırakılan HWY ve US06'daki iyileşme, bunun aşırı uydurmayı azalttığını gösteriyor.

### 4.4 Klasik MAPE neden bazı satırlarda yükseldi?

Düşük hız rejenerasyonu düzeltildiğinde simülasyon duruşa yaklaşırken artık ölçüm gibi fren torku üretiyor. Ama son saniyelerde ölçülen tork ve akım sıfıra çok yakın; orada küçük bir mutlak fark bile yüzde olarak çok büyür. Rejenerasyonun etkilediği iki evre (tahmin modu, önceki → güncel):

| Döngü | Sinyal | Evre | Örnek | Ort. ölçüm / sim (önceki → güncel) | MAE | Evre klasik MAPE |
|---|---|---|---|---|---|---|
| UDDS | Motor torku | duruşa yaklaşma (v < 10 km/h) | 74 | -36,73 / -23,47 → -36,34 | 15,21 → 12,40 | %103,3 → %286,3 |
| UDDS | Motor torku | yavaşlama | 322 | -32,10 / -34,54 → -37,25 | 8,05 → 8,63 | %77,8 → %82,2 |
| UDDS | Batarya akımı | duruşa yaklaşma (v < 10 km/h) | 74 | -2,13 / -1,52 → -2,05 | 0,71 → 0,52 | %55,0 → %307,1 |
| UDDS | Batarya akımı | yavaşlama | 322 | -12,90 / -14,85 → -16,13 | 4,39 → 4,78 | %127,0 → %137,3 |
| HWY | Motor torku | duruşa yaklaşma (v < 10 km/h) | 4 | -36,68 / -23,86 → -36,61 | 12,83 → 8,76 | %37,9 → %33,7 |
| HWY | Motor torku | yavaşlama | 154 | -10,43 / -9,71 → -10,67 | 3,13 → 2,84 | %34,6 → %33,9 |
| HWY | Batarya akımı | duruşa yaklaşma (v < 10 km/h) | 4 | -2,31 / -1,56 → -2,14 | 0,74 → 0,43 | %40,6 → %17,8 |
| HWY | Batarya akımı | yavaşlama | 154 | -5,26 / -4,69 → -5,57 | 3,57 → 3,33 | %55,0 → %56,0 |
| US06 | Motor torku | duruşa yaklaşma (v < 10 km/h) | 15 | -83,77 / -51,63 → -74,76 | 33,46 → 18,95 | %41,8 → %42,7 |
| US06 | Motor torku | yavaşlama | 178 | -43,22 / -39,32 → -42,38 | 7,99 → 6,60 | %87,2 → %88,9 |
| US06 | Batarya akımı | duruşa yaklaşma (v < 10 km/h) | 15 | -5,96 / -4,81 → -5,76 | 1,29 → 1,05 | %48,2 → %75,3 |
| US06 | Batarya akımı | yavaşlama | 178 | -25,89 / -24,25 → -26,58 | 8,37 → 7,47 | %73,0 → %73,7 |

Mutlak hata (MAE) düşerken klasik MAPE'nin yükseldiği satırlar:
- UDDS motor torku, duruşa yaklaşma (v < 10 km/h): MAE 15,21 → 12,40, klasik MAPE %103,3 → %286,3
- UDDS batarya akımı, duruşa yaklaşma (v < 10 km/h): MAE 0,71 → 0,52, klasik MAPE %55,0 → %307,1
- HWY batarya akımı, yavaşlama: MAE 3,57 → 3,33, klasik MAPE %55,0 → %56,0
- US06 motor torku, duruşa yaklaşma (v < 10 km/h): MAE 33,46 → 18,95, klasik MAPE %41,8 → %42,7
- US06 motor torku, yavaşlama: MAE 7,99 → 6,60, klasik MAPE %87,2 → %88,9
- US06 batarya akımı, duruşa yaklaşma (v < 10 km/h): MAE 1,29 → 1,05, klasik MAPE %48,2 → %75,3
- US06 batarya akımı, yavaşlama: MAE 8,37 → 7,47, klasik MAPE %73,0 → %73,7

Bu, klasik MAPE'nin model kalitesi için yanıltıcı olabileceğinin doğrudan örneğidir: model ölçüme yaklaşırken ölçü kötüleşiyor. Bu yüzden karar MAE, RMSE, eşikli MAPE ve dışarıda bırakılan döngüye göre verildi.

## 5. Denenen ama kabul edilmeyen değişiklik: kayıp modeline ω² (girdap akımı) terimi

Doğrulama modunda (tork ölçümden) batarya gücü sapması, motor devrine göre:

| Döngü | 0–50 rpm | 50–2000 rpm | 2000–4000 rpm | 4000–6000 rpm | 6000–7500 rpm | 7500–∞ rpm |
|---|---|---|---|---|---|---|
| UDDS | −5 W (n=252) | −20 W (n=338) | +81 W (n=679) | +135 W (n=84) | +39 W (n=33) | — |
| HWY | +8 W (n=10) | −52 W (n=15) | +272 W (n=51) | +349 W (n=456) | +227 W (n=238) | — |
| US06 | −15 W (n=87) | −52 W (n=63) | −39 W (n=62) | +219 W (n=84) | −305 W (n=228) | −1.098 W (n=116) |

Sapma devirle değişiyor ama aynı devir bandında döngüden döngüye de farklı; en yüksek devir bandına yalnız US06 çıkıyor. Fizikte demir kaybının girdap akımı kısmı devrin karesiyle artar; bu terim kayıp regresyonuna (kalibrasyon adım 4) eklenip "bir döngüyü dışarıda bırak" ile sınandı (dışarıdaki döngünün kayıp enerjisi, diğer ikisinden kalibre edilen modelle):

| Model | Dışarıda | Ölçülen kayıp (Wh) | Tahmin (Wh) | Fark (Wh) | RMSE (W) | ki | ke (ω²) |
|---|---|---|---|---|---|---|---|
| güncel (ω² yok) | UDDS | 219,1 | 237,7 | +18,6 | 349 | 1,57 | — |
| güncel (ω² yok) | HWY | 209,0 | 318,6 | +109,7 | 655 | 1,98 | — |
| güncel (ω² yok) | US06 | 341,0 | 247,1 | −93,9 | 1.054 | 1,38 | — |
| ω² terimi ile | UDDS | 219,1 | 178,5 | −40,6 | 360 | 0,00 | 2,68e-3 |
| ω² terimi ile | HWY | 209,0 | 299,8 | +90,9 | 593 | 0,17 | 2,88e-3 |
| ω² terimi ile | US06 | 341,0 | 248,3 | −92,6 | 1.047 | 1,35 | 6,53e-5 |

Dışarıdaki döngülerde toplam |fark|: güncel 222,2 Wh, ω² ile 224,1 Wh. US06 dışarıdayken ω² katsayısı 6,53e-5 çıkıyor (US06 içerdeyken 2,68e-3 ve 2,88e-3): yüksek devir verisi yalnız US06'da olduğundan, düzeltmenin en çok gerektiği döngüde terim öğrenilemiyor; US06 içerdeyken ise doğrusal demir kaybı terimini (ki) küçültüp UDDS'nin düşük hız kaybını bozuyor. Dışarıda bırakılan döngüde iyileştirme göstermediği için modele alınmadı.

## 6. Sıcaklıklar: sensör çözünürlüğü

Sıcaklık ölçümü çözünürlüğün katlarına yuvarlanmış geliyor. Yalnız yuvarlamanın getirdiği hata çözünürlük/√12'dir; ölçüm aralığı dar olduğunda bu taban nRMSE'yi tek başına büyütür. Mükemmel bir model bile tablodaki tabanın altına inemez:

| Döngü | Sinyal | Çözünürlük (°C) | Çözünürlük katı olan değerler | Ölçüm aralığı (°C) | Taban nRMSE | Simülasyon nRMSE (doğrulama modu) | Simülasyon MAE (°C) |
|---|---|---|---|---|---|---|---|
| UDDS | Motor sıcaklığı | 1,0 | %99 | 15,0 | %1,9 | %3,3 | 0,39 |
| UDDS | Inverter sıcaklığı | 1,0 | %99 | 5,0 | %5,8 | %12,4 | 0,52 |
| HWY | Motor sıcaklığı | 1,0 | %99 | 8,0 | %3,6 | %8,8 | 0,57 |
| HWY | Inverter sıcaklığı | 1,0 | %100 | 2,0 | %14,4 | %23,1 | 0,40 |
| US06 | Motor sıcaklığı | 1,0 | %98 | 28,0 | %1,0 | %3,5 | 0,76 |
| US06 | Inverter sıcaklığı | 1,0 | %100 | 5,0 | %5,8 | %15,6 | 0,53 |

Inverter sıcaklığında nRMSE büyük görünür çünkü aralık birkaç °C'dir; mutlak hata (MAE) en çok 0,53 °C. Bu sinyallerde MAE'ye bakılmalıdır.

## 7. Kalan hatalar

- **UDDS tahmin modu, frenleme:** batarya şarj sınırı (UDDS'de SOC %95,3 ve üstünde görülüyor) modelde yok; bölüm 4.2.
- **Duruş ve 1 s kenarları:** ölçülen tork duruşta ±1 Nm içinde oynar, simülasyon 0 verir; kalkış ve duruş bir saniyenin içine düştüğünde tek örnekte büyük yüzde hata çıkar. Bunlar model hatası değil, ölçüm çözünürlüğü ve örnekleme sonucudur; klasik MAPE'yi şişirmeye devam ederler.
- **Kayıp modelinin devre bağlı kalıntısı:** ω² terimiyle düzeltilemedi (bölüm 5); daha geniş hız aralığında ölçüm gerekir.
- **Isıl parametreler:** soğutma suyu HWY ve US06'da neredeyse hiç ısınmadığı için su devresi parametreleri zayıf belirlenir; UDDS kalibrasyon dışındayken sıcaklık hatası artar (README çapraz doğrulama tablosu).

