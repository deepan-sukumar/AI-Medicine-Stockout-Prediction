import React from 'react';
import type { HospitalRiskSummary, RiskLevel } from '../types/mediforecast';

/**
 * Simple horizontal availability breakdown bar + donut summary (no extra chart libs).
 */
export const AvailabilityOverviewChart: React.FC<{ counts: Record<RiskLevel, number> }> = ({ counts }) => {
  const total = Math.max(1, counts.Critical + counts.High + counts.Medium + counts.Low);
  const items: Array<{ label: RiskLevel; count: number; color: string; bg: string }> = [
    { label: 'Critical', count: counts.Critical, color: '#DC2626', bg: 'bg-red-600' },
    { label: 'High', count: counts.High, color: '#EA580C', bg: 'bg-orange-500' },
    { label: 'Medium', count: counts.Medium, color: '#D97706', bg: 'bg-amber-500' },
    { label: 'Low', count: counts.Low, color: '#16A34A', bg: 'bg-emerald-600' },
  ];

  // SVG Donut math
  const r = 42;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-32 h-32 shrink-0">
        <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
          <circle cx="55" cy="55" r={r} fill="none" stroke="currentColor" strokeWidth="14" className="text-slate-100 dark:text-slate-800" />
          {items.map((item) => {
            const frac = item.count / total;
            const dash = frac * circ;
            const currOffset = offset;
            offset += dash;
            if (item.count === 0) return null;
            return (
              <circle
                key={item.label}
                cx="55"
                cy="55"
                r={r}
                fill="none"
                stroke={item.color}
                strokeWidth="14"
                strokeDasharray={`${dash} ${circ - dash}`}
                strokeDashoffset={-currOffset}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">{total}</span>
          <span className="text-[10px] text-slate-500 dark:text-slate-400">Stock Pairs</span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2.5">
        {items.map((item) => {
          const pct = Math.round((item.count / total) * 100);
          return (
            <div key={item.label}>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                  <span className={`w-2.5 h-2.5 rounded-sm ${item.bg}`} />
                  {item.label} Risk
                </span>
                <span className="text-slate-600 dark:text-slate-400 tabular-nums">
                  {item.count} ({pct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className={`h-full rounded-full ${item.bg}`} style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/**
 * Hospital-wise stacked shortage risk comparison chart.
 */
export const HospitalComparisonChart: React.FC<{ data: HospitalRiskSummary[] }> = ({ data }) => {
  if (!data.length) return null;
  return (
    <div className="space-y-4">
      {data.map((h) => {
        const tot = Math.max(1, h.totalMedicines);
        return (
          <div key={h.hospitalId} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <div>
                <span className="font-semibold text-slate-800 dark:text-slate-100">{h.shortName}</span>
                <span className="text-slate-500 dark:text-slate-400 ml-2">Avg {h.avgDaysCover}d cover</span>
              </div>
              <div className="flex items-center gap-2 text-[11px] tabular-nums">
                <span className="text-red-600 dark:text-red-400 font-medium">{h.criticalCount} Crit</span>
                <span className="text-orange-600 dark:text-orange-400 font-medium">{h.highCount} High</span>
                <span className="text-amber-600 dark:text-amber-400">{h.mediumCount} Med</span>
                <span className="text-emerald-600 dark:text-emerald-400">{h.lowCount} Low</span>
              </div>
            </div>
            <div className="flex h-4 w-full rounded-md overflow-hidden bg-slate-100 dark:bg-slate-800">
              {h.criticalCount > 0 && <div className="bg-red-600" style={{ width: `${(h.criticalCount / tot) * 100}%` }} title={`Critical: ${h.criticalCount}`} />}
              {h.highCount > 0 && <div className="bg-orange-500" style={{ width: `${(h.highCount / tot) * 100}%` }} title={`High: ${h.highCount}`} />}
              {h.mediumCount > 0 && <div className="bg-amber-400" style={{ width: `${(h.mediumCount / tot) * 100}%` }} title={`Medium: ${h.mediumCount}`} />}
              {h.lowCount > 0 && <div className="bg-emerald-500" style={{ width: `${(h.lowCount / tot) * 100}%` }} title={`Low: ${h.lowCount}`} />}
            </div>
          </div>
        );
      })}
    </div>
  );
};

/**
 * Multi-series SVG line chart used for Demand Forecast, Stock Trajectory, Scenario Comparison & Holdout Accuracy.
 */
export interface LineSeries {
  label: string;
  color: string;
  dashed?: boolean;
  values: number[];
}

export const SimpleLineChart: React.FC<{
  labels: string[];
  series: LineSeries[];
  height?: number;
  yUnit?: string;
  band?: { lower: number[]; upper: number[]; color: string };
}> = ({ labels, series, height = 220, yUnit = '', band }) => {
  const width = 640;
  const padL = 48;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const allVals = series.flatMap((s) => s.values);
  if (band) allVals.push(...band.upper, ...band.lower);
  const maxVal = Math.max(10, ...allVals) * 1.1;
  const minVal = 0;

  const n = Math.max(1, labels.length);
  const xOf = (idx: number) => padL + (n === 1 ? innerW / 2 : (idx / (n - 1)) * innerW);
  const yOf = (val: number) => padT + innerH - ((val - minVal) / Math.max(1, maxVal - minVal)) * innerH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(minVal + t * (maxVal - minVal)));
  const xStep = Math.max(1, Math.floor(n / 6));

  let bandPath = '';
  if (band && band.upper.length === n && band.lower.length === n) {
    const top = band.upper.map((v, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
    const bot = [...band.lower]
      .reverse()
      .map((v, i) => `L${xOf(n - 1 - i).toFixed(1)},${yOf(v).toFixed(1)}`)
      .join(' ');
    bandPath = `${top} ${bot} Z`;
  }

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-4 mb-2 text-xs text-slate-600 dark:text-slate-300">
        {series.map((s) => (
          <span key={s.label} className="inline-flex items-center gap-1.5">
            <span
              className="w-4 h-0.5 inline-block"
              style={{
                backgroundColor: s.dashed ? 'transparent' : s.color,
                borderTop: s.dashed ? `2px dashed ${s.color}` : 'none',
              }}
            />
            {s.label}
          </span>
        ))}
        {band && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm inline-block opacity-25" style={{ backgroundColor: band.color }} />
            Uncertainty Band
          </span>
        )}
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
        {/* Grid lines */}
        {yTicks.map((tv) => (
          <g key={tv}>
            <line
              x1={padL}
              y1={yOf(tv)}
              x2={width - padR}
              y2={yOf(tv)}
              stroke="currentColor"
              className="text-slate-200 dark:text-slate-800"
              strokeWidth="1"
            />
            <text
              x={padL - 8}
              y={yOf(tv) + 4}
              textAnchor="end"
              className="fill-slate-500 dark:fill-slate-400 text-[10px]"
            >
              {tv >= 1000 ? `${(tv / 1000).toFixed(1)}k` : tv}
              {yUnit}
            </text>
          </g>
        ))}

        {/* Band */}
        {bandPath && <path d={bandPath} fill={band?.color} fillOpacity="0.14" />}

        {/* Lines */}
        {series.map((s) => {
          const d = s.values
            .map((v, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`)
            .join(' ');
          return (
            <path
              key={s.label}
              d={d}
              fill="none"
              stroke={s.color}
              strokeWidth="2.2"
              strokeDasharray={s.dashed ? '5 4' : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}

        {/* X ticks */}
        {labels.map((lbl, i) => {
          if (i !== 0 && i !== n - 1 && i % xStep !== 0) return null;
          return (
            <text
              key={`${lbl}-${i}`}
              x={xOf(i)}
              y={height - 10}
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[10px]"
            >
              {lbl}
            </text>
          );
        })}
      </svg>
    </div>
  );
};
