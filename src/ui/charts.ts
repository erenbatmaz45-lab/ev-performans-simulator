/** Chart.js sarmalayıcıları: koyu tema, animasyonsuz, {x,y} noktalı çizgi grafikleri. */
import Chart from 'chart.js/auto';
import type { ChartConfiguration, ChartDataset, Plugin } from 'chart.js';

const charts = new Map<string, Chart>();

export const COLORS = {
  stock: '#8d9aab',
  pkg: '#3fb6ff',
  pkgB: '#f5a524',
  measured: '#e6edf3',
  sim: '#3fb6ff',
  winding: '#ff7a59',
  junction: '#c084fc',
  battery: '#3fd68c',
  coolant: '#58a6ff',
  brake: '#ffb84d',
  torque: '#f5a524',
  grid: '#232d3b',
  text: '#8d9aab',
};

export interface Series {
  label: string;
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  color: string;
  dashed?: boolean;
  axis?: 'y' | 'y2';
  width?: number;
  /** Nokta göster (az sayıda örnek için). */
  points?: boolean;
  stepped?: boolean;
}

/** Grafik üstüne çizilen işaretler: arka plan bantları, eşik çizgileri, dikey işaretler. */
export interface Annotations {
  xBands?: Array<{ from: number; to: number; color: string; label?: string }>;
  hLines?: Array<{ y: number; color: string; label: string; axis?: 'y' | 'y2' }>;
  vLines?: Array<{ x: number; color: string; label: string }>;
}

export interface LineChartOptions {
  xLabel: string;
  yLabel: string;
  y2Label?: string;
  xMax?: number;
  xMin?: number;
  yMin?: number;
  yMax?: number;
  legend?: boolean;
  annotations?: Annotations;
}

/** Her grafiğe kendi işaretleriyle eklenen satır içi Chart.js eklentisi. */
function annotationPlugin(ann: Annotations): Plugin<'line'> {
  return {
    id: 'evAnnotations',
    beforeDatasetsDraw(chart) {
      const { ctx, chartArea: a, scales } = chart;
      const x = scales.x;
      if (!x || !ann.xBands) return;
      ctx.save();
      ctx.font = '10px "Segoe UI", system-ui, sans-serif';
      ctx.textBaseline = 'top';
      for (const b of ann.xBands) {
        const x0 = Math.max(a.left, x.getPixelForValue(b.from));
        const x1 = Math.min(a.right, x.getPixelForValue(b.to));
        if (x1 <= x0) continue;
        ctx.fillStyle = b.color;
        ctx.fillRect(x0, a.top, x1 - x0, a.bottom - a.top);
        if (b.label && x1 - x0 > ctx.measureText(b.label).width + 8) {
          ctx.fillStyle = 'rgba(230,237,243,0.75)';
          ctx.fillText(b.label, x0 + 4, a.top + 3);
        }
      }
      ctx.restore();
    },
    afterDatasetsDraw(chart) {
      const { ctx, chartArea: a, scales } = chart;
      ctx.save();
      ctx.font = '10.5px "Segoe UI", system-ui, sans-serif';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.2;
      for (const h of ann.hLines ?? []) {
        const sc = scales[h.axis ?? 'y'];
        if (!sc) continue;
        const y = sc.getPixelForValue(h.y);
        if (y < a.top || y > a.bottom) continue;
        ctx.strokeStyle = h.color;
        ctx.beginPath();
        ctx.moveTo(a.left, y);
        ctx.lineTo(a.right, y);
        ctx.stroke();
        ctx.fillStyle = h.color;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText(h.label, a.right - 4, y - 2);
      }
      const x = scales.x;
      for (const v of ann.vLines ?? []) {
        if (!x) continue;
        const px = x.getPixelForValue(v.x);
        if (px < a.left || px > a.right) continue;
        ctx.strokeStyle = v.color;
        ctx.beginPath();
        ctx.moveTo(px, a.top);
        ctx.lineTo(px, a.bottom);
        ctx.stroke();
        ctx.fillStyle = v.color;
        ctx.textAlign = px > (a.left + a.right) / 2 ? 'right' : 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(v.label, px + (ctx.textAlign === 'right' ? -4 : 4), a.top + 14);
      }
      ctx.restore();
    },
  };
}

function toPoints(x: ArrayLike<number>, y: ArrayLike<number>): Array<{ x: number; y: number }> {
  const n = Math.min(x.length, y.length);
  const out: Array<{ x: number; y: number }> = new Array(n);
  for (let i = 0; i < n; i++) out[i] = { x: x[i], y: y[i] };
  return out;
}

/** Aynı tuvaldeki önceki grafiği yok edip yenisini çizer. */
export function lineChart(canvasId: string, series: Series[], opts: LineChartOptions): void {
  const canvas = document.getElementById(canvasId) as HTMLCanvasElement | null;
  if (!canvas) return;
  charts.get(canvasId)?.destroy();
  const datasets: ChartDataset<'line', Array<{ x: number; y: number }>>[] = series.map((s) => ({
    label: s.label,
    data: toPoints(s.x, s.y),
    borderColor: s.color,
    backgroundColor: s.color,
    borderWidth: s.width ?? 1.8,
    borderDash: s.dashed ? [5, 4] : undefined,
    pointRadius: s.points ? 2.5 : 0,
    pointHoverRadius: 4,
    yAxisID: s.axis ?? 'y',
    stepped: s.stepped ? 'before' : false,
    tension: 0,
  }));
  const scales: NonNullable<NonNullable<ChartConfiguration<'line'>['options']>['scales']> = {
    x: {
      type: 'linear',
      min: opts.xMin,
      max: opts.xMax,
      title: { display: true, text: opts.xLabel, color: COLORS.text },
      ticks: { color: COLORS.text, maxTicksLimit: 9 },
      grid: { color: COLORS.grid },
    },
    y: {
      type: 'linear',
      min: opts.yMin,
      max: opts.yMax,
      title: { display: true, text: opts.yLabel, color: COLORS.text },
      ticks: { color: COLORS.text, maxTicksLimit: 7 },
      grid: { color: COLORS.grid },
    },
  };
  if (opts.y2Label) {
    scales.y2 = {
      type: 'linear',
      position: 'right',
      title: { display: true, text: opts.y2Label, color: COLORS.text },
      ticks: { color: COLORS.text, maxTicksLimit: 7 },
      grid: { drawOnChartArea: false },
    };
  }
  const config: ChartConfiguration<'line', Array<{ x: number; y: number }>> = {
    type: 'line',
    data: { datasets },
    plugins: opts.annotations ? [annotationPlugin(opts.annotations)] : [],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      parsing: false,
      normalized: true,
      interaction: { mode: 'nearest', axis: 'x', intersect: false },
      plugins: {
        legend: {
          display: opts.legend ?? true,
          labels: { color: COLORS.text, boxWidth: 14, boxHeight: 2, font: { size: 11 } },
        },
        tooltip: { enabled: true },
      },
      scales,
    },
  };
  charts.set(canvasId, new Chart(canvas, config));
}

export function destroyChart(canvasId: string): void {
  charts.get(canvasId)?.destroy();
  charts.delete(canvasId);
}
