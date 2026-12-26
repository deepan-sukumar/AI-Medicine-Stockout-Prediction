import React, { useEffect, useState } from 'react';
import {
  Building2,
  Pill,
  AlertTriangle,
  Clock,
  ClipboardList,
  Truck,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { api } from '../services/api';
import type { DashboardSummary, RiskLevel, WorkspaceId } from '../types/mediforecast';
import { KpiCard, RiskBadge, PriorityBadge, LoadingState, ErrorBanner } from '../components/ui';
import { AvailabilityOverviewChart, HospitalComparisonChart } from '../components/SimpleCharts';

interface Props {
  selectedHospitalId: string;
  onNavigate: (ws: WorkspaceId, subTab?: string) => void;
  refreshTick: number;
}

export const DashboardWorkspace: React.FC<Props> = ({ selectedHospitalId, onNavigate, refreshTick }) => {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getDashboardSummary(selectedHospitalId);
      setData(res);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [selectedHospitalId, refreshTick]);

  if (loading) return <LoadingState label="Loading hospital stock-out overview..." />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!data) return null;

  const { kpis } = data;
  const riskCellColor: Record<RiskLevel, string> = {
    Critical: 'bg-red-600 text-white',
    High: 'bg-orange-500 text-white',
    Medium: 'bg-amber-300 text-amber-950',
    Low: 'bg-emerald-500 text-white',
  };

  // Build Hospital x Medicine heatmap lookup
  const cellMap = new Map(data.heatmapMatrix.map((c) => [`${c.hospitalId}__${c.medicineId}`, c]));
  const visibleMeds = data.medicines.slice(0, 12);

  return (
    <div className="space-y-6">
      {/* KPI Row — 6 crisp, non-duplicate cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <KpiCard
          label="Hospitals Monitored"
          value={kpis.totalHospitalsMonitored}
          sub={data.scope === 'ALL' ? 'District-wide view' : 'Assigned facility'}
          icon={<Building2 size={18} />}
        />
        <KpiCard
          label="Total Medicines"
          value={kpis.totalMedicines}
          sub="Essential catalog"
          icon={<Pill size={18} />}
          tone="info"
        />
        <KpiCard
          label="Critical Risk Items"
          value={kpis.criticalRiskCount}
          sub={`${kpis.highRiskCount} high risk`}
          icon={<AlertTriangle size={18} />}
          tone={kpis.criticalRiskCount > 0 ? 'danger' : 'success'}
        />
        <KpiCard
          label="Predicted Stock-Outs"
          value={kpis.predictedStockouts14d}
          sub="Within next 14 days"
          icon={<Clock size={18} />}
          tone={kpis.predictedStockouts14d > 0 ? 'warning' : 'success'}
        />
        <KpiCard
          label="Pending Procurement"
          value={kpis.pendingProcurementRequests}
          sub={`${kpis.pendingTransfers} transfers pending`}
          icon={<ClipboardList size={18} />}
          tone="warning"
        />
        <KpiCard
          label="Upcoming Deliveries"
          value={kpis.upcomingDeliveries}
          sub={`${kpis.delayedDeliveries} delayed`}
          icon={<Truck size={18} />}
          tone={kpis.delayedDeliveries > 0 ? 'danger' : 'default'}
        />
      </div>

      {/* Availability Overview + Hospital-wise Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Medicine Stock Availability Overview</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Distribution by expiry-aware stock-out risk tier</p>
            </div>
            <button onClick={load} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800" title="Refresh">
              <RefreshCw size={14} />
            </button>
          </div>
          <AvailabilityOverviewChart counts={data.availabilityOverview} />
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Hospital-Wise Shortage Comparison</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Risk counts and average days of usable cover per hospital</p>
            </div>
            <button
              onClick={() => onNavigate('ai', 'predictions')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1"
            >
              AI Predictions <ArrowRight size={12} />
            </button>
          </div>
          <HospitalComparisonChart data={data.hospitalSummary} />
        </div>
      </div>

      {/* Shortage Heatmap */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">District Shortage Risk Heatmap</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Days of usable stock remaining across hospitals (expiry-adjusted)</p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-600" /> Critical</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-orange-500" /> High</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-300" /> Medium</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-500" /> Low</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[680px]">
            <thead>
              <tr>
                <th className="text-left py-2 pr-3 font-medium text-slate-500 dark:text-slate-400">Medicine</th>
                {data.hospitals.map((h) => (
                  <th key={h.hospitalId} className="text-center py-2 px-2 font-medium text-slate-700 dark:text-slate-300">
                    {h.shortName}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleMeds.map((med) => (
                <tr key={med.medicineId} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="py-2 pr-3 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <span>{med.name}</span>
                      <PriorityBadge priority={med.priority} />
                    </div>
                  </td>
                  {data.hospitals.map((h) => {
                    const cell = cellMap.get(`${h.hospitalId}__${med.medicineId}`);
                    if (!cell) {
                      return <td key={h.hospitalId} className="p-1 text-center text-slate-300">—</td>;
                    }
                    return (
                      <td key={h.hospitalId} className="p-1">
                        <div
                          className={`rounded-md py-1.5 px-2 text-center font-semibold tabular-nums ${riskCellColor[cell.riskLevel]}`}
                          title={`${h.shortName} • ${med.name}: ${cell.usableStock} usable units, ~${cell.daysRemaining} days left (${cell.riskLevel})`}
                        >
                          {cell.daysRemaining > 60 ? '60+d' : `${Math.round(cell.daysRemaining)}d`}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* High-Risk Medicines & Upcoming Shortage Predictions */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">High-Risk Medicines & Upcoming Shortages</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Sorted by risk severity, medicine priority, and days remaining</p>
          </div>
          <button
            onClick={() => onNavigate('supply', 'recommendations')}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800 transition-colors"
          >
            Review Reorder & Transfers
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="text-left px-5 py-3">Medicine</th>
                <th className="text-left px-4 py-3">Hospital</th>
                <th className="text-right px-4 py-3">Usable Stock</th>
                <th className="text-right px-4 py-3">Daily Demand</th>
                <th className="text-right px-4 py-3">Stock-Out In</th>
                <th className="text-left px-4 py-3">Next Delivery</th>
                <th className="text-left px-4 py-3">Risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.highRiskMedicines.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-sm text-slate-500">
                    No high or critical stock-out risks detected in the current scope.
                  </td>
                </tr>
              ) : (
                data.highRiskMedicines.map((item) => (
                  <tr key={`${item.hospitalId}-${item.medicineId}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{item.medicineName}</div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-xs text-slate-500">{item.category}</span>
                        <PriorityBadge priority={item.priority} />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300 text-xs font-medium">{item.hospitalShortName}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-800 dark:text-slate-200">
                      {item.usableStock.toLocaleString()} <span className="text-xs text-slate-500">{item.unit}</span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-400">
                      {item.avgDailyDemand}/d
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">~{item.daysRemaining} days</div>
                      {item.predictedStockoutDate && (
                        <div className="text-[11px] text-slate-500">{item.predictedStockoutDate}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {item.daysUntilDelivery !== null ? (
                        <div>
                          <span className={item.deliveryGapDays ? 'text-red-600 dark:text-red-400 font-semibold' : 'text-slate-700 dark:text-slate-300'}>
                            {item.daysUntilDelivery}d ({item.nextPurchaseRequestId})
                          </span>
                          {item.deliveryGapDays ? (
                            <div className="text-[11px] text-red-600 dark:text-red-400">+{item.deliveryGapDays}d gap after stock-out</div>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-slate-400">None scheduled</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <RiskBadge level={item.riskLevel} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Synthetic data transparency footer */}
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Demonstration notice: Figures are computed live from a single synthetic multi-hospital dataset (Reference date: {data.referenceDate}). All risk classifications use expiry-aware usable stock and supplier lead time rules.
      </p>
    </div>
  );
};
