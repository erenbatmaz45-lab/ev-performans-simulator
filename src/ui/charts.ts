/** Chart.js sarmalayıcıları: koyu tema, animasyonsuz, {x,y} noktalı çizgi grafikleri. */
import Chart from 'chart.js/auto';
import type { ChartConfiguration, ChartDataset } from 'chart.js';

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

export interface LineChartOptions {
  xLabel: string;
  yLabel: string;
  y2Label?: string;
  xMax?: number;
  xMin?: number;
  yMin?: number;
  legend?: boolean;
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
