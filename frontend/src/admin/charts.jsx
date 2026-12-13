// Small charts for the dashboard, drawn as SVG so they need no extra library
import { useEffect, useId, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { admin } from '../theme.js';
import { brand } from '../brand.js';

// Width of an element, kept up to date as the window or sidebar changes size
function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    setWidth(element.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

// A smooth line through the points: each bend is eased with control points at the midpoints
function smoothPath(points) {
  if (!points.length) return '';
  return points.reduce((path, [x, y], i) => {
    if (i === 0) return `M${x},${y}`;
    const [px, py] = points[i - 1];
    const mid = (px + x) / 2;
    return `${path} C${mid},${py} ${mid},${y} ${x},${y}`;
  }, '');
}

// Rounds the top of the scale up to a tidy number: 687 -> 800, 12 -> 15
function niceMax(value) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => s * power >= value);
  return step * power;
}

// Filled line chart with a hover read-out. data: [{ label, value }]; format turns a value into text.
export function AreaChart({ data, format = String, axisFormat = format, height = 280, color = brand.primary.main }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const gradient = useId();

  const pad = { top: 16, right: 12, bottom: 28, left: 56 };
  const innerW = Math.max(width - pad.left - pad.right, 10);
  const innerH = height - pad.top - pad.bottom;
  const max = niceMax(Math.max(...data.map((d) => d.value), 0));
  const x = (i) => pad.left + (data.length > 1 ? (i / (data.length - 1)) * innerW : innerW / 2);
  const y = (value) => pad.top + innerH - (value / max) * innerH;
  const points = data.map((d, i) => [x(i), y(d.value)]);
  const line = smoothPath(points);
  const area = points.length ? `${line} L${x(data.length - 1)},${pad.top + innerH} L${x(0)},${pad.top + innerH} Z` : '';
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((part) => max * part);
  // Roughly one date every 80 pixels
  const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(innerW / 80))));

  function move(event) {
    const box = event.currentTarget.getBoundingClientRect();
    const position = (event.clientX - box.left - pad.left) / innerW;
    setHover(Math.min(data.length - 1, Math.max(0, Math.round(position * (data.length - 1)))));
  }

  const active = hover === null ? null : data[hover];
  const tipLeft = hover === null ? 0 : Math.min(Math.max(x(hover), 70), width - 70);

  return (
    <Box ref={ref} sx={{ position: 'relative', width: '100%', height }} data-chart="area">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label="Chart" onMouseMove={move} onMouseLeave={() => setHover(null)} style={{ display: 'block' }}>
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.2" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? admin.line : admin.grid} />
              <text x={pad.left - 10} y={y(tick) + 4} textAnchor="end" fontSize="11" fill={admin.muted}>{axisFormat(tick)}</text>
            </g>
          ))}
          {data.map((d, i) => (i % every === 0 || i === data.length - 1) && (
            <text key={d.label + i} x={x(i)} y={height - 8} textAnchor={i === data.length - 1 ? 'end' : i === 0 ? 'start' : 'middle'} fontSize="11" fill={admin.muted}>{d.label}</text>
          ))}
          <path d={area} fill={`url(#${gradient})`} />
          <path d={line} fill="none" stroke={color} strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={pad.top + innerH} stroke={color} strokeOpacity=".35" />
              <circle cx={x(hover)} cy={y(active.value)} r="5.5" fill="#fff" stroke={color} strokeWidth="2.5" />
            </g>
          )}
        </svg>
      )}
      {active && (
        <Box sx={{ position: 'absolute', top: 4, left: tipLeft, transform: 'translateX(-50%)', pointerEvents: 'none', bgcolor: admin.ink, color: '#fff', px: 1.25, py: 0.75, borderRadius: 1.5, fontSize: '.8rem', whiteSpace: 'nowrap', boxShadow: `0 8px 20px rgba(${admin.shadowRgb},.25)` }}>
          <Box sx={{ opacity: 0.7 }}>{active.label}</Box>
          <Box sx={{ fontWeight: 700 }}>{format(active.value)}</Box>
        </Box>
      )}
    </Box>
  );
}

// Ring split into coloured parts, with the total in the middle. segments: [{ label, value, color }]
export function Donut({ segments, size = 168, thickness = 22, centerLabel }) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const radius = (size - thickness) / 2;
  const around = 2 * Math.PI * radius;
  let used = 0;

  return (
    <Stack direction={{ xs: 'column', sm: 'row', lg: 'column', xl: 'row' }} spacing={2.5} sx={{ alignItems: 'center' }} data-chart="donut">
      <Box sx={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
        <svg width={size} height={size} role="img" aria-label="Orders by status">
          <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
            <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={admin.line} strokeWidth={thickness} />
            {total > 0 && segments.filter((s) => s.value > 0).map((s) => {
              const length = (s.value / total) * around;
              const ring = (
                <circle key={s.label} cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={s.color} strokeWidth={thickness}
                  strokeDasharray={`${length} ${around - length}`} strokeDashoffset={-used} />
              );
              used += length;
              return ring;
            })}
          </g>
        </svg>
        <Stack sx={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
          <Typography sx={{ ...admin.figure, fontSize: '1.7rem', lineHeight: 1 }}>{total}</Typography>
          <Typography variant="caption" color="text.secondary">{centerLabel}</Typography>
        </Stack>
      </Box>
      <Stack spacing={1} sx={{ width: '100%', minWidth: 0 }}>
        {segments.map((s) => (
          <Stack key={s.label} direction="row" spacing={1} sx={{ alignItems: 'center', fontSize: '.9rem' }}>
            <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: s.color, flexShrink: 0 }} />
            <Box sx={{ flex: 1, color: 'text.secondary' }}>{s.label}</Box>
            <Box sx={{ fontWeight: 600 }}>{s.value}</Box>
            <Box sx={{ width: 40, textAlign: 'right', color: 'text.secondary', fontSize: '.8rem' }}>{total ? `${Math.round((s.value / total) * 100)}%` : '0%'}</Box>
          </Stack>
        ))}
      </Stack>
    </Stack>
  );
}

// A trend line across the whole width of a figure's cell (the dashboard's strip of figures).
// values: numbers, oldest first. The line keeps its thickness however wide the cell is.
export function SparkArea({ values, color = brand.primary.dark, height = 34 }) {
  const gradient = useId();
  const w = 120;
  const max = Math.max(...values, 0);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const points = values.map((value, i) => [(i / Math.max(values.length - 1, 1)) * w, 3 + (1 - (value - min) / span) * (height - 6)]);
  const line = smoothPath(points);
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" aria-hidden style={{ display: 'block', width: '100%', height }} data-spark>
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.16" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${height} L0,${height} Z`} fill={`url(#${gradient})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.7" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// Tiny trend line for a statistic tile. values: numbers, oldest first.
export function Sparkline({ values, color = brand.primary.main, width = 96, height = 36 }) {
  const gradient = useId();
  const max = Math.max(...values, 1);
  const points = values.map((value, i) => [(i / Math.max(values.length - 1, 1)) * width, height - 3 - (value / max) * (height - 6)]);
  const line = smoothPath(points);
  return (
    <svg width={width} height={height} aria-hidden style={{ display: 'block', flexShrink: 0 }}>
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${width},${height} L0,${height} Z`} fill={`url(#${gradient})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
