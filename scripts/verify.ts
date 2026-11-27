/**
 * `npm run verify` — "gerçek veriyi simülasyona verdiğimizde sorun çıkmıyor" iddiasının
 * bağımsız denetimi. Uygulamanın kendi sonuçlarına güvenmek yerine şunlara bakar:
 *
 *  A. Veri bütünlüğü   : ham dosya ayrı okunur; yükleyicinin veriyi bozmadığı denetlenir.
 *  B. Bağımsız hesap   : ölçülen enerji, dişli oranı, kapasite ve hata ölçüleri bu dosyadaki
 *                        ayrı kodla yeniden hesaplanır ve uygulamanın sayılarıyla karşılaştırılır.
 *  C. Fiziksel tutarlılık: simülasyon çıktıları enerji korunumu, yük sayımı ve sınırlar
 *                        açısından denetlenir.
 *  D. Yeniden üretilebilirlik: kalibrasyon ve karşılaştırma baştan çalıştırılır; kayıtlı
 *                        dosya, README tablosu ve docs/HATA-ANALIZI.md ile aynı olmalıdır.
 *  E. Sağlamlık taraması: bütün hazır paketler, her kademe tek başına, 40 karışık paket ve
 *                        uç koşullar simüle edilir; anlamsız sayı (NaN, sonsuz, negatif süre)
 *                        aranır.
 *  F. Kendi sürüşüm    : kullanıcı profili simülasyonu sabit hız tüketimiyle, enerji dengesiyle
 *                        ve hazır profillerle denetlenir.
 *
 * Herhangi bir denetim başarısızsa süreç 1 koduyla çıkar.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DRIVE_PRESETS, simulateDrive } from '../src/physics/drive';
import { RANGE_CYCLE_SOC, steadyConsumptionWhPerKm } from '../src/physics/range';
import { simulateVehicle, type FullResult } from '../src/physics/simulate';
import type { Conditions } from '../src/physics/types';
import { MAPE_THRESHOLD_FRACTION } from '../src/physics/metrics';
import { calibrate } from '../src/validation/calibrate';
import { loadLeafCycles, standardCycles } from '../src/validation/data';
import { buildErrorAnalysis } from '../src/validation/errorAnalysis';
import { renderErrorAnalysisMarkdown } from '../src/validation/errorAnalysisReport';
import { MODE_LABELS, runLeafValidation } from '../src/validation/leafValidation';
import { applySelection, CATALOG, PRESETS, presetSelection, stockSelection, type Selection } from '../src/vehicle/catalog';
import { LEAF_CALIBRATION, STOCK_VEHICLE } from '../src/vehicle/garage';
import { LEAF_SPECS } from '../src/vehicle/leaf';

interface Check {
  group: string;
  name: string;
  pass: boolean;
  detail: string;
}

const checks: Check[] = [];
const f = (x: number, d = 2): string => (Number.isFinite(x) ? x.toFixed(d) : String(x));

function check(group: string, name: string, pass: boolean, detail: string): void {
  checks.push({ group, name, pass, detail });
}

interface RawSeries {
  t_s: number[];
  speed_kph: number[];
  soc_pct: number[];
  batt_current_a: number[];
  batt_voltage_v: number[];
  motor_torque_nm: number[];
  motor_rpm: number[];
  motor_temp_c: number[];
  inverter_temp_c: number[];
}

interface RawCycle {
  cycle_type: string;
  start_soc_pct: number;
  end_soc_pct: number;
  max_speed_kph: number;
  avg_speed_kph: number;
  avg_batt_current_a: number;
  ambient_temp_c: number;
  timeseries: RawSeries;
}

const mean = (a: number[]): number => a.reduce((s, x) => s + x, 0) / a.length;

// ---------------------------------------------------------------------------
// A. Veri bütünlüğü
// ---------------------------------------------------------------------------
const rawPath = fileURLToPath(new URL('../nissan-leaf-eplus-2019-cycles.json', import.meta.url));
const raw = JSON.parse(readFileSync(rawPath, 'utf8')) as { cycles: Record<string, RawCycle> };
const loaded = loadLeafCycles();

for (const c of loaded) {
  const rc = raw.cycles[c.key];
  const ts = rc.timeseries;
  const series = Object.entries(ts) as Array<[string, number[]]>;
  const n = ts.t_s.length;
  const bad = series.filter(([, v]) => v.length !== n || v.some((x) => typeof x !== 'number' || !Number.isFinite(x)));
  check('A. Veri bütünlüğü', `${rc.cycle_type}: 9 sinyal, eşit uzunluk, eksik ya da sayı olmayan değer yok`, bad.length === 0, `${n} örnek × ${series.length} sinyal`);

  let dtOk = true;
  for (let i = 1; i < n; i++) if (Math.abs(ts.t_s[i] - ts.t_s[i - 1] - 1) > 1e-9) dtOk = false;
  check('A. Veri bütünlüğü', `${rc.cycle_type}: örnekleme aralığı sabit 1 s`, dtOk, `${f(ts.t_s[0], 0)}–${f(ts.t_s[n - 1], 0)} s`);

  const metaOk =
    Math.abs(rc.start_soc_pct - ts.soc_pct[0]) < 1e-9 &&
    Math.abs(rc.end_soc_pct - ts.soc_pct[n - 1]) < 1e-9 &&
    Math.abs(rc.max_speed_kph - Math.max(...ts.speed_kph)) < 0.1 &&
    Math.abs(rc.avg_speed_kph - mean(ts.speed_kph)) < 0.1 &&
    Math.abs(rc.avg_batt_current_a - mean(ts.batt_current_a)) < 0.02;
  check(
    'A. Veri bütünlüğü',
    `${rc.cycle_type}: dosyadaki özet bilgiler zaman serisiyle tutarlı`,
    metaOk,
    `ort. hız ${f(mean(ts.speed_kph), 1)} km/h, ort. akım ${f(mean(ts.batt_current_a))} A, SOC ${ts.soc_pct[0]}→${ts.soc_pct[n - 1]} %`,
  );

  let same = c.t.length === n;
  for (let i = 0; i < n && same; i++) {
    if (c.currentA[i] !== -ts.batt_current_a[i] || c.speedKph[i] !== ts.speed_kph[i] || c.voltageV[i] !== ts.batt_voltage_v[i] || c.torqueNm[i] !== ts.motor_torque_nm[i]) same = false;
  }
  check('A. Veri bütünlüğü', `${rc.cycle_type}: yükleyici veriyi değiştirmiyor (yalnız akım işareti çevriliyor)`, same, 'ham dosya ile birebir karşılaştırma');
}

// ---------------------------------------------------------------------------
// B. Bağımsız hesap
// ---------------------------------------------------------------------------
const validations = runLeafValidation(LEAF_CALIBRATION, loaded);
const G_OVER_R = LEAF_SPECS.gearRatio / LEAF_SPECS.wheelRadiusM;

for (const c of loaded) {
  const ts = raw.cycles[c.key].timeseries;
  const n = ts.t_s.length;
  const type = raw.cycles[c.key].cycle_type;
  // Ölçülen enerji: yamuk ve dikdörtgen kuralıyla, ham veriden.
  let trap = 0;
  let rect = 0;
  let km = 0;
  for (let i = 1; i < n; i++) {
    const p0 = -ts.batt_voltage_v[i - 1] * ts.batt_current_a[i - 1];
    const p1 = -ts.batt_voltage_v[i] * ts.batt_current_a[i];
    trap += (0.5 * (p0 + p1)) / 3600;
    rect += p0 / 3600;
    km += (0.5 * (ts.speed_kph[i] + ts.speed_kph[i - 1])) / 3600;
  }
  const v = validations.find((x) => x.cycleKey === c.key && x.mode === 'tahmin')!;
  check(
    'B. Bağımsız hesap',
    `${type}: ölçülen döngü enerjisi uygulamadaki değerle aynı`,
    Math.abs(trap - v.energy.measuredWh) < 1e-6 && Math.abs(rect - trap) / trap < 0.005,
    `bağımsız ${f(trap, 1)} Wh (${f(trap / km, 1)} Wh/km), uygulama ${f(v.energy.measuredWh, 1)} Wh; dikdörtgen kuralıyla fark %${f((Math.abs(rect - trap) / trap) * 100, 2)}`,
  );

  // Dişli oranı: ölçülen motor devri / hız.
  let s = 0;
  let k = 0;
  for (let i = 0; i < n; i++) {
    const vm = ts.speed_kph[i] / 3.6;
    if (vm > 8) {
      s += (ts.motor_rpm[i] * 2 * Math.PI) / 60 / vm;
      k++;
    }
  }
  const ratio = s / k;
  check('B. Bağımsız hesap', `${type}: ölçülen motor devri/hız oranı dişli oranı ve teker yarıçapıyla uyumlu`, Math.abs(ratio - G_OVER_R) / G_OVER_R < 0.002, `ölçüm ${f(ratio, 3)} rad/m, özellik ${f(G_OVER_R, 3)} rad/m (fark %${f((Math.abs(ratio - G_OVER_R) / G_OVER_R) * 100, 2)})`);

  // Kapasite: çekilen Ah / SOC düşüşü.
  let ah = 0;
  for (let i = 1; i < n; i++) ah += (-0.5 * (ts.batt_current_a[i] + ts.batt_current_a[i - 1])) / 3600;
  const cap = ah / ((ts.soc_pct[0] - ts.soc_pct[n - 1]) / 100);
  check('B. Bağımsız hesap', `${type}: uç noktalardan hesaplanan kapasite kalibre edilen değere yakın`, Math.abs(cap - LEAF_CALIBRATION.capacityAh) / LEAF_CALIBRATION.capacityAh < 0.03, `uç nokta ${f(cap, 1)} Ah, kalibrasyon ${f(LEAF_CALIBRATION.capacityAh, 1)} Ah, üretici 176 Ah`);
}

// Hata ölçülerinin bağımsız yeniden hesabı (ham dosyadan).
{
  let worst = 0;
  let worstPct = 0;
  let count = 0;
  for (const v of validations) {
    const ts = raw.cycles[v.cycleKey].timeseries;
    const pairs: Array<[string, number[], number[]]> = [
      ['current', ts.batt_current_a.map((x) => -x), v.sim.battCurrentA],
      ['voltage', ts.batt_voltage_v, v.sim.battVoltageV],
      ['soc', ts.soc_pct, v.sim.socPct],
      ['motorTemp', ts.motor_temp_c, v.sim.motorTempC],
      ['inverterTemp', ts.inverter_temp_c, v.sim.inverterTempC],
    ];
    if (v.mode === 'tahmin') pairs.push(['torque', ts.motor_torque_nm, v.sim.motorTorqueNm]);
    for (const [key, meas, sim] of pairs) {
      let sa = 0;
      let sq = 0;
      for (let i = 0; i < meas.length; i++) {
        sa += Math.abs(sim[i] - meas[i]);
        sq += (sim[i] - meas[i]) ** 2;
      }
      const mae = sa / meas.length;
      const rmse = Math.sqrt(sq / meas.length);
      const rep = v.errors.find((e) => e.key === key)!.metrics;
      worst = Math.max(worst, Math.abs(mae - rep.mae), Math.abs(rmse - rep.rmse));
      // Klasik ve eşikli MAPE: aralık ve eşik de ayrı kodla.
      const lim = MAPE_THRESHOLD_FRACTION * (Math.max(...meas) - Math.min(...meas));
      const ape = meas.map((m, i) => (m !== 0 ? Math.abs(sim[i] - m) / Math.abs(m) : NaN));
      const all = ape.filter((x) => !Number.isNaN(x));
      const thr = ape.filter((x, i) => !Number.isNaN(x) && Math.abs(meas[i]) > lim);
      const mape = (all.reduce((s, x) => s + x, 0) / all.length) * 100;
      const mapeThr = (thr.reduce((s, x) => s + x, 0) / thr.length) * 100;
      worstPct = Math.max(worstPct, Math.abs(mape - rep.mapePct!), Math.abs(mapeThr - rep.mapeThrPct!));
      if (thr.length !== rep.mapeThrN) worstPct = Infinity;
      count++;
    }
  }
  check('B. Bağımsız hesap', 'Hata tablosundaki MAE ve RMSE, ham dosyadan ayrı kodla yeniden hesaplanınca aynı çıkıyor', worst < 1e-9, `${count} sinyal × mod karşılaştırıldı; en büyük fark ${worst.toExponential(1)}`);
  check(
    'B. Bağımsız hesap',
    `Klasik MAPE ve eşikli MAPE (|ölçüm| > aralığın %${f(MAPE_THRESHOLD_FRACTION * 100, 0)}'i) ayrı kodla yeniden hesaplanınca aynı çıkıyor`,
    worstPct < 1e-9,
    `${count} sinyal × mod; en büyük fark ${worstPct.toExponential(1)} yüzde puanı`,
  );
}

// ---------------------------------------------------------------------------
// C. Fiziksel tutarlılık (gerçek döngülerde simülasyon çıktıları)
// ---------------------------------------------------------------------------
for (const v of validations) {
  const tag = `${v.cycleType} / ${MODE_LABELS[v.mode]}`;
  const sim = v.sim;
  const n = sim.t.length;
  const arrays = [sim.motorTorqueNm, sim.motorRpm, sim.battCurrentA, sim.battVoltageV, sim.socPct, sim.motorTempC, sim.inverterTempC, sim.batteryTempC, sim.coolantTempC];
  const finite = arrays.every((a) => a.length === n && a.every((x) => Number.isFinite(x)));

  // Enerji korunumu: batarya gücü − mekanik güç − yardımcı yük = kayıp ≥ 0 (hiçbir örnekte bedava enerji yok).
  let minLoss = Infinity;
  let effLo = Infinity;
  let effHi = -Infinity;
  for (let i = 0; i < n; i++) {
    const pBatt = sim.battCurrentA[i] * sim.battVoltageV[i];
    const pMech = (sim.motorTorqueNm[i] * sim.motorRpm[i] * 2 * Math.PI) / 60;
    const loss = pBatt - pMech - LEAF_CALIBRATION.auxPowerW;
    if (loss < minLoss) minLoss = loss;
    if (pMech > 5000) {
      const eff = pMech / (pBatt - LEAF_CALIBRATION.auxPowerW);
      effLo = Math.min(effLo, eff);
      effHi = Math.max(effHi, eff);
    }
  }
  // Not: düşük hız + yüksek torkta verim %70'lere iner (mekanik güç küçük, bakır ve inverter
  // kaybı büyük). Ölçümde de böyledir; bu yüzden sabit bir alt sınır yerine aşağıda bölge
  // bölge ölçümle karşılaştırılır. Burada yalnız "kayıp negatif olamaz, verim %100'ü geçemez" aranır.
  const energyOk = minLoss > -1e-6 && effHi < 1;

  // Yük sayımı: SOC değişimi × kapasite = ∫I dt.
  let ah = 0;
  for (let i = 0; i < n - 1; i++) ah += (sim.battCurrentA[i] * (sim.t[i + 1] - sim.t[i])) / 3600;
  const ahFromSoc = ((sim.socPct[0] - sim.socPct[n - 1]) / 100) * LEAF_CALIBRATION.capacityAh;
  const socOk = Math.abs(ah - ahFromSoc) < 1e-6;

  // Girdi geçişi: devir hızdan; doğrulama modunda tork ölçümün aynısı.
  let ioOk = true;
  for (let i = 0; i < n; i++) {
    const rpm = ((v.measured.speedKph[i] / 3.6) * G_OVER_R * 60) / (2 * Math.PI);
    if (Math.abs(sim.motorRpm[i] - rpm) > 1e-6) ioOk = false;
    if (v.mode === 'dogrulama' && sim.motorTorqueNm[i] !== v.measured.torqueNm[i]) ioOk = false;
  }

  const tempsOk = sim.motorTempC.every((x) => x > v.measured.ambientC - 0.5 && x < 200) && sim.inverterTempC.every((x) => x > v.measured.ambientC - 0.5 && x < 150);
  const allOk = finite && energyOk && socOk && ioOk && tempsOk && sim.saturatedSamples === 0;
  check(
    'C. Fiziksel tutarlılık',
    `${tag}: sayılar sonlu, enerji korunuyor, yük sayımı tutarlı, girdiler değişmeden geçiyor`,
    allOk,
    `en küçük kayıp ${f(Math.max(0, minLoss), 0)} W (negatif olmamalı), motor+inverter verimi %${f(effLo * 100, 1)}–${f(effHi * 100, 1)}, Ah farkı ${Math.abs(ah - ahFromSoc).toExponential(1)}, sınıra takılan örnek ${sim.saturatedSamples}`,
  );
}

// Çalışma bölgelerine göre motor+inverter verimi: simülasyon ile ölçüm.
// Doğrulama modunda tork ölçümün aynısıdır; fark yalnız kayıp modelinden gelir.
{
  interface Bin {
    n: number;
    mech: number;
    sim: number;
    meas: number;
  }
  const bins = new Map<string, Bin>();
  for (const v of validations.filter((x) => x.mode === 'dogrulama')) {
    for (let i = 0; i < v.measured.t.length; i++) {
      const T = v.measured.torqueNm[i];
      if (T <= 20) continue;
      const rpm = v.sim.motorRpm[i];
      const w = (rpm * 2 * Math.PI) / 60;
      const speedBand = rpm < 1500 ? '0–1500 rpm' : rpm < 4000 ? '1500–4000 rpm' : '4000+ rpm';
      const torqueBand = T < 80 ? '20–80 Nm' : T < 150 ? '80–150 Nm' : '150+ Nm';
      const key = `${speedBand}, ${torqueBand}`;
      const b = bins.get(key) ?? { n: 0, mech: 0, sim: 0, meas: 0 };
      b.n++;
      b.mech += T * w;
      b.sim += v.sim.battCurrentA[i] * v.sim.battVoltageV[i] - LEAF_CALIBRATION.auxPowerW;
      b.meas += v.measured.currentA[i] * v.measured.voltageV[i] - LEAF_CALIBRATION.auxPowerW;
      bins.set(key, b);
    }
  }
  let worst = 0;
  const parts: string[] = [];
  const sparse: string[] = [];
  for (const [key, b] of [...bins.entries()].sort()) {
    const effMeas = (b.mech / b.meas) * 100;
    const effSim = (b.mech / b.sim) * 100;
    const text = `${key}: ölçüm %${f(effMeas, 1)} / sim %${f(effSim, 1)} (${b.n} örnek)`;
    if (b.n >= 15) {
      worst = Math.max(worst, Math.abs(effSim - effMeas));
      parts.push(text);
    } else {
      sparse.push(text);
    }
  }
  check(
    'C. Fiziksel tutarlılık',
    'Hız/tork bölgelerine göre motor+inverter verimi: simülasyon ölçümden en çok 3 puan sapıyor (en az 15 örnekli bölgeler)',
    worst <= 3,
    `en büyük fark ${f(worst, 1)} puan. ${parts.join(' · ')}${sparse.length ? ` · AZ ÖRNEK (denetime girmedi): ${sparse.join(' · ')}` : ''}`,
  );
}

// Sabit hızda ölçülen ve hesaplanan güç (anlaşılması kolay bir kontrol).
{
  const v = validations.find((x) => x.cycleType === 'HWY' && x.mode === 'tahmin')!;
  let pm = 0;
  let ps = 0;
  let k = 0;
  for (let i = 1; i < v.measured.t.length - 1; i++) {
    const a = (v.measured.speedKph[i + 1] - v.measured.speedKph[i - 1]) / 3.6 / 2;
    if (Math.abs(a) < 0.05 && v.measured.speedKph[i] > 60) {
      pm += v.measured.voltageV[i] * v.measured.currentA[i];
      ps += v.sim.battVoltageV[i] * v.sim.battCurrentA[i];
      k++;
    }
  }
  const diff = (ps - pm) / pm;
  check('C. Fiziksel tutarlılık', 'Otoyolda sabit hız bölümlerinde ölçülen ve hesaplanan batarya gücü %10 içinde', Math.abs(diff) < 0.1, `${k} örnek: ölçüm ${f(pm / k / 1000)} kW, simülasyon ${f(ps / k / 1000)} kW (fark %${f(diff * 100, 1)})`);
}

// ---------------------------------------------------------------------------
// D. Yeniden üretilebilirlik
// ---------------------------------------------------------------------------
function maxRelDiff(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) / Math.max(1, Math.abs(a), Math.abs(b));
  if (Array.isArray(a) && Array.isArray(b)) return a.length !== b.length ? Infinity : Math.max(0, ...a.map((x, i) => maxRelDiff(x, b[i])));
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    return Math.max(0, ...Object.keys(a).map((k) => maxRelDiff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])));
  }
  return a === b ? 0 : Infinity;
}

{
  const fresh = calibrate(loaded);
  const d = maxRelDiff(fresh, LEAF_CALIBRATION);
  check('D. Yeniden üretilebilirlik', 'Kalibrasyon veriden baştan çalıştırılınca kayıtlı dosyayla aynı', d < 1e-9, `en büyük bağıl fark ${d.toExponential(1)}`);

  const again = runLeafValidation(LEAF_CALIBRATION, loaded);
  const same = again.every((v, i) => v.energy.simWh === validations[i].energy.simWh && v.errors.every((e, j) => e.metrics.rmse === validations[i].errors[j].metrics.rmse));
  check('D. Yeniden üretilebilirlik', 'Karşılaştırma iki kez çalıştırılınca birebir aynı sonuç', same, '6 döngü × mod');

  const readme = readFileSync(fileURLToPath(new URL('../README.md', import.meta.url)), 'utf8');
  let missing = 0;
  let rows = 0;
  for (const v of validations) {
    for (const e of v.errors) {
      rows++;
      const row = `| ${v.cycleType} | ${MODE_LABELS[v.mode]} | ${e.label} (${e.unit}) | ${e.metrics.mae.toFixed(2)} | ${e.metrics.rmse.toFixed(2)} |`;
      if (!readme.includes(row)) missing++;
    }
  }
  check('D. Yeniden üretilebilirlik', 'README hata tablosundaki sayılar kodun şu anki çıktısıyla aynı', missing === 0, `${rows} satırın ${rows - missing} tanesi eşleşti`);

  const docPath = fileURLToPath(new URL('../docs/HATA-ANALIZI.md', import.meta.url));
  const doc = readFileSync(docPath, 'utf8');
  const freshDoc = renderErrorAnalysisMarkdown(buildErrorAnalysis(LEAF_CALIBRATION, loaded, validations), validations);
  check('D. Yeniden üretilebilirlik', 'Hata analizi belgesi (docs/HATA-ANALIZI.md) kodun şu anki çıktısıyla aynı', doc === freshDoc, doc === freshDoc ? `${freshDoc.split('\n').length} satır birebir aynı` : '`npm run analiz` ile yeniden üretin');
}

// ---------------------------------------------------------------------------
// E. Sağlamlık taraması
// ---------------------------------------------------------------------------
const cycles = standardCycles();
const DEFAULT: Conditions = { ambientC: 25, startSoc: 0.9 };

function run(sel: Selection, cond: Conditions): FullResult {
  return simulateVehicle(applySelection(STOCK_VEHICLE, sel), cond, cycles);
}

/** Bir sonuçtaki anlamsız sayıları arar; bulduklarının kısa açıklamasını döndürür. */
function problems(r: FullResult): string[] {
  const out: string[] = [];
  const finiteArr = (name: string, a: ArrayLike<number>): void => {
    for (let i = 0; i < a.length; i++) {
      if (!Number.isFinite(a[i])) {
        out.push(`${name}[${i}] sonlu değil`);
        return;
      }
    }
  };
  const tr = r.accel.trace;
  finiteArr('hızlanma.hız', tr.speedKph);
  finiteArr('hızlanma.güç', tr.wheelPowerKw);
  finiteArr('hızlanma.akım', tr.battCurrentA);
  finiteArr('hızlanma.gerilim', tr.battVoltageV);
  finiteArr('eğri.güç', r.curve.wheelPowerKw);
  finiteArr('eğri.tork', r.curve.wheelTorqueNm);
  const en = r.endurance.trace;
  finiteArr('tekrarlı.sargı', en.windingC);
  finiteArr('tekrarlı.jonksiyon', en.junctionC);
  finiteArr('tekrarlı.batarya', en.batteryC);
  finiteArr('tekrarlı.akım', en.battCurrentA);
  finiteArr('pist.tur', r.lap.lapTimesS);
  finiteArr('pist.sargı', r.lap.trace.windingC);
  finiteArr('pist.batarya', r.lap.trace.batteryC);
  const scalars: Array<[string, number, number, number]> = [
    ['maks. hız', r.top.kph, 30, 450],
    ['tepe güç', r.curve.wheelPowerKw[r.curve.peakIndex], 20, 600],
    ['menzil', r.epaLikeRangeKm, 50, 900],
    ['kullanılabilir enerji', r.range.usableKWh, 10, 150],
    ['fren mesafesi', r.stop.distanceM, 20, 80],
    ['kütle', r.massKg, 1300, 2200],
    ['tepe akım', r.accel.peakBattCurrentA, 50, 2000],
    ['en düşük gerilim', r.accel.minBattVoltageV, 200, 420],
    ['tepe sargı', r.endurance.peakWindingC, -20, 260],
    ['tepe batarya', r.lap.peakBatteryC, -20, 120],
    ['tepe fren diski', r.lap.peakBrakeC, -20, 1300],
  ];
  for (const [name, x, lo, hi] of scalars) {
    if (!Number.isFinite(x) || x < lo || x > hi) out.push(`${name} = ${x} (beklenen ${lo}–${hi})`);
  }
  if (r.accel.t0to100 != null && !(r.accel.t0to100 > 1.5 && r.accel.t0to100 < 20)) out.push(`0-100 = ${r.accel.t0to100}`);
  if (r.lap.lapTimesS.some((t) => !(t > 40 && t < 200))) out.push('tur zamanı aralık dışı');
  if (r.accel.peakBattCurrentA > r.batteryStress.bmsLimitA + 1e-6) out.push('akım BMS sınırını aşıyor');
  if (tr.speedKph.some((x) => x < 0)) out.push('negatif hız');
  return out;
}

{
  const sweep: Array<{ name: string; sel: Selection }> = [];
  for (const p of PRESETS) sweep.push({ name: `hazır: ${p.name}`, sel: presetSelection(p.id) });
  for (const c of CATALOG) {
    for (let i = 1; i < c.tiers.length; i++) sweep.push({ name: `${c.name}: ${c.tiers[i].short}`, sel: { ...stockSelection(), [c.id]: i } });
  }
  // 40 karışık paket: sabit tohumlu doğrusal eşlenik üreteç (her çalıştırmada aynı paketler).
  let seed = 12345;
  const next = (): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let k = 0; k < 40; k++) {
    const sel = stockSelection();
    for (const c of CATALOG) sel[c.id] = Math.floor(next() * c.tiers.length);
    sweep.push({ name: `karışık #${k + 1}`, sel });
  }
  const failures: string[] = [];
  for (const s of sweep) {
    try {
      const p = problems(run(s.sel, DEFAULT));
      if (p.length > 0) failures.push(`${s.name}: ${p.slice(0, 2).join('; ')}`);
    } catch (err) {
      failures.push(`${s.name}: HATA ${(err as Error).message}`);
    }
  }
  check('E. Sağlamlık taraması', `${sweep.length} paket (6 hazır, ${sweep.length - 46} tek kademe, 40 karışık): çökme ya da anlamsız sayı yok`, failures.length === 0, failures.length === 0 ? 'hepsi temiz' : failures.slice(0, 4).join(' | '));

  // Uç koşullar
  const extremes: Conditions[] = [
    { ambientC: -10, startSoc: 0.9 },
    { ambientC: 45, startSoc: 0.9 },
    { ambientC: 25, startSoc: 0.2 },
    { ambientC: 25, startSoc: 1.0 },
    { ambientC: 45, startSoc: 0.2 },
  ];
  const extFail: string[] = [];
  for (const id of ['stock', 'power-full', 'track']) {
    for (const cond of extremes) {
      try {
        const p = problems(run(presetSelection(id), cond));
        if (p.length > 0) extFail.push(`${id} @ ${cond.ambientC} °C / %${cond.startSoc * 100}: ${p[0]}`);
      } catch (err) {
        extFail.push(`${id}: HATA ${(err as Error).message}`);
      }
    }
  }
  check('E. Sağlamlık taraması', 'Uç koşullar (−10 ve 45 °C; %20 ve %100 şarj) × 3 paket: çökme ya da anlamsız sayı yok', extFail.length === 0, extFail.length === 0 ? '15 simülasyon temiz' : extFail.slice(0, 4).join(' | '));

  // Beklenen fiziksel yönler
  const base = run(stockSelection(), DEFAULT);
  const hot = run(stockSelection(), { ambientC: 45, startSoc: 0.9 });
  const low = run(stockSelection(), { ambientC: 25, startSoc: 0.2 });
  const inf = (x: number | null): number => x ?? Infinity;
  const peak = (r: FullResult): number => r.curve.wheelPowerKw[r.curve.peakIndex];
  check('E. Sağlamlık taraması', 'Sıcak havada ısıl güç düşürme daha erken başlıyor', inf(hot.endurance.firstDerateRep) < inf(base.endurance.firstDerateRep), `25 °C: ${base.endurance.firstDerateRep}. tekrar, 45 °C: ${hot.endurance.firstDerateRep}. tekrar`);
  check('E. Sağlamlık taraması', 'Düşük şarjda tepe güç artmıyor, gerilim düşüyor', peak(low) <= peak(base) + 1e-6 && low.accel.minBattVoltageV < base.accel.minBattVoltageV, `%90: ${f(peak(base), 0)} kW / ${f(base.accel.minBattVoltageV, 0)} V, %20: ${f(peak(low), 0)} kW / ${f(low.accel.minBattVoltageV, 0)} V`);
  const w = [0, 1, 2, 3].map((i) => run({ ...stockSelection(), weight: i }, DEFAULT).accel.t0to100 ?? Infinity);
  check('E. Sağlamlık taraması', 'Araç hafifledikçe 0-100 süresi kısalıyor', w[1] < w[0] && w[2] < w[1] && w[3] < w[2], w.map((x) => f(x)).join(' → ') + ' s');
  const a = [0, 1, 2].map((i) => run({ ...stockSelection(), aero: i }, DEFAULT).range.steady120RangeKm ?? 0);
  check('E. Sağlamlık taraması', 'Hava direnci azaldıkça 120 km/h menzili artıyor', a[1] > a[0] && a[2] > a[1], a.map((x) => f(x, 0)).join(' → ') + ' km');
}

// ---------------------------------------------------------------------------
// F. Kendi sürüşüm (kullanıcı sürüş profili)
// ---------------------------------------------------------------------------
{
  const cond80: Conditions = { ambientC: 25, startSoc: RANGE_CYCLE_SOC };
  const rows: string[] = [];
  let worst = 0;
  for (const kph of [50, 90, 120]) {
    const d = simulateDrive(STOCK_VEHICLE, cond80, [{ speedKph: kph, durationS: 600, transition: 'normal' }]);
    const seg = d.segments[0];
    const holdWhPerKm = seg.rangeAtHoldKm ? (d.segments[0].distanceKm > 0 ? (rangeUsable() * 1000) / seg.rangeAtHoldKm : NaN) : NaN;
    const steady = steadyConsumptionWhPerKm(STOCK_VEHICLE, cond80, kph) ?? NaN;
    const diff = Math.abs(holdWhPerKm - steady) / steady;
    worst = Math.max(worst, diff);
    rows.push(`${kph} km/h: profil ${f(holdWhPerKm, 1)} / sabit hız hesabı ${f(steady, 1)} Wh/km`);
  }
  check('F. Kendi sürüşüm', 'Sabit hız bölümünün tüketimi, menzil hesabındaki sabit hız tüketimiyle %4 içinde', worst < 0.04, `${rows.join(' · ')} (en büyük fark %${f(worst * 100, 1)})`);

  const fails: string[] = [];
  let balance = 0;
  for (const sel of [stockSelection(), presetSelection('power-full'), presetSelection('track')]) {
    const veh = applySelection(STOCK_VEHICLE, sel);
    for (const p of DRIVE_PRESETS) {
      const d = simulateDrive(veh, DEFAULT, p.segments);
      balance = Math.max(balance, Math.abs(d.energyKWh - (d.dischargeKWh - d.regenKWh)));
      const tr = d.trace;
      const finite = [tr.speedKph, tr.battCurrentA, tr.battVoltageV, tr.socPct, tr.windingC, tr.batteryC, tr.brakeC].every((a) => a.every((x) => Number.isFinite(x)));
      if (!finite || !(d.socEndPct <= d.socStartPct + 1e-9) || tr.speedKph.some((x) => x < 0) || d.segments.length !== p.segments.length) {
        fails.push(`${p.name}`);
      }
    }
  }
  check('F. Kendi sürüşüm', '5 hazır profil × 3 paket: sayılar sonlu, hız negatif değil, şarj artmıyor, enerji dengesi tutuyor', fails.length === 0 && balance < 1e-9, fails.length === 0 ? `15 sürüş temiz; enerji dengesi farkı ${balance.toExponential(1)} kWh` : fails.join(', '));

  const over = simulateDrive(STOCK_VEHICLE, DEFAULT, [{ speedKph: 200, durationS: 60, transition: 'tamgaz' }]);
  check('F. Kendi sürüşüm', 'Aracın çıkamayacağı hedef hız (200 km/h) raporlanıyor ve araç en yüksek hızında kalıyor', over.segments[0].unreachable && Math.abs(over.maxKph - 157) < 1.5, `ulaşılan ${f(over.maxKph, 1)} km/h, hedefin altında ${f(over.shortfallS, 0)} s`);
}

function rangeUsable(): number {
  return simulateVehicle(STOCK_VEHICLE, DEFAULT, cycles).range.usableKWh;
}

// ---------------------------------------------------------------------------
// Rapor
// ---------------------------------------------------------------------------
let group = '';
for (const c of checks) {
  if (c.group !== group) {
    group = c.group;
    console.log(`\n${group}`);
  }
  console.log(`  [${c.pass ? 'GEÇTİ' : 'KALDI'}] ${c.name}\n          ${c.detail}`);
}
const failed = checks.filter((c) => !c.pass);
console.log(`\nToplam ${checks.length} denetim: ${checks.length - failed.length} geçti, ${failed.length} kaldı.`);
if (failed.length > 0) process.exit(1);
