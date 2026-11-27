/**
 * Sonuç bölümleri: özet şeridi, güç zinciri (darboğaz), uyarılar, ayrıntılı sonuç tablosu, güven notu.
 * Hepsi aynı FullResult nesnesini okur; burada yeni hesap yoktur, yalnız biçimlendirme ve düzen vardır.
 */
import { confidenceNotes, overallConfidence, type ConfidenceLevel } from '../analysis/confidence';
import { buildWarnings, type Severity } from '../analysis/warnings';
import { LIMITER_LABELS, limiterGroup, type LimiterGroup } from '../physics/powertrain';
import type { FullResult } from '../physics/simulate';
import type { Selection } from '../vehicle/catalog';
import { esc, fmt, fmtSigned } from './format';
import { LIMITER_GROUP_COLORS, LIMITER_GROUP_LABELS, limiterColor } from './theme';

const LEVEL_CLASS: Record<ConfidenceLevel, string> = { yüksek: 'hi', orta: 'mid', düşük: 'lo' };

const peakKw = (r: FullResult): number => r.curve.wheelPowerKw[r.curve.peakIndex];
const peakTorque = (r: FullResult): number => Math.max(...r.curve.wheelTorqueNm);
const lastRep = (r: FullResult): number | null => r.endurance.reps[r.endurance.reps.length - 1]?.time0to100S ?? null;
const lastLap = (r: FullResult): number => r.lap.lapTimesS[r.lap.lapTimesS.length - 1];

/** Stoka göre fark: metin ve renk sınıfı. */
function delta(value: number | null, stock: number | null, digits: number, lowerBetter: boolean | null): { text: string; cls: string } {
  if (value == null || stock == null) return { text: value == null && stock != null ? 'ulaşamıyor' : '', cls: 'bad' };
  const d = value - stock;
  if (Math.abs(d) < 0.5 * Math.pow(10, -digits)) return { text: '= stok', cls: 'flat' };
  const cls = lowerBetter == null ? 'flat' : (lowerBetter ? d < 0 : d > 0) ? 'good' : 'bad';
  return { text: fmtSigned(d, digits), cls };
}

// ------------------------------------------------------------------ özet

interface Kpi {
  label: string;
  value: number | null;
  stock: number | null;
  unit: string;
  digits: number;
  lowerBetter: boolean | null;
  foot: string;
  tone?: 'ok' | 'warn' | 'bad';
}

export function renderKpis(el: HTMLElement, r: FullResult, s: FullResult, sel: Selection, pkgName: string): void {
  const bs = r.batteryStress;
  const stressTone = bs.level === 'sınır dışı' ? 'bad' : bs.level === 'yüksek' ? 'warn' : 'ok';
  const derate = r.endurance.firstDerateRep;
  const tiles: Kpi[] = [
    { label: '0-100 km/h', value: r.accel.t0to100, stock: s.accel.t0to100, unit: 's', digits: 2, lowerBetter: true, foot: `80-120: ${fmt(r.accel.t80to120, 2)} s` },
    {
      label: 'Maksimum hız',
      value: r.top.kph,
      stock: s.top.kph,
      unit: 'km/h',
      digits: 0,
      lowerBetter: false,
      foot: r.top.limiter === 'drag' ? 'güç = hava direnci' : LIMITER_LABELS[r.top.limiter],
    },
    {
      label: 'Tekere giden güç',
      value: peakKw(r),
      stock: peakKw(s),
      unit: 'kW',
      digits: 0,
      lowerBetter: false,
      foot: `${fmt(peakKw(r) * 1.3596)} PS · darboğaz: ${LIMITER_GROUP_LABELS[limiterGroup(r.bottleneck.limiter)]}`,
    },
    {
      label: 'Menzil (EPA benzeri)',
      value: r.epaLikeRangeKm,
      stock: s.epaLikeRangeKm,
      unit: 'km',
      digits: 0,
      lowerBetter: false,
      foot: `120 km/h: ${fmt(r.range.steady120RangeKm)} km`,
    },
    {
      label: 'Tepe batarya akımı',
      value: bs.peakCurrentA,
      stock: s.batteryStress.peakCurrentA,
      unit: 'A',
      digits: 0,
      lowerBetter: null,
      foot: `${fmt(bs.peakCRate, 1)}C · hücre sınırının %${fmt(bs.peakFraction * 100)}`,
      tone: stressTone,
    },
    {
      label: `0-100, ${r.endurance.reps.length}. tekrar`,
      value: lastRep(r),
      stock: lastRep(s),
      unit: 's',
      digits: 2,
      lowerBetter: true,
      foot: derate ? `ısıl güç düşürme ${derate}. tekrarda` : 'ısıl güç düşürme yok',
      tone: derate ? 'warn' : 'ok',
    },
  ];
  const oc = overallConfidence(sel);
  el.innerHTML = `
    <div class="kpi-head">
      <h2>${esc(pkgName)} <span class="muted">— stoka göre</span></h2>
      <a class="conf-badge ${LEVEL_CLASS[oc.level]}" href="#conf" title="${esc(oc.text)}">Güven: ${oc.level}</a>
    </div>
    <div class="kpis">
      ${tiles
        .map((t) => {
          const d = delta(t.value, t.stock, t.digits, t.lowerBetter);
          return `<div class="kpi ${t.tone ?? ''}">
            <div class="kpi-label">${esc(t.label)}</div>
            <div class="kpi-val">${t.value == null ? '—' : fmt(t.value, t.digits)}<small>${t.unit}</small></div>
            <div class="kpi-cmp"><span class="d ${d.cls}">${d.text}</span>${d.cls === 'flat' ? '' : `<span class="muted">stok ${fmt(t.stock, t.digits)}</span>`}</div>
            <div class="kpi-foot">${esc(t.foot)}</div>
          </div>`;
        })
        .join('')}
    </div>`;
}

// ------------------------------------------------------------ güç zinciri

interface ChainLink {
  group: LimiterGroup;
  name: string;
  part: string;
  kw: number | null;
  sub: string;
  control?: boolean;
}

export function renderChain(el: HTMLElement, r: FullResult, s: FullResult, onPart: (part: string) => void): void {
  const v = r.vehicle;
  const bn = r.bottleneck;
  const byGroup = new Map<LimiterGroup, { kw: number; label: string }>();
  for (const e of bn.entries) {
    const g = limiterGroup(e.limiter);
    const cur = byGroup.get(g);
    if (!cur || e.wheelPowerKw < cur.kw) byGroup.set(g, { kw: e.wheelPowerKw, label: e.label });
  }
  const sw = v.software;
  const links: ChainLink[] = [
    {
      group: 'battery',
      name: 'Batarya',
      part: 'battery',
      kw: byGroup.get('battery')?.kw ?? null,
      sub: bn.limiter === 'battery_voltage' ? 'gerilim tabanı' : `BMS akımı ${fmt(r.batteryStress.bmsLimitA)} A`,
    },
    { group: 'inverter', name: 'Inverter', part: 'inverter', kw: byGroup.get('inverter')?.kw ?? null, sub: `${v.inverter.tech} · ${fmt(v.inverter.maxPhaseCurrentA)} A faz` },
    {
      group: 'software',
      name: 'Yazılım',
      part: 'inverter',
      kw: byGroup.get('software')?.kw ?? null,
      sub: `${sw.powerCapKw == null ? 'güç tavanı yok' : `${fmt(sw.powerCapKw)} kW`} · ${sw.torqueCapNm == null ? 'tork tavanı yok' : `${fmt(sw.torqueCapNm)} Nm`}`,
      control: true,
    },
    { group: 'motor', name: 'Motor', part: 'motor', kw: byGroup.get('motor')?.kw ?? null, sub: `donanım ${fmt(v.motor.peakPowerKw)} kW / ${fmt(v.motor.peakTorqueNm)} Nm` },
  ];
  if (byGroup.has('thermal')) links.push({ group: 'thermal', name: 'Isı', part: 'motor', kw: byGroup.get('thermal')!.kw, sub: byGroup.get('thermal')!.label });
  const activeGroup = limiterGroup(bn.limiter);
  const finite = links.filter((l) => l.kw != null).map((l) => l.kw as number);
  const maxKw = Math.max(...finite, peakKw(r));
  const sorted = links.filter((l) => l.kw != null && l.group !== activeGroup).sort((a, b) => (a.kw as number) - (b.kw as number));
  const next = sorted[0] ?? null;
  const delivered = peakKw(r);

  const card = (l: ChainLink): string => {
    const isLim = l.group === activeGroup;
    const isNext = next != null && l.group === next.group;
    const w = l.kw == null ? 100 : (l.kw / maxKw) * 100;
    return `<button class="link ${isLim ? 'lim' : ''} ${isNext ? 'next' : ''} ${l.control ? 'ctrl' : ''}" data-part="${l.part}" title="${l.control ? 'Yazılım sınırı inverteri ve motoru kontrol eder (kesikli çerçeve). ' : ''}3D'de göster">
      ${isLim ? '<span class="tag lim">DARBOĞAZ</span>' : isNext ? '<span class="tag next">sıradaki</span>' : ''}
      <div class="ln-name">${esc(l.name)}</div>
      <div class="ln-val">${l.kw == null ? 'sınır yok' : `≤ ${fmt(l.kw)} kW`}</div>
      <div class="ln-bar"><i style="width:${w.toFixed(1)}%;background:${LIMITER_GROUP_COLORS[l.group]}"></i></div>
      <div class="ln-sub">${esc(l.sub)}</div>
    </button>`;
  };
  const chainHtml =
    links.map(card).join('<span class="arrow">→</span>') +
    `<span class="arrow">→</span><div class="link out"><div class="ln-name">Tekerlekte</div><div class="ln-val">${fmt(delivered)} kW</div><div class="ln-bar"><i style="width:${((delivered / maxKw) * 100).toFixed(1)}%"></i></div><div class="ln-sub">stok ${fmt(peakKw(s))} kW</div></div>`;

  const nextText = next
    ? `Bu sınır kalkarsa sıradaki halka <b>${esc(next.name)}</b> (≤ ${fmt(next.kw)} kW): en çok <b>${fmtSigned((next.kw as number) - delivered, 0)} kW</b> kazanılır.`
    : 'Zincirde bundan sonra gelen başka bir sınır yok.';

  // Hıza göre sınırlayan (tam gaz hızlanma, lastik çekişi dahil)
  const bands = r.accel.bands;
  const vMax = Math.max(bands[bands.length - 1].toKph, 1);
  const strip = bands
    .map((b) => {
      const w = ((b.toKph - b.fromKph) / vMax) * 100;
      const g = limiterGroup(b.limiter);
      const txt = w > 12 ? LIMITER_GROUP_LABELS[g] : '';
      return `<div class="band" style="width:${w.toFixed(2)}%;background:${limiterColor(b.limiter)}" title="${fmt(b.fromKph)}–${fmt(b.toKph)} km/h: ${esc(LIMITER_LABELS[b.limiter])}">${txt}</div>`;
    })
    .join('');
  const ticks: string[] = [];
  const step = vMax > 200 ? 50 : 25;
  for (let k = 0; k <= vMax; k += step) ticks.push(`<span style="left:${((k / vMax) * 100).toFixed(2)}%">${k}</span>`);
  const detail = bands.map((b) => `${fmt(b.fromKph)}–${fmt(b.toKph)} km/h: ${LIMITER_LABELS[b.limiter]}`).join(' · ');

  el.innerHTML = `
    <div class="sec-head">
      <h3>Güç zinciri — tekere giden gücü ne sınırlıyor?</h3>
      <span class="muted">tepe güç noktası ${fmt(bn.speedKph)} km/h · her kutu: o parçanın tek başına izin verdiği tekerlek gücü</span>
    </div>
    <div class="chain">${chainHtml}</div>
    <p class="lead-line">Tekerlekte <b>${fmt(delivered)} kW</b>; gücü <b class="lim-text">${esc(bn.label)}</b> sınırlıyor. ${nextText}</p>
    <div class="sec-head small-head"><h4>Tam gaz hızlanmada hıza göre sınırlayan</h4><span class="muted">lastik çekişi dahil</span></div>
    <div class="bands">${strip}</div>
    <div class="band-ticks">${ticks.join('')}<span class="unit">km/h</span></div>
    <p class="muted small-text">${esc(detail)}</p>
  `;
  el.querySelectorAll<HTMLElement>('.link[data-part]').forEach((b) => b.addEventListener('click', () => onPart(b.dataset.part ?? '')));
}

// --------------------------------------------------------------- uyarılar

const SEV_ORDER: Severity[] = ['kritik', 'uyarı', 'bilgi'];

export function renderWarnings(el: HTMLElement, r: FullResult, s: FullResult, onPart: (part: string) => void): void {
  const ws = buildWarnings(r, s);
  const counts = SEV_ORDER.map((sv) => ({ sv, n: ws.filter((w) => w.severity === sv).length })).filter((c) => c.n > 0);
  el.innerHTML = `
    <div class="sec-head"><h3>Uyarılar</h3><span>${counts.map((c) => `<span class="sev-chip ${c.sv}">${c.n} ${c.sv}</span>`).join('')}</span></div>
    ${
      ws.length === 0
        ? '<p class="muted">Bu paket için uyarı yok.</p>'
        : ws
            .map(
              (w) => `<details class="warn ${w.severity}" ${w.severity === 'kritik' ? 'open' : ''}>
                <summary><span class="dot"></span><span class="wt">${esc(w.title)}</span>${w.part ? `<button class="mini" data-part="${w.part}">3D'de göster</button>` : ''}</summary>
                <p>${esc(w.detail)}</p>
              </details>`,
            )
            .join('')
    }`;
  el.querySelectorAll<HTMLButtonElement>('button[data-part]').forEach((b) =>
    b.addEventListener('click', (e) => {
      e.preventDefault();
      onPart(b.dataset.part ?? '');
    }),
  );
}

// ---------------------------------------------------- ayrıntılı sonuç tablosu

interface Row {
  label: string;
  unit: string;
  digits: number;
  lowerBetter: boolean | null;
  get: (x: FullResult) => number | null;
}

const GROUPS: Array<{ title: string; rows: Row[] }> = [
  {
    title: 'Performans',
    rows: [
      { label: '0-100 km/h', unit: 's', digits: 2, lowerBetter: true, get: (x) => x.accel.t0to100 },
      { label: '80-120 km/h', unit: 's', digits: 2, lowerBetter: true, get: (x) => x.accel.t80to120 },
      { label: '400 m', unit: 's', digits: 2, lowerBetter: true, get: (x) => x.accel.quarterMileS },
      { label: 'Maksimum hız', unit: 'km/h', digits: 0, lowerBetter: false, get: (x) => x.top.kph },
      { label: 'Tekere giden tepe güç', unit: 'kW', digits: 0, lowerBetter: false, get: peakKw },
      { label: 'Tekere giden tepe tork', unit: 'Nm', digits: 0, lowerBetter: false, get: peakTorque },
      { label: 'Kalkışta lastiğin aktardığı tork', unit: 'Nm', digits: 0, lowerBetter: false, get: (x) => x.accel.peakWheelTorqueNm },
      { label: '100-0 km/h fren mesafesi', unit: 'm', digits: 1, lowerBetter: true, get: (x) => x.stop.distanceM },
      { label: 'Kütle (sürücü dahil)', unit: 'kg', digits: 0, lowerBetter: true, get: (x) => x.massKg },
    ],
  },
  {
    title: 'Menzil ve batarya',
    rows: [
      { label: 'Menzil (EPA etiketi benzeri)', unit: 'km', digits: 0, lowerBetter: false, get: (x) => x.epaLikeRangeKm },
      { label: 'Menzil (sabit 120 km/h)', unit: 'km', digits: 0, lowerBetter: false, get: (x) => x.range.steady120RangeKm },
      { label: 'Tüketim: karma / şehir / otoyol', unit: 'Wh/km', digits: 0, lowerBetter: true, get: (x) => x.range.combinedWhPerKm },
      { label: 'Kullanılabilir enerji', unit: 'kWh', digits: 1, lowerBetter: false, get: (x) => x.range.usableKWh },
      { label: 'Tepe batarya akımı', unit: 'A', digits: 0, lowerBetter: null, get: (x) => x.batteryStress.peakCurrentA },
      { label: 'Tepe C-oranı', unit: 'C', digits: 1, lowerBetter: null, get: (x) => x.batteryStress.peakCRate },
      { label: 'Tepe akım / hücre tepe sınırı', unit: '%', digits: 0, lowerBetter: true, get: (x) => x.batteryStress.peakFraction * 100 },
      { label: 'Pist RMS akımı / sürekli sınır', unit: '%', digits: 0, lowerBetter: true, get: (x) => x.batteryStress.trackRmsFraction * 100 },
      { label: 'Gerilim çöküşü (tam gaz)', unit: '%', digits: 1, lowerBetter: true, get: (x) => x.batteryStress.sagPct },
      { label: 'En düşük batarya gerilimi', unit: 'V', digits: 0, lowerBetter: false, get: (x) => x.accel.minBattVoltageV },
    ],
  },
  {
    title: 'Sıcaklıklar (tepe)',
    rows: [
      { label: 'Motor sargısı — 20 hızlanma', unit: '°C', digits: 0, lowerBetter: true, get: (x) => x.endurance.peakWindingC },
      { label: 'Motor sargısı — pist', unit: '°C', digits: 0, lowerBetter: true, get: (x) => x.lap.peakWindingC },
      { label: 'Inverter jonksiyonu — 20 hızlanma', unit: '°C', digits: 0, lowerBetter: true, get: (x) => x.endurance.peakJunctionC },
      { label: 'Inverter jonksiyonu — pist', unit: '°C', digits: 0, lowerBetter: true, get: (x) => x.lap.peakJunctionC },
      { label: 'Batarya — 20 hızlanma', unit: '°C', digits: 1, lowerBetter: true, get: (x) => x.endurance.peakBatteryC },
      { label: 'Batarya — pist', unit: '°C', digits: 1, lowerBetter: true, get: (x) => x.lap.peakBatteryC },
      { label: 'Soğutma suyu — pist', unit: '°C', digits: 0, lowerBetter: true, get: (x) => x.lap.peakCoolantC },
      { label: 'Fren diski — pist', unit: '°C', digits: 0, lowerBetter: true, get: (x) => x.lap.peakBrakeC },
    ],
  },
  {
    title: 'Kalıcı performans',
    rows: [
      { label: '0-100: 1. tekrar', unit: 's', digits: 2, lowerBetter: true, get: (x) => x.endurance.reps[0]?.time0to100S ?? null },
      { label: '0-100: son tekrar', unit: 's', digits: 2, lowerBetter: true, get: lastRep },
      { label: 'Isıl güç düşürmenin başladığı tekrar', unit: '', digits: 0, lowerBetter: null, get: (x) => x.endurance.firstDerateRep },
      { label: 'Tur zamanı: 1. tur', unit: 's', digits: 2, lowerBetter: true, get: (x) => x.lap.lapTimesS[0] },
      { label: 'Tur zamanı: son tur', unit: 's', digits: 2, lowerBetter: true, get: lastLap },
      { label: 'Isıl güç düşürmenin başladığı tur', unit: '', digits: 0, lowerBetter: null, get: (x) => x.lap.firstDerateLap },
      { label: 'Fren fade başladığı tur', unit: '', digits: 0, lowerBetter: null, get: (x) => x.lap.firstFadeLap },
    ],
  },
];

export function renderResultsTable(el: HTMLElement, r: FullResult, s: FullResult, pkgName: string): void {
  const body = GROUPS.map(
    (g) =>
      `<tr class="grp"><td colspan="4">${esc(g.title)}</td></tr>` +
      g.rows
        .map((row) => {
          let vr = row.get(r);
          let vs = row.get(s);
          let valText = vr == null ? 'yok' : fmt(vr, row.digits);
          let stockText = vs == null ? 'yok' : fmt(vs, row.digits);
          if (row.label.startsWith('Tüketim')) {
            valText = `${fmt(r.range.combinedWhPerKm)} / ${fmt(r.range.cityWhPerKm)} / ${fmt(r.range.hwyWhPerKm)}`;
            stockText = `${fmt(s.range.combinedWhPerKm)} / ${fmt(s.range.cityWhPerKm)} / ${fmt(s.range.hwyWhPerKm)}`;
            vr = r.range.combinedWhPerKm;
            vs = s.range.combinedWhPerKm;
          }
          const d = delta(vr, vs, row.digits, row.lowerBetter);
          return `<tr><td>${esc(row.label)}${row.unit ? ` <span class="muted">(${esc(row.unit)})</span>` : ''}</td><td>${stockText}</td><td><b>${valText}</b></td><td class="${d.cls}">${d.text}</td></tr>`;
        })
        .join(''),
  ).join('');
  el.innerHTML = `
    <div class="sec-head"><h3>Bütün sonuçlar</h3><span class="muted">${esc(pkgName)} ve stok, aynı koşullarda</span></div>
    <div class="table-wrap"><table class="data compact"><thead><tr><th>Ölçü</th><th>Stok</th><th>${esc(pkgName)}</th><th>Fark</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

// ------------------------------------------------------------------ güven

export function renderConfidence(el: HTMLElement, sel: Selection): void {
  const oc = overallConfidence(sel);
  el.innerHTML = `
    <details id="conf" class="conf">
      <summary>Bu sonuçlara ne kadar güvenilir? <span class="badge ${LEVEL_CLASS[oc.level]}">${oc.level}</span></summary>
      <p>${esc(oc.text)}</p>
      <table class="data compact"><thead><tr><th>Sonuç grubu</th><th>Güven</th><th>Neye dayanıyor</th></tr></thead><tbody>
      ${confidenceNotes(sel)
        .map((n) => `<tr><td>${esc(n.group)}</td><td><span class="badge ${LEVEL_CLASS[n.level]}">${n.level}</span></td><td class="l">${esc(n.basis)}</td></tr>`)
        .join('')}
      </tbody></table>
    </details>`;
}
