import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  RadialLinearScale,
  Tooltip,
} from 'chart.js';

let registered = false;

export function ensureChartsRegistered() {
  if (registered) return;
  ChartJS.register(
    CategoryScale,
    LinearScale,
    RadialLinearScale,
    PointElement,
    LineElement,
    BarElement,
    ArcElement,
    Tooltip,
    Legend,
    Filler,
  );
  ChartJS.defaults.color = '#94a3b8';
  ChartJS.defaults.borderColor = 'rgba(148, 163, 184, 0.12)';
  ChartJS.defaults.font.family = '"Plus Jakarta Sans", Inter, system-ui, sans-serif';
  registered = true;
}
