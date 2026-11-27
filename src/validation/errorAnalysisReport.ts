/**
 * `docs/HATA-ANALIZI.md` metnini üretir (`npm run analiz` yazar, `npm run verify` güncelliğini denetler).
 * Belgedeki her sayı `buildErrorAnalysis` çıktısından gelir; metindeki yargılar da (ör. "en küçük hata
 * gecikme 0'da") sayılardan hesaplanarak seçilir.
 */
import { MAPE_THRESHOLD_FRACTION } from '../physics/metrics';
import { LEGACY_REGEN_FADE_MPS, REGEN_FADE_FIT_MAX_MPS } from './calibrate';
import { ABLATION_VARIANTS, mapeShareBelow, type ErrorAnalysis, type PhaseRow, type SignalMagnitude } from './errorAnalysis';
import { MODE_LABELS, type CycleValidation } from './leafValidation';

function num(x: number | null | undefined, d = 1): string {
  if (x == null || !Number.isFinite(x)) return '—';
  return x.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
}
const pct = (x: number | null | undefined, d = 1): string => (x == null || !Number.isFinite(x) ? '—' : `%${num(x, d)}`);
const signed = (x: number, d = 2): string => `${x >= 0 ? '+' : '−'}${num(Math.abs(x), d)}`;
/** Tablo hücresinde mutlak değer çizgileri (markdown tablosunu bozmasın diye kaçışlı). */
const ABS_O = '\\|ö\\|';

export function renderErrorAnalysisMarkdown(a: ErrorAnalysis, validations: CycleValidation[]): string {
  const out: string[] = [];
  const p = (...lines: string[]): void => {
    out.push(...lines, '');
  };
  const table = (head: string[], rows: string[][]): void => {
    out.push(`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`), '');
  };
  const thrPct = MAPE_THRESHOLD_FRACTION * 100;
  const sigOf = (cycle: string, mode: 'tahmin' | 'dogrulama', s: 'torque' | 'current'): SignalMagnitude =>
    a.signals.find((x) => x.cycleType === cycle && x.mode === mode && x.signal === s)!;
  const valOf = (cycle: string, mode: 'tahmin' | 'dogrulama') => validations.find((v) => v.cycleType === cycle && v.mode === mode)!;
  const shareBelow = (s: SignalMagnitude) => {
    const v = valOf(s.cycleType, s.mode);
    const meas = s.signal === 'torque' ? v.measured.torqueNm : v.measured.currentA;
    const sim = s.signal === 'torque' ? v.sim.motorTorqueNm : v.sim.battCurrentA;
    return mapeShareBelow(meas, sim, MAPE_THRESHOLD_FRACTION);
  };
  const tag = (s: { cycleType: string; mode: 'tahmin' | 'dogrulama'; label: string }) => `${s.cycleType} · ${MODE_LABELS[s.mode]} · ${s.label}`;
  const topPhase = (rows: PhaseRow[]) => rows.reduce((b, r) => (r.mapeSharePct > b.mapeSharePct ? r : b));
  const udds = a.chargeLimit.find((c) => c.cycleType === 'UDDS')!;

  p('# Hata analizi: büyük yüzde hatalar nereden geliyor?');
  p(
    'Bu belge `npm run analiz` ile koddan üretilir (`src/validation/errorAnalysis.ts`); içindeki her sayı güncel kalibrasyon ve ' +
      'Argonne dinamometre verisiyle yeniden hesaplanır. `npm run verify` belgenin güncel olduğunu denetler. ' +
      '"Önceki model", bu analizden önceki kalibrasyonun aynı kodla (`LEGACY_CALIBRATION_OPTIONS`) yeniden üretilmiş hâlidir.',
  );

  // ---------------------------------------------------------------------
  p('## Özet');
  const big = a.signals.filter((s) => (s.analysis.mapePct ?? 0) > 15);
  const bigShares = big.map((s) => shareBelow(s).sharePct);
  table(
    ['Döngü', 'Mod', 'Sinyal', 'Klasik MAPE', `Eşikli MAPE (${ABS_O} > aralığın %${num(thrPct, 0)}'i)`, `Klasik MAPE toplamında ${ABS_O} ≤ %${num(thrPct, 0)}·aralık örneklerinin payı`, 'Bu örneklerin oranı', 'Ortanca örnek hatası', 'En büyük pay hangi evreden'],
    big.map((s) => {
      const b = shareBelow(s);
      const thr = s.sweep.find((x) => x.fraction === MAPE_THRESHOLD_FRACTION)!;
      const tp = topPhase(s.phases);
      return [s.cycleType, MODE_LABELS[s.mode], s.label, pct(s.analysis.mapePct), pct(thr.mapePct), pct(b.sharePct), pct(b.samplePct), pct(s.analysis.medianApePct), `${tp.phase} (${pct(tp.mapeSharePct)})`];
    }),
  );
  p(
    `- Klasik MAPE'si %15'i geçen her satırda, MAPE toplamının en az ${pct(Math.min(...bigShares), 0)} kadarı ölçümün aralığın %${num(thrPct, 0)}'inden küçük olduğu örneklerden gelir: ` +
      'bu anlarda ölçüm birkaç Nm ya da A iken simülasyonun birkaç Nm/A sapması yüzde olarak yüzlerce, binlerce yüzdeye çıkar. Aynı sinyallerin ortanca örnek hatası ve eşikli MAPE çok daha küçüktür.',
    '- Torkta en büyük pay duruştan gelir: duruşta ölçülen tork çoğunlukla tam 0 (MAPE dışı), bir kısmı ±1 Nm içinde gürültü, bir kısmı da kalkışın ya da duruşun 1 saniyelik örneklemenin içine düştüğü kenar örnekleri (bölüm 2). ' +
      'Akımda en büyük pay frenlemeden gelir: frenlemede akım sıfırdan geçer.',
    '- Bunun yanında gerçek model hataları da bulundu ve düzeltildi (bölüm 4): düşük hızda rejenerasyonun gereğinden erken sönümlenmesi ve rejenerasyon payının batarya şarj sınırına dayanmış örneklerle aşağı çekilmesi. ' +
      'Bu düzeltmeler dışarıda bırakılan döngülerde ortalama tork ve akım RMSE\'sini düşürdü (bölüm 4.3); klasik MAPE ise bazı satırlarda yükseldi, nedeni bölüm 4.4\'te.',
  );

  // ---------------------------------------------------------------------
  p("## 1. Klasik MAPE'yi hangi örnekler şişiriyor? (ölçümün büyüklüğüne göre)");
  p(
    'Örnekler |ölçüm| / ölçüm aralığı oranına göre gruplandı. "MAPE payı", o grubun klasik MAPE toplamındaki payıdır; "grup MAPE" grubun kendi içindeki ortalama yüzde hatasıdır. ' +
      "Ölçümü tam sıfır olan örnekler klasik MAPE'ye zaten girmez (bölme tanımsız).",
  );
  for (const s of a.signals) {
    const an = s.analysis;
    p(`### ${tag(s)} — klasik MAPE ${pct(an.mapePct)}; aralık ${num(an.range, 1)} ${s.signal === 'torque' ? 'Nm' : 'A'}; ölçümü tam sıfır olan örnek: ${an.zeros}`);
    table(
      [`${ABS_O} / aralık`, 'Örnek', 'Örneklerin oranı', 'MAPE payı', 'Grup MAPE', 'Grup MAE'],
      an.bins.map((b) => [`${num(b.loPct, 1)}–${Number.isFinite(b.hiPct) ? num(b.hiPct, 1) : '∞'} %`, String(b.n), pct(b.samplePct), pct(b.mapeSharePct), pct(b.binMapePct), num(b.mae, 2)]),
    );
    p(`MAPE toplamındaki pay: en büyük yüzde hatalı %1 örnek → ${pct(an.top1SharePct)}, en büyük %5 örnek → ${pct(an.top5SharePct)}. Ortanca örnek hatası ${pct(an.medianApePct)}.`);
  }

  p(`### Eşik seçimi (aralığın %${num(thrPct, 0)}'i)`);
  p('Eşik arttıkça MAPE ve hesaba giren (kalan) örneklerin oranı:');
  const fr = a.signals[0].sweep.map((x) => x.fraction);
  table(
    ['Döngü · mod · sinyal', ...fr.map((e) => `eşik %${num(e * 100, 0)}`)],
    a.signals.map((s) => [tag(s), ...s.sweep.map((x) => `${pct(x.mapePct)} (kalan %${num(x.keptPct, 0)})`)]),
  );
  const hwyT = sigOf('HWY', 'tahmin', 'torque').sweep;
  p(
    `Gerekçe: bölüm 1'deki gruplarda grup MAPE aralığın %${num(thrPct, 0)}'inin altında hızla büyür, üstünde ise ölçüm büyüdükçe aşağı yukarı sabit kalır; yani ` +
      `bu eşiğin üstünde yüzde hata ölçümün büyüklüğünden bağımsız, anlamlı bir ölçüdür. Eşiği %10'a çıkarmak MAPE'yi az değiştirir ama örnek kaybını büyütür ` +
      `(HWY torku: kalan örnek oranı %${num(thrPct, 0)} eşikte ${pct(hwyT.find((x) => x.fraction === MAPE_THRESHOLD_FRACTION)!.keptPct, 0)}, %10 eşikte ${pct(hwyT.find((x) => x.fraction === 0.1)!.keptPct, 0)}; otoyolda tork çoğunlukla aralığın %5–10 bandındadır). ` +
      'Klasik MAPE gizlenmez; eşikli MAPE onun yanında raporlanır.',
  );

  // ---------------------------------------------------------------------
  p('## 2. Evrelere göre');
  p(
    'Evre tanımı (`classifyPhase`): duruş v < 0,1 km/h; v < 10 km/h iken ivme ≥ 0 kalkış, < 0 duruşa yaklaşma; üstünde ivme > 0,1 m/s² hızlanma, < −0,1 m/s² yavaşlama, arası sabit hız. ' +
      '"Ort. ölçüm / sim" evredeki ortalama değerlerdir: sabit hız satırı yol yükü modelinin, yavaşlama ve duruşa yaklaşma satırları rejenerasyon modelinin denetimidir.',
  );
  p('Duruştaki ölçülen tork (simülasyon duruşta 0 verir):');
  table(
    ['Döngü', 'Duruş örneği', 'Tork tam 0 (MAPE dışı)', `0 < ${'\\|T\\|'} ≤ 1 Nm (gürültü)`, `${'\\|T\\|'} > 1 Nm (kalkış/duruş kenarı)`],
    a.stops.map((s) => [s.cycleType, String(s.stops), String(s.exactZero), String(s.small), String(s.edge)]),
  );
  for (const s of a.signals) {
    p(`### ${tag(s)}`);
    table(
      ['Evre', 'Örnek', 'MAPE payı', 'Evre MAPE', 'MAE', 'Ort. ölçüm / sim'],
      s.phases.map((r) => [r.phase, String(r.n), pct(r.mapeSharePct), pct(r.phaseMapePct), num(r.mae, 2), `${num(r.meanMeasured, 2)} / ${num(r.meanSim, 2)}`]),
    );
  }

  // ---------------------------------------------------------------------
  p('## 3. Zaman hizalaması (1 s örnekleme)');
  p('Simülasyon çıktısı L saniye kaydırılarak ölçümle karşılaştırıldı (RMSE, sinyal biriminde):');
  const lags = a.signals[0].lag.map((x) => x.lagS);
  table(
    ['Döngü · mod · sinyal', ...lags.map((L) => `L = ${L > 0 ? '+' : ''}${L} s`)],
    a.signals.map((s) => [tag(s), ...s.lag.map((x) => num(x.rmse, 2))]),
  );
  const allZero = a.signals.every((s) => s.lag.reduce((b, x) => (x.rmse < b.rmse ? x : b)).lagS === 0);
  p(
    allZero
      ? "Her sinyalde en küçük hata L = 0'dadır: tork, akım ve hız kanalları arasında saniye mertebesinde kayma yok. Doğrulama modunda (ölçülen tork girdi) akımın da L = 0'da en küçük olması, akım ve tork kanallarının birbirine göre kaymadığını gösterir."
      : "Bazı sinyallerde en küçük hata L ≠ 0'dadır; tabloya bakın.",
  );
  p('İvme tanımı: tahrik örneklerinde yol yükü regresyonu, a = (1 − w)·geri fark + w·ileri fark ile (w = 0,5 simülasyondaki merkezi farktır):');
  table(
    ['w (ileri fark ağırlığı)', 'Kuvvet RMSE (N)', 'Regresyondan çıkan etkin kütle (kg)'],
    a.accel.map((r) => [num(r.forwardWeight, 2), num(r.rmseN, 1), num(r.massKg, 0)]),
  );
  const bestW = a.accel.reduce((b, x) => (x.rmseN < b.rmseN ? x : b));
  p(
    bestW.forwardWeight === 0.5
      ? 'En küçük hata merkezi farktadır (w = 0,5); simülasyonun ivme tanımı veriyle hizalıdır, değiştirilmedi.'
      : `En küçük hata w = ${num(bestW.forwardWeight, 2)} değerinde.`,
  );

  // ---------------------------------------------------------------------
  p('## 4. Bulunan ve düzeltilen model hataları');
  p('### 4.1 Düşük hızda rejenerasyon gereğinden erken sönümleniyordu');
  p(
    `Önceki model rejeneratif torku ${num(LEGACY_REGEN_FADE_MPS, 1)} m/s (${num(LEGACY_REGEN_FADE_MPS * 3.6, 1)} km/h) altında hızla orantılı azaltıyordu; bu bir varsayımdı. ` +
      'Frenleme örneklerinde ölçülen tork, gereken fren kuvvetinin tamamı motorla karşılansaydı oluşacak torka (talep) oranlandı (ölçülen / talep):',
  );
  const bandKeys = Array.from(new Set(a.regenBands.flatMap((r) => r.bands.map((b) => `${b.loKph}–${b.hiKph}`))));
  table(
    ['Döngü', ...bandKeys.map((k) => `${k} km/h`)],
    a.regenBands.map((r) => [
      r.cycleType,
      ...bandKeys.map((k) => {
        const b = r.bands.find((x) => `${x.loKph}–${x.hiKph}` === k);
        return b ? `${num(b.ratio, 2)} (n=${b.n})` : '—';
      }),
    ]),
  );
  p(
    `Ölçüm, rejenerasyonun ${num(LEGACY_REGEN_FADE_MPS * 3.6, 1)} km/h altında da sürdüğünü gösteriyor. Sönüm hızı artık veriden seçiliyor (kalibrasyon adım 6): ` +
      `${num(REGEN_FADE_FIT_MAX_MPS * 3.6, 0)} km/h altındaki ${a.fadeSamples} frenleme örneğinde, her aday için tork RMSE:`,
  );
  table(
    ['Sönüm hızı (m/s)', ...a.fadeScan.map((x) => num(x.speedMps, 2))],
    [['Tork RMSE (Nm)', ...a.fadeScan.map((x) => (x.speedMps === a.fadeSpeedMps ? `**${num(x.rmseNm, 1)}**` : num(x.rmseNm, 1)))]],
  );
  p(
    `Seçilen: ${num(a.fadeSpeedMps, 2)} m/s. Not: 1 s örneklemede yaklaşık 1 m/s altındaki adaylar birbirinden zor ayrılır (hata farkı küçük); ` +
      `${num(LEGACY_REGEN_FADE_MPS, 1)} m/s ve üstü açıkça daha kötüdür.`,
  );

  p('### 4.2 Rejenerasyon payı batarya şarj sınırıyla aşağı çekiliyordu');
  p(
    `UDDS, batarya neredeyse doluyken (SOC %${num(udds.socStartPct, 1)}) başlar. Bu döngüde frenlemede ölçülen şarj akımı birkaç saniye sabit kalırken tork değişiyor: ` +
      'torku sürücünün fren talebi değil, bataryanın (BMS) şarj akımı sınırı belirliyor. Bu örnekler (`isChargeLimitedSample`: akım ±1 A içinde sabit, tork 2 s içinde %10\'dan fazla değişiyor) ' +
      'eskiden fren payı uydurmasına giriyor ve payı aşağı çekiyordu:',
  );
  table(
    ['Döngü', 'SOC başlangıç → son', 'En büyük şarj akımı (A)', 'Şarj sınırına dayanmış örnek', 'Bu örneklerde ort. şarj akımı (A)', 'Bu örneklerin görüldüğü en düşük SOC', 'Tahmin modu akım hata kareleri toplamındaki payı', 'Tek başına pay (bu örnekler dahil → hariç)'],
    a.chargeLimit.map((c) => [
      c.cycleType,
      `${num(c.socStartPct, 1)} → ${num(c.socEndPct, 1)}`,
      num(c.maxChargeA, 1),
      String(c.limitedSamples),
      num(c.limitedMeanA, 1),
      pct(c.limitedMinSocPct),
      pct(c.sseSharePct),
      `${num(c.shareWith, 3)} → ${num(c.shareWithout, 3)}`,
    ]),
  );
  p(
    `Düzeltme: bu örnekler pay uydurmasından çıkarıldı (üç döngüyle kalibrasyonda ${a.chargeLimitedExcluded} örnek); pay ${num(a.share, 3)} oldu. ` +
      "Şarj sınırının kendisi modele eklenmedi: belirgin biçimde yalnız UDDS'de görülüyor; HWY ve US06 bu SOC'ye hiç çıkmıyor. Dolayısıyla \"bir döngüyü dışarıda bırak\" sınamasıyla doğrulanamaz " +
      '(UDDS dışarıdayken sınır öğrenilemez, HWY/US06 dışarıdayken etkisi olmaz). Bu yüzden UDDS tahmin modunda simülasyon frenlemede ölçümden fazla enerji geri kazanır; UDDS akım hatasının en büyük kalemi budur (tablodaki pay).',
  );

  p('### 4.3 Düzeltmelerin tek tek etkisi (tahmin modu)');
  p(
    'Her değişiklik, kalibrasyon dışında bırakılan döngüdeki performansa göre değerlendirildi ("dışarıda": model diğer iki döngüyle kalibre edildi). ' +
      'Doğrulama modu bu değişikliklerden etkilenmez (tork ölçümden gelir).',
  );
  const variantLabel = (k: string) => ABLATION_VARIANTS.find((v) => v.key === k)!.label;
  for (const setting of ['loo', 'ic'] as const) {
    p(setting === 'loo' ? '**Dışarıda bırakılan döngü (asıl ölçüt):**' : '**Kalibrasyon içi (üç döngüyle kalibre):**');
    table(
      ['Değişiklik', 'Döngü', 'Tork MAE / RMSE (Nm)', 'Tork MAPE klasik / eşikli', 'Akım MAE / RMSE (A)', 'Akım MAPE klasik / eşikli', 'Enerji farkı', 'Pay', 'Sönüm (m/s)'],
      a.ablation
        .filter((r) => r.setting === setting)
        .map((r) => [
          variantLabel(r.variant),
          r.cycleType,
          `${num(r.torqueMae, 2)} / ${num(r.torqueRmse, 2)}`,
          `${pct(r.torqueMapePct)} / ${pct(r.torqueMapeThrPct)}`,
          `${num(r.currentMae, 2)} / ${num(r.currentRmse, 2)}`,
          `${pct(r.currentMapePct)} / ${pct(r.currentMapeThrPct)}`,
          `${signed(r.energyDiffPct)} %`,
          num(r.share, 3),
          num(r.fadeSpeedMps, 2),
        ]),
    );
  }
  const rowsOf = (variant: string, setting: 'ic' | 'loo') => a.ablation.filter((r) => r.variant === variant && r.setting === setting);
  const mean = (rows: typeof a.ablation, f: (r: (typeof a.ablation)[number]) => number) => rows.reduce((s, r) => s + f(r), 0) / rows.length;
  const L0 = rowsOf('legacy', 'loo');
  const L1 = rowsOf('both', 'loo');
  p(
    `Dışarıda bırakılan üç döngünün ortalaması (önceki → güncel): tork RMSE ${num(mean(L0, (r) => r.torqueRmse), 2)} → ${num(mean(L1, (r) => r.torqueRmse), 2)} Nm, ` +
      `akım RMSE ${num(mean(L0, (r) => r.currentRmse), 2)} → ${num(mean(L1, (r) => r.currentRmse), 2)} A, ` +
      `|enerji farkı| %${num(mean(L0, (r) => Math.abs(r.energyDiffPct)), 2)} → %${num(mean(L1, (r) => Math.abs(r.energyDiffPct)), 2)}.`,
  );
  const worse: string[] = [];
  for (const variant of ['fade', 'share', 'both']) {
    for (const r of rowsOf(variant, 'loo')) {
      const b = L0.find((x) => x.cycleType === r.cycleType)!;
      const items: string[] = [];
      if (r.torqueRmse > b.torqueRmse + 1e-9) items.push(`tork RMSE ${num(b.torqueRmse, 2)} → ${num(r.torqueRmse, 2)}`);
      if (r.currentRmse > b.currentRmse + 1e-9) items.push(`akım RMSE ${num(b.currentRmse, 2)} → ${num(r.currentRmse, 2)}`);
      if (Math.abs(r.energyDiffPct) > Math.abs(b.energyDiffPct) + 1e-9) items.push(`|enerji farkı| %${num(Math.abs(b.energyDiffPct), 2)} → %${num(Math.abs(r.energyDiffPct), 2)}`);
      if (items.length) worse.push(`${variantLabel(variant)} · ${r.cycleType}: ${items.join(', ')}`);
    }
  }
  if (worse.length) p('Dışarıda bırakılan döngüde önceki modelden kötüleşen ölçüler (hepsi yazılır):', ...worse.map((w) => `- ${w}`));
  const icUdds0 = rowsOf('legacy', 'ic').find((r) => r.cycleType === 'UDDS')!;
  const icUdds1 = rowsOf('both', 'ic').find((r) => r.cycleType === 'UDDS')!;
  p(
    `Kalibrasyon içinde UDDS kötüleşiyor (enerji farkı ${signed(icUdds0.energyDiffPct)} % → ${signed(icUdds1.energyDiffPct)} %, akım RMSE ${num(icUdds0.currentRmse, 2)} → ${num(icUdds1.currentRmse, 2)} A): ` +
      'önceki pay, modelde olmayan şarj sınırını UDDS\'ye uyacak biçimde gizliyordu. Pay artık sınırdan arındırılmış olduğu için UDDS\'de bu eksiklik açıkça görünüyor; ' +
      'dışarıda bırakılan HWY ve US06\'daki iyileşme, bunun aşırı uydurmayı azalttığını gösteriyor.',
  );

  p("### 4.4 Klasik MAPE neden bazı satırlarda yükseldi?");
  p(
    'Düşük hız rejenerasyonu düzeltildiğinde simülasyon duruşa yaklaşırken artık ölçüm gibi fren torku üretiyor. Ama son saniyelerde ölçülen tork ve akım sıfıra çok yakın; ' +
      'orada küçük bir mutlak fark bile yüzde olarak çok büyür. Rejenerasyonun etkilediği iki evre (tahmin modu, önceki → güncel):',
  );
  const affected = ['duruşa yaklaşma (v < 10 km/h)', 'yavaşlama'];
  const cmpRows: string[][] = [];
  const paradox: string[] = [];
  for (const pc of a.phaseCompare) {
    for (const ph of affected) {
      const b = pc.before.find((r) => r.phase === ph);
      const n = pc.after.find((r) => r.phase === ph);
      if (!b || !n) continue;
      if (n.mae < b.mae && (n.phaseMapePct ?? 0) > (b.phaseMapePct ?? 0)) {
        paradox.push(`${pc.cycleType} ${pc.label.toLowerCase()}, ${ph}: MAE ${num(b.mae, 2)} → ${num(n.mae, 2)}, klasik MAPE ${pct(b.phaseMapePct)} → ${pct(n.phaseMapePct)}`);
      }
      cmpRows.push([
        pc.cycleType,
        pc.label,
        ph,
        String(n.n),
        `${num(b.meanMeasured, 2)} / ${num(b.meanSim, 2)} → ${num(n.meanSim, 2)}`,
        `${num(b.mae, 2)} → ${num(n.mae, 2)}`,
        `${pct(b.phaseMapePct)} → ${pct(n.phaseMapePct)}`,
      ]);
    }
  }
  table(['Döngü', 'Sinyal', 'Evre', 'Örnek', 'Ort. ölçüm / sim (önceki → güncel)', 'MAE', 'Evre klasik MAPE'], cmpRows);
  if (paradox.length) {
    p('Mutlak hata (MAE) düşerken klasik MAPE\'nin yükseldiği satırlar:', ...paradox.map((x) => `- ${x}`));
    p("Bu, klasik MAPE'nin model kalitesi için yanıltıcı olabileceğinin doğrudan örneğidir: model ölçüme yaklaşırken ölçü kötüleşiyor. Bu yüzden karar MAE, RMSE, eşikli MAPE ve dışarıda bırakılan döngüye göre verildi.");
  }

  // ---------------------------------------------------------------------
  p('## 5. Denenen ama kabul edilmeyen değişiklik: kayıp modeline ω² (girdap akımı) terimi');
  p('Doğrulama modunda (tork ölçümden) batarya gücü sapması, motor devrine göre:');
  const rpmKeys = Array.from(new Set(a.lossBias.map((r) => `${r.loRpm}–${Number.isFinite(r.hiRpm) ? r.hiRpm : '∞'}`)));
  const cyc = Array.from(new Set(a.lossBias.map((r) => r.cycleType)));
  table(
    ['Döngü', ...rpmKeys.map((k) => `${k} rpm`)],
    cyc.map((c) => [
      c,
      ...rpmKeys.map((k) => {
        const r = a.lossBias.find((x) => x.cycleType === c && `${x.loRpm}–${Number.isFinite(x.hiRpm) ? x.hiRpm : '∞'}` === k);
        return r ? `${signed(r.meanBiasW, 0)} W (n=${r.n})` : '—';
      }),
    ]),
  );
  p(
    'Sapma devirle değişiyor ama aynı devir bandında döngüden döngüye de farklı; en yüksek devir bandına yalnız US06 çıkıyor. Fizikte demir kaybının girdap akımı kısmı devrin karesiyle artar; ' +
      'bu terim kayıp regresyonuna (kalibrasyon adım 4) eklenip "bir döngüyü dışarıda bırak" ile sınandı (dışarıdaki döngünün kayıp enerjisi, diğer ikisinden kalibre edilen modelle):',
  );
  table(
    ['Model', 'Dışarıda', 'Ölçülen kayıp (Wh)', 'Tahmin (Wh)', 'Fark (Wh)', 'RMSE (W)', 'ki', 'ke (ω²)'],
    a.lossLoo.map((r) => [
      r.withEddy ? 'ω² terimi ile' : 'güncel (ω² yok)',
      r.heldOut,
      num(r.measuredWh, 1),
      num(r.predictedWh, 1),
      signed(r.predictedWh - r.measuredWh, 1),
      num(r.rmseW, 0),
      num(r.kIron, 2),
      r.withEddy ? r.kEddy.toExponential(2).replace('.', ',') : '—',
    ]),
  );
  const sumAbs = (w: boolean) => a.lossLoo.filter((r) => r.withEddy === w).reduce((s, r) => s + Math.abs(r.predictedWh - r.measuredWh), 0);
  const us06Eddy = a.lossLoo.find((r) => r.withEddy && r.heldOut === 'US06')!;
  const others = a.lossLoo.filter((r) => r.withEddy && r.heldOut !== 'US06');
  p(
    `Dışarıdaki döngülerde toplam |fark|: güncel ${num(sumAbs(false), 1)} Wh, ω² ile ${num(sumAbs(true), 1)} Wh. ` +
      `US06 dışarıdayken ω² katsayısı ${us06Eddy.kEddy.toExponential(2).replace('.', ',')} çıkıyor (US06 içerdeyken ${others.map((r) => r.kEddy.toExponential(2).replace('.', ',')).join(' ve ')}): ` +
      'yüksek devir verisi yalnız US06\'da olduğundan, düzeltmenin en çok gerektiği döngüde terim öğrenilemiyor; US06 içerdeyken ise doğrusal demir kaybı terimini (ki) küçültüp UDDS\'nin düşük hız kaybını bozuyor. ' +
      'Dışarıda bırakılan döngüde iyileştirme göstermediği için modele alınmadı.',
  );

  // ---------------------------------------------------------------------
  p('## 6. Sıcaklıklar: sensör çözünürlüğü');
  p(
    "Sıcaklık ölçümü çözünürlüğün katlarına yuvarlanmış geliyor. Yalnız yuvarlamanın getirdiği hata çözünürlük/√12'dir; ölçüm aralığı dar olduğunda bu taban nRMSE'yi tek başına büyütür. " +
      'Mükemmel bir model bile tablodaki tabanın altına inemez:',
  );
  table(
    ['Döngü', 'Sinyal', 'Çözünürlük (°C)', 'Çözünürlük katı olan değerler', 'Ölçüm aralığı (°C)', 'Taban nRMSE', 'Simülasyon nRMSE (doğrulama modu)', 'Simülasyon MAE (°C)'],
    a.temps.map((t) => [t.cycleType, t.label, num(t.floor.resolution, 1), pct(t.floor.onGridPct, 0), num(t.floor.range, 1), pct(t.floor.floorNrmsePct), pct(t.nrmsePct), num(t.mae, 2)]),
  );
  const maxInvMae = Math.max(...a.temps.filter((t) => t.signal === 'inverterTemp').map((t) => t.mae));
  p(`Inverter sıcaklığında nRMSE büyük görünür çünkü aralık birkaç °C'dir; mutlak hata (MAE) en çok ${num(maxInvMae, 2)} °C. Bu sinyallerde MAE'ye bakılmalıdır.`);

  // ---------------------------------------------------------------------
  p('## 7. Kalan hatalar');
  p(
    `- **UDDS tahmin modu, frenleme:** batarya şarj sınırı (UDDS'de SOC %${num(udds.limitedMinSocPct, 1)} ve üstünde görülüyor) modelde yok; bölüm 4.2.`,
    "- **Duruş ve 1 s kenarları:** ölçülen tork duruşta ±1 Nm içinde oynar, simülasyon 0 verir; kalkış ve duruş bir saniyenin içine düştüğünde tek örnekte büyük yüzde hata çıkar. Bunlar model hatası değil, ölçüm çözünürlüğü ve örnekleme sonucudur; klasik MAPE'yi şişirmeye devam ederler.",
    '- **Kayıp modelinin devre bağlı kalıntısı:** ω² terimiyle düzeltilemedi (bölüm 5); daha geniş hız aralığında ölçüm gerekir.',
    "- **Isıl parametreler:** soğutma suyu HWY ve US06'da neredeyse hiç ısınmadığı için su devresi parametreleri zayıf belirlenir; UDDS kalibrasyon dışındayken sıcaklık hatası artar (README çapraz doğrulama tablosu).",
  );
  return out.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
}
