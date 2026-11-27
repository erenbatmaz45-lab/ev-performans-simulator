/**
 * "Araba Testleri" paneli: simülasyonun 2019 Nissan Leaf e+ dinamometre ölçümüyle karşılaştırması.
 * 3 döngü (UDDS, HWY, US06) × 2 mod (Tahmin, Doğrulama).
 */
import { DATA_ENVELOPE } from '../analysis/confidence';
import { MAPE_THRESHOLD_FRACTION, mapeShareBelow } from '../physics/metrics';
import { LEAF_CALIBRATION, LOCO_ROWS } from '../vehicle/garage';
import { LEAF_SPECS } from '../vehicle/leaf';
import { loadLeafCycles } from '../validation/data';
import { MODE_LABELS, runLeafValidation, type CycleValidation, type SignalError, type ValidationMode } from '../validation/leafValidation';
import { leafParameterTable, type ParamKind } from '../validation/parameters';
import { COLORS, lineChart } from './charts';
import { esc, fmt } from './format';

let cache: CycleValidation[] | null = null;
let cycleType = 'UDDS';
let mode: ValidationMode = 'tahmin';

function validations(): CycleValidation[] {
  if (!cache) cache = runLeafValidation(LEAF_CALIBRATION, loadLeafCycles());
  return cache;
}

const THR_PCT = MAPE_THRESHOLD_FRACTION * 100;
/** Bu değerin üstündeki klasik MAPE sarı gösterilir ve nedeni ipucunda yazılır. */
const MAPE_HOT_PCT = 25;

/** Sinyalin ölçüm ve simülasyon dizileri (klasik MAPE'nin kaynağını hesaplamak için). */
function seriesOf(v: CycleValidation, key: SignalError['key']): [number[], number[]] {
  switch (key) {
    case 'torque':
      return [v.measured.torqueNm, v.sim.motorTorqueNm];
    case 'current':
      return [v.measured.currentA, v.sim.battCurrentA];
    case 'voltage':
      return [v.measured.voltageV, v.sim.battVoltageV];
    case 'soc':
      return [v.measured.socPct, v.sim.socPct];
    case 'motorTemp':
      return [v.measured.motorTempC, v.sim.motorTempC];
    case 'inverterTemp':
      return [v.measured.inverterTempC, v.sim.inverterTempC];
  }
}

function metricCells(v: CycleValidation, e: SignalError): string {
  const m = e.metrics;
  const mapeHot = m.mapePct != null && m.mapePct > MAPE_HOT_PCT;
  let tip = '';
  if (mapeHot) {
    const [meas, sim] = seriesOf(v, e.key);
    const s = mapeShareBelow(meas, sim, MAPE_THRESHOLD_FRACTION);
    tip = ` title="${esc(`Bu klasik MAPE'nin %${fmt(s.sharePct, 0)} kadarı, ölçümün aralığın %${fmt(THR_PCT, 0)}'inden küçük olduğu örneklerden geliyor (örneklerin %${fmt(s.samplePct, 0)} kadarı). Eşikli MAPE bu örnekleri dışarıda bırakır: %${fmt(m.mapeThrPct, 1)}.`)}"`;
  }
  return `<td>${fmt(m.mae, 2)}</td><td>${fmt(m.rmse, 2)}</td><td class="${mapeHot ? 'hot' : ''}"${tip}>${fmt(m.mapePct, 1)}</td><td>${fmt(m.mapeThrPct, 1)}</td><td>${fmt(m.wmapePct, 1)}</td><td>${fmt(m.nrmsePct, 1)}</td>`;
}

/** Hata tablosunun üstündeki açıklama cümlesi: en büyük klasik MAPE'li satırdan hesaplanır. */
function mapeExplanation(all: CycleValidation[]): string {
  let worst: { v: CycleValidation; e: SignalError } | null = null;
  for (const v of all) for (const e of v.errors) if (!worst || (e.metrics.mapePct ?? 0) > (worst.e.metrics.mapePct ?? 0)) worst = { v, e };
  if (!worst || (worst.e.metrics.mapePct ?? 0) <= MAPE_HOT_PCT) return '';
  const [meas, sim] = seriesOf(worst.v, worst.e.key);
  const s = mapeShareBelow(meas, sim, MAPE_THRESHOLD_FRACTION);
  return (
    `<b>Klasik MAPE neden bazı satırlarda çok büyük?</b> Ölçüm sıfıra çok yakınken (araç dururken, kalkış ve duruş anında, frenlemede akım sıfırdan geçerken) birkaç Nm ya da A'lık fark yüzde olarak yüzlerce yüzdeye çıkar; ` +
    `örneğin ${esc(worst.v.cycleType)} ${esc(MODE_LABELS[worst.v.mode])} ${esc(worst.e.label.toLowerCase())} satırındaki %${fmt(worst.e.metrics.mapePct, 1)} değerinin %${fmt(s.sharePct, 0)} kadarı, ölçümün aralığın %${fmt(THR_PCT, 0)}'inden küçük olduğu örneklerden gelir. ` +
    `Bu örnekleri dışarıda bırakan <b>eşikli MAPE</b>, aynı satırda: %${fmt(worst.e.metrics.mapeThrPct, 1)}. Ayrıntılı analiz: <code>docs/HATA-ANALIZI.md</code> (<code>npm run analiz</code>).`
  );
}

const KIND_CLASS: Record<ParamKind, string> = { ÖZELLİK: 'spec', VERİ: 'data', VARSAYIM: 'assume' };

function drawCharts(): void {
  const v = validations().find((x) => x.cycleType === cycleType && x.mode === mode);
  if (!v) return;
  const t = v.measured.t;
  const pair = (id: string, measured: ArrayLike<number>, sim: ArrayLike<number>, yLabel: string, simLabel = 'Simülasyon'): void =>
    lineChart(
      id,
      [
        { label: 'Ölçüm', x: t, y: measured, color: COLORS.measured, width: 1.4 },
        { label: simLabel, x: t, y: sim, color: COLORS.sim, width: 1.4 },
      ],
      { xLabel: 'Zaman (s)', yLabel, xMin: 0, xMax: t[t.length - 1] },
    );
  lineChart('tv-speed', [{ label: 'Hız (girdi)', x: t, y: v.measured.speedKph, color: COLORS.measured, width: 1.4 }], {
    xLabel: 'Zaman (s)',
    yLabel: 'Hız (km/h)',
    xMin: 0,
    xMax: t[t.length - 1],
    yMin: 0,
  });
  pair('tv-torque', v.measured.torqueNm, v.sim.motorTorqueNm, 'Motor torku (Nm)', mode === 'dogrulama' ? 'Simülasyon (= ölçüm, girdi)' : 'Simülasyon');
  pair('tv-current', v.measured.currentA, v.sim.battCurrentA, 'Batarya akımı (A, + deşarj)');
  pair('tv-voltage', v.measured.voltageV, v.sim.battVoltageV, 'Batarya gerilimi (V)');
  pair('tv-soc', v.measured.socPct, v.sim.socPct, 'SOC (%)');
  pair('tv-mtemp', v.measured.motorTempC, v.sim.motorTempC, 'Motor sıcaklığı (°C)');
  pair('tv-itemp', v.measured.inverterTempC, v.sim.inverterTempC, 'Inverter sıcaklığı (°C)');
  const sum = document.getElementById('tv-summary');
  if (sum) {
    sum.innerHTML = `<b>${esc(v.cycleLabel)}</b> · ${MODE_LABELS[v.mode]} — döngü enerjisi: ölçüm ${fmt(v.energy.measuredWh)} Wh, simülasyon ${fmt(v.energy.simWh)} Wh
      (<b>${v.energy.diffPct >= 0 ? '+' : '−'}%${fmt(Math.abs(v.energy.diffPct), 1)}</b>) · tüketim ${fmt(v.energy.measuredWhPerKm, 1)} → ${fmt(v.energy.simWhPerKm, 1)} Wh/km ·
      son SOC %${fmt(v.socEnd.measuredPct, 1)} → %${fmt(v.socEnd.simPct, 2)}`;
  }
}

export function renderTests(container: HTMLElement): void {
  const all = validations();
  const types = Array.from(new Set(all.map((v) => v.cycleType)));

  const errorRows = all
    .map((v) =>
      v.errors
        .map(
          (e, i) =>
            `<tr class="${i === 0 ? 'sep' : ''}"><td>${i === 0 ? `<b>${esc(v.cycleType)}</b>` : ''}</td><td class="l">${i === 0 ? MODE_LABELS[v.mode] : ''}</td><td class="l">${esc(e.label)} (${esc(e.unit)})</td>${metricCells(v, e)}</tr>`,
        )
        .join(''),
    )
    .join('');

  const energyRows = all
    .map(
      (v) =>
        `<tr><td><b>${esc(v.cycleType)}</b></td><td class="l">${MODE_LABELS[v.mode]}</td><td>${fmt(v.energy.measuredWh)}</td><td>${fmt(v.energy.simWh)}</td><td class="${Math.abs(v.energy.diffPct) > 3 ? 'hot' : 'good'}">${v.energy.diffPct >= 0 ? '+' : '−'}${fmt(Math.abs(v.energy.diffPct), 1)}</td><td>${fmt(v.energy.measuredWhPerKm, 1)}</td><td>${fmt(v.energy.simWhPerKm, 1)}</td><td>${fmt(v.socEnd.measuredPct, 1)} / ${fmt(v.socEnd.simPct, 2)}</td></tr>`,
    )
    .join('');

  const locoRows = LOCO_ROWS.map(
    (r, i) =>
      `<tr class="${i > 0 && LOCO_ROWS[i - 1].heldOut + LOCO_ROWS[i - 1].mode !== r.heldOut + r.mode ? 'sep' : ''}"><td><b>${esc(r.heldOut)}</b></td><td class="l">${MODE_LABELS[r.mode]}</td><td class="l">${esc(r.label)} (${esc(r.unit)})</td><td>${fmt(r.mae, 2)}</td><td>${fmt(r.nrmsePct, 1)}</td><td>${r.diffPct == null ? '—' : `${r.diffPct >= 0 ? '+' : '−'}${fmt(Math.abs(r.diffPct), 1)}`}</td></tr>`,
  ).join('');

  const paramRows = leafParameterTable(LEAF_CALIBRATION)
    .map((p) => `<tr><td>${esc(p.name)}</td><td class="l">${esc(p.value)}</td><td class="l"><span class="kind ${KIND_CLASS[p.kind]}">${p.kind}</span></td><td class="l">${esc(p.note)}</td></tr>`)
    .join('');

  container.innerHTML = `
    <div class="stack">
      <div class="panel">
        <h2>Araba Testleri — simülasyonun gerçek araçla karşılaştırması</h2>
        <p class="lead">Veri: <b>2019 Nissan Leaf e+</b>, Argonne National Laboratory şasi dinamometresi; <b>UDDS</b> (şehir), <b>HWY</b> (otoyol) ve <b>US06</b> (sert sürüş) döngüleri,
        saniyelik ölçüm. Modifiye hesaplarında kullanılan modelin aynısı, yalnız kütle test ağırlığı (${LEAF_SPECS.testWeightKg} kg) alınarak çalıştırılır.</p>
        <ul class="lead" style="margin:6px 0 0;padding-left:18px">
          <li><b>Tahmin Modu:</b> simülasyona yalnız hız profili verilir; motor torkunu, akımı, gerilimi, SOC'yi ve sıcaklıkları kendisi hesaplar.</li>
          <li><b>Doğrulama Modu:</b> araçta ölçülen motor torku girdi olarak verilir. Tork tahmininin hatası böylece ayrılır; yalnız batarya, elektrik ve ısı modelleri sınanır.</li>
        </ul>
      </div>

      <div class="panel callout">
        <b>Bu karşılaştırma neyi kanıtlar, neyi kanıtlamaz?</b>
        <ul>
          <li>Veri <b>yalnız stok aracı</b> doğrular. Hiçbir modifiye kademesi ölçümle sınanmadı; modifiye sonuçları, doğrulanmış stok modelin veri sayfası ve literatür değerleriyle değiştirilmiş hâlidir.</li>
          <li>Doğrulanan aralık: hız ≤ ${DATA_ENVELOPE.maxSpeedKph} km/h, motor torku ≤ ${DATA_ENVELOPE.maxTorqueNm} Nm, batarya gücü ≤ ~${DATA_ENVELOPE.maxBattPowerKw} kW, akım ≤ ${DATA_ENVELOPE.maxCurrentA} A,
          SOC %${DATA_ENVELOPE.socRangePct[0]}–${fmt(DATA_ENVELOPE.socRangePct[1], 1)}, motor sıcaklığı ${DATA_ENVELOPE.motorTempRangeC[0]}–${DATA_ENVELOPE.motorTempRangeC[1]} °C. Tam güç (160 kW), tekrarlı hızlanma ve pist bunun dışındadır (ekstrapolasyon).</li>
          <li>Veride <b>batarya sıcaklığı, fren ve lastik ölçümü yok</b>; bu modeller literatür değerlerine dayanır.</li>
          <li>Model aynı üç döngüden kalibre edildi; bu yüzden aşağıdaki hatalar iyimser olabilir. Bunu ölçmek için sayfanın altında her döngünün kalibrasyon dışında bırakıldığı çapraz doğrulama tablosu var.</li>
        </ul>
      </div>

      <div class="panel">
        <div class="toolbar">
          <span>Döngü:</span>
          <div class="seg" id="tv-cycle">${types.map((t) => `<button class="seg-btn ${t === cycleType ? 'active' : ''}" data-cycle="${t}">${t}</button>`).join('')}</div>
          <span>Mod:</span>
          <div class="seg" id="tv-mode">
            <button class="seg-btn ${mode === 'tahmin' ? 'active' : ''}" data-mode="tahmin">Tahmin Modu</button>
            <button class="seg-btn ${mode === 'dogrulama' ? 'active' : ''}" data-mode="dogrulama">Doğrulama Modu</button>
          </div>
          <div class="legend-inline"><span><i style="background:${COLORS.measured}"></i>Ölçüm</span><span><i style="background:${COLORS.sim}"></i>Simülasyon</span></div>
        </div>
        <p class="small" id="tv-summary"></p>
        <div class="four-col" style="margin-top:10px">
          <div class="chart-card"><h3>Hız profili (girdi)</h3><div class="chart-box"><canvas id="tv-speed"></canvas></div></div>
          <div class="chart-card"><h3>Motor torku</h3><div class="chart-box"><canvas id="tv-torque"></canvas></div></div>
          <div class="chart-card"><h3>Batarya akımı</h3><div class="chart-box"><canvas id="tv-current"></canvas></div></div>
          <div class="chart-card"><h3>Batarya gerilimi</h3><div class="chart-box"><canvas id="tv-voltage"></canvas></div></div>
          <div class="chart-card"><h3>SOC</h3><div class="chart-box"><canvas id="tv-soc"></canvas></div></div>
          <div class="chart-card"><h3>Motor sıcaklığı</h3><div class="chart-box"><canvas id="tv-mtemp"></canvas></div></div>
          <div class="chart-card"><h3>Inverter sıcaklığı</h3><div class="chart-box"><canvas id="tv-itemp"></canvas></div></div>
        </div>
      </div>

      <div class="panel">
        <h3>Hata tablosu — 3 döngü × 2 mod</h3>
        <p class="small" style="margin-bottom:6px"><b>MAE</b>: ortalama mutlak hata · <b>RMSE</b>: karekök ortalama kare hata (ikisi de sinyalin biriminde) ·
        <b>MAPE (klasik)</b>: bütün örneklerde yüzde hata; ölçüm sıfıra yakınken şişer (%${fmt(MAPE_HOT_PCT, 0)} üstü sarı; üzerine gelince nedeni yazar) ·
        <b>Eşikli MAPE</b>: yalnız ölçümün, ölçüm aralığının %${fmt(THR_PCT, 0)}'inden büyük olduğu örneklerde yüzde hata ·
        <b>wMAPE</b> = Σ|hata| / Σ|ölçüm| ve <b>nRMSE</b> = RMSE / (ölçümün en büyük − en küçük değeri): sıfıra yakın değerlerde şişmeyen ölçüler.
        Sıcaklıklarda nRMSE büyük görünebilir çünkü ölçüm aralığı dar ve sensör tam derece verir; orada MAE'ye bakın.</p>
        <p class="small" id="tv-mape-why" style="margin-bottom:6px">${mapeExplanation(all)}</p>
        <div class="table-wrap"><table class="data" id="tv-errors"><thead><tr><th>Döngü</th><th class="l">Mod</th><th class="l">Sinyal</th><th>MAE</th><th>RMSE</th><th>MAPE % (klasik)</th><th>Eşikli MAPE % (ölçüm &gt; aralığın %${fmt(THR_PCT, 0)}'i)</th><th>wMAPE %</th><th>nRMSE % (aralık)</th></tr></thead><tbody>${errorRows}</tbody></table></div>
      </div>

      <div class="two-col">
        <div class="panel">
          <h3>Döngü enerjisi ve tüketim</h3>
          <div class="table-wrap"><table class="data"><thead><tr><th>Döngü</th><th class="l">Mod</th><th>Ölçüm (Wh)</th><th>Sim (Wh)</th><th>Fark %</th><th>Ölçüm Wh/km</th><th>Sim Wh/km</th><th>Son SOC ölçüm / sim</th></tr></thead><tbody>${energyRows}</tbody></table></div>
          <p class="small" style="margin-top:6px">Menzil hesabı bu tüketim modeline dayanır. Not: bu veri setindeki tüketim (128–189 Wh/km), EPA sertifika değerlerinden yüksektir; menzil sonuçları bu veriyle tutarlıdır, EPA etiketiyle birebir örtüşmez.</p>
        </div>
        <div class="panel">
          <h3>Çapraz doğrulama — döngü kalibrasyon dışında bırakıldığında</h3>
          <p class="small" style="margin-bottom:6px">Her satırda model, adı yazan döngü <b>hariç</b> diğer iki döngüyle kalibre edildi ve yalnız o döngüde sınandı (<code>npm run calibrate</code> üretir).</p>
          <div class="table-wrap" style="max-height:330px"><table class="data"><thead><tr><th>Dışarıda</th><th class="l">Mod</th><th class="l">Sinyal</th><th>MAE</th><th>nRMSE %</th><th>Enerji farkı %</th></tr></thead><tbody>${locoRows}</tbody></table></div>
        </div>
      </div>

      <div class="panel">
        <h3>Model değerleri nereden geliyor?</h3>
        <p class="small" style="margin-bottom:6px"><span class="kind spec">ÖZELLİK</span> Leaf'in yayımlanmış değeri · <span class="kind data">VERİ</span> dinamometre verisinden kalibre edildi · <span class="kind assume">VARSAYIM</span> literatür; ölçümle doğrulanmadı</p>
        <div class="table-wrap"><table class="data"><thead><tr><th>Değer</th><th class="l">Sayı</th><th class="l">Kaynak</th><th class="l">Nasıl elde edildi</th></tr></thead><tbody>${paramRows}</tbody></table></div>
      </div>
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>('#tv-cycle .seg-btn').forEach((b) =>
    b.addEventListener('click', () => {
      cycleType = b.dataset.cycle ?? 'UDDS';
      container.querySelectorAll('#tv-cycle .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      drawCharts();
    }),
  );
  container.querySelectorAll<HTMLButtonElement>('#tv-mode .seg-btn').forEach((b) =>
    b.addEventListener('click', () => {
      mode = (b.dataset.mode as ValidationMode) ?? 'tahmin';
      container.querySelectorAll('#tv-mode .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      drawCharts();
    }),
  );
  drawCharts();
}
