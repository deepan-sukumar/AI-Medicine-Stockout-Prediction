import React, { useEffect, useState } from 'react';
import {
  Send,
  ShieldCheck,
  AlertTriangle,
  SlidersHorizontal,
  TrendingUp,
  BarChart3,
  MessageSquare,
  ArrowLeftRight,
  Info,
  type LucideIcon,
} from 'lucide-react';
import { api } from '../services/api';
import type {
  DetailedForecastResponse,
  Hospital,
  MedicineCatalogItem,
  MlAccuracyMetrics,
  PredictionsResponse,
  SimulationResponse,
} from '../types/mediforecast';
import { ErrorBanner, LoadingState, PriorityBadge, RiskBadge } from '../components/ui';
import { SimpleLineChart } from '../components/SimpleCharts';

type SubTab = 'predictions' | 'forecast' | 'simulator' | 'accuracy' | 'assistant';

interface Props {
  selectedHospitalId: string;
  hospitals: Hospital[];
  initialSubTab?: string;
}

export const AIIntelligenceWorkspace: React.FC<Props> = ({ selectedHospitalId, hospitals, initialSubTab }) => {
  const [tab, setTab] = useState<SubTab>((initialSubTab as SubTab) || 'predictions');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Predictions + Scenario preset
  const [scenario, setScenario] = useState('normal');
  const [predData, setPredData] = useState<PredictionsResponse | null>(null);
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [catalog, setCatalog] = useState<MedicineCatalogItem[]>([]);

  // Forecast detail state
  const [fcHosp, setFcHosp] = useState(selectedHospitalId !== 'ALL' ? selectedHospitalId : hospitals[0]?.hospitalId || 'HOSP-001');
  const [fcMed, setFcMed] = useState('MED-001');
  const [fcData, setFcData] = useState<DetailedForecastResponse | null>(null);

  // Simulator state
  const [simHosp, setSimHosp] = useState(selectedHospitalId !== 'ALL' ? selectedHospitalId : hospitals[0]?.hospitalId || 'HOSP-001');
  const [simMed, setSimMed] = useState('MED-001');
  const [demandPct, setDemandPct] = useState(20);
  const [delayDays, setDelayDays] = useState(5);
  const [emergencyDaily, setEmergencyDaily] = useState(0);
  const [extraStock, setExtraStock] = useState(0);
  const [transferIn, setTransferIn] = useState(0);
  const [simResult, setSimResult] = useState<SimulationResponse | null>(null);

  // Model Accuracy
  const [metrics, setMetrics] = useState<MlAccuracyMetrics | null>(null);

  // AI Assistant
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'assistant'; text: string; meta?: string }>>([
    {
      role: 'assistant',
      text: 'Welcome to **MediForecast AI Assistant**. Ask me about predicted stock-outs, Paracetamol risk, supply delays, inter-hospital redistribution opportunities, or ML model validation metrics (MAE / RMSE / WAPE).',
      meta: 'Grounded on live forecast engine • Non-clinical operational scope',
    },
  ]);

  const loadPredictions = async (scen = scenario) => {
    setLoading(true);
    setError('');
    try {
      const [pRes, mRes] = await Promise.all([
        api.getPredictions({ hospitalId: selectedHospitalId, scenario: scen }),
        api.getMedicines(selectedHospitalId),
      ]);
      setPredData(pRes);
      setCatalog(mRes.catalog);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPredictions(scenario);
    if (selectedHospitalId !== 'ALL') {
      setFcHosp(selectedHospitalId);
      setSimHosp(selectedHospitalId);
    }
  }, [selectedHospitalId, scenario]);

  useEffect(() => {
    if (tab === 'forecast') {
      const scenObj = predData?.scenarioPresets.find((s) => s.id === scenario);
      api.getDetailedForecast(fcHosp, fcMed, scenObj?.demandMultiplier || 1, scenObj?.extraDelayDays || 0)
        .then(setFcData)
        .catch((e) => setError((e as Error).message));
    } else if (tab === 'accuracy' && !metrics) {
      api.getAccuracyMetrics().then(setMetrics).catch((e) => setError((e as Error).message));
    } else if (tab === 'simulator' && !simResult) {
      runSim();
    }
  }, [tab, fcHosp, fcMed, scenario]);

  const runSim = async (overrides?: Partial<{ demandPct: number; delayDays: number; emergencyDaily: number; extraStock: number; transferIn: number }>) => {
    try {
      const res = await api.simulateScenario({
        hospitalId: simHosp,
        medicineId: simMed,
        demandIncreasePct: overrides?.demandPct ?? demandPct,
        deliveryDelayDays: overrides?.delayDays ?? delayDays,
        emergencyDemandUnitsPerDay: overrides?.emergencyDaily ?? emergencyDaily,
        additionalStockUnits: overrides?.extraStock ?? extraStock,
        transferInUnits: overrides?.transferIn ?? transferIn,
      });
      setSimResult(res);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const sendChat = async (textOverride?: string) => {
    const q = (textOverride ?? chatInput).trim();
    if (!q || chatLoading) return;
    setChatInput('');
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setChatLoading(true);
    try {
      const res = await api.askAssistant(q, selectedHospitalId);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.answer,
          meta: res.blockedBySafetyGuard ? 'Safety Guard Active' : `Source: ${res.source}`,
        },
      ]);
    } catch (e) {
      setMessages((prev) => [...prev, { role: 'assistant', text: `Error: ${(e as Error).message}` }]);
    } finally {
      setChatLoading(false);
    }
  };

  const filteredPreds = (predData?.predictions || []).filter((p) => riskFilter === 'ALL' || p.riskLevel === riskFilter);

  return (
    <div className="space-y-5">
      {/* Sub-navigation inside single AI Intelligence workspace */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-1 gap-1">
          {([
            ['predictions', 'Stock-Out Predictions', AlertTriangle],
            ['forecast', 'Demand Forecast', TrendingUp],
            ['simulator', 'Scenario Simulator', SlidersHorizontal],
            ['accuracy', 'Model Accuracy', BarChart3],
            ['assistant', 'AI Assistant', MessageSquare],
          ] as Array<[SubTab, string, LucideIcon]>).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                tab === id
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon size={13} /> {label}
            </button>
          ))}
        </div>

        {/* Manual seasonal / outbreak assumption selector */}
        {(tab === 'predictions' || tab === 'forecast') && predData && (
          <select
            value={scenario}
            onChange={(e) => setScenario(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
            title="Apply manual seasonal/outbreak scenario assumption"
          >
            {predData.scenarioPresets.map((p) => (
              <option key={p.id} value={p.id}>
                Scenario: {p.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => loadPredictions(scenario)} />}

      {/* 1. STOCK-OUT PREDICTIONS + EXPLAINABLE AI + REDISTRIBUTION */}
      {tab === 'predictions' && (loading ? <LoadingState /> : predData && (
        <div className="space-y-5">
          {/* Risk criteria info strip */}
          <div className="bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 rounded-xl p-3.5 text-xs text-blue-900 dark:text-blue-200 flex flex-wrap items-start gap-2.5">
            <Info size={16} className="shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <span className="font-semibold">Risk Classification Criteria (Synthetic Demo Data):</span>{' '}
              <span><strong>Critical:</strong> {predData.riskCriteria.Critical}</span> ·{' '}
              <span><strong>High:</strong> {predData.riskCriteria.High}</span> ·{' '}
              <span><strong>Medium:</strong> {predData.riskCriteria.Medium}</span> ·{' '}
              <span><strong>Low:</strong> {predData.riskCriteria.Low}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {(['ALL', 'Critical', 'High', 'Medium', 'Low'] as const).map((lvl) => (
                <button
                  key={lvl}
                  onClick={() => setRiskFilter(lvl)}
                  className={`px-3 py-1 rounded-full border font-medium ${
                    riskFilter === lvl
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {lvl === 'ALL' ? `All (${predData.summary.totalEvaluated})` : `${lvl} (${predData.summary.counts[lvl]})`}
                </button>
              ))}
            </div>
            <div className="text-xs text-slate-500">
              Supply delay alerts: <strong className="text-red-600">{predData.summary.supplyDelayAlerts}</strong> · Transfer opportunities: <strong className="text-teal-700 dark:text-teal-400">{predData.summary.redistributionOpportunities}</strong>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="text-left px-4 py-3">Medicine & Hospital</th>
                    <th className="text-right px-3 py-3">Usable Stock</th>
                    <th className="text-right px-3 py-3">7d / 15d / 30d Demand</th>
                    <th className="text-right px-3 py-3">Stock-Out Date</th>
                    <th className="text-left px-3 py-3">Supply Delay Risk</th>
                    <th className="text-left px-3 py-3">Risk</th>
                    <th className="text-left px-4 py-3">Explainable AI Rationale</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredPreds.slice(0, 32).map((p) => (
                    <tr key={`${p.hospitalId}-${p.medicineId}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{p.medicineName}</div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-xs text-slate-500">{p.hospitalShortName}</span>
                          <PriorityBadge priority={p.priority} />
                        </div>
                        <button
                          onClick={() => { setFcHosp(p.hospitalId); setFcMed(p.medicineId); setTab('forecast'); }}
                          className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline mt-1 inline-block"
                        >
                          View Forecast Chart →
                        </button>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-xs">
                        <div className="font-bold text-slate-900 dark:text-slate-100">{p.usableStock.toLocaleString()} {p.unit}</div>
                        {p.expiredDuringHorizon > 0 && (
                          <div className="text-amber-600">{p.expiredDuringHorizon} exp. ≤30d</div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-xs text-slate-700 dark:text-slate-300">
                        {p.forecastTotals.next7Days} / {p.forecastTotals.next15Days} / {p.forecastTotals.next30Days}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-xs">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">~{p.daysRemaining}d</div>
                        <div className="text-slate-500">{p.predictedStockoutDate || '>90 days'}</div>
                      </td>
                      <td className="px-3 py-3 text-xs">
                        {p.daysUntilDelivery !== null ? (
                          <div>
                            <div>Due in <strong>{p.daysUntilDelivery}d</strong></div>
                            {p.deliveryGapDays ? (
                              <span className="text-red-600 dark:text-red-400 font-semibold">Shortage gap: {p.deliveryGapDays}d</span>
                            ) : (
                              <span className="text-emerald-600">Covers gap</span>
                            )}
                          </div>
                        ) : <span className="text-slate-400">No pending PR</span>}
                      </td>
                      <td className="px-3 py-3"><RiskBadge level={p.riskLevel} /></td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400 max-w-xs leading-relaxed">
                        {p.explanation}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {predData.redistributionSuggestions.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex items-center gap-2 mb-3">
                <ArrowLeftRight size={16} className="text-teal-700" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Inter-Hospital Stock Redistribution Opportunities</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {predData.redistributionSuggestions.slice(0, 6).map((s) => (
                  <div key={s.suggestionId} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {s.medicineName}: {s.sourceHospitalShort} → {s.targetHospitalShort} ({s.suggestedQuantity} {s.unit})
                    </div>
                    <p className="text-slate-600 dark:text-slate-400 mt-1">{s.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ))}

      {/* 2. DEMAND FORECASTING & TRAJECTORY */}
      {tab === 'forecast' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center gap-3">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Hospital</label>
              <select value={fcHosp} onChange={(e) => setFcHosp(e.target.value)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                {hospitals.map((h) => <option key={h.hospitalId} value={h.hospitalId}>{h.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Medicine</label>
              <select value={fcMed} onChange={(e) => setFcMed(e.target.value)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                {catalog.map((m) => <option key={m.medicineId} value={m.medicineId}>{m.name}</option>)}
              </select>
            </div>
            {fcData && (
              <div className="ml-auto text-right text-xs">
                <div className="text-slate-500">Forecasting Engine</div>
                <div className="font-mono font-medium text-teal-700 dark:text-teal-400">{fcData.engine}</div>
              </div>
            )}
          </div>

          {fcData && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Usable Stock Today</div>
                  <div className="text-xl font-bold mt-1 tabular-nums">{fcData.usableStock.toLocaleString()} {fcData.unit}</div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Next 7 Days Demand</div>
                  <div className="text-xl font-bold mt-1 tabular-nums">{fcData.totals.next7Days.toLocaleString()}</div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Next 15 Days Demand</div>
                  <div className="text-xl font-bold mt-1 tabular-nums">{fcData.totals.next15Days.toLocaleString()}</div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Next 30 Days Demand</div>
                  <div className="text-xl font-bold mt-1 tabular-nums">{fcData.totals.next30Days.toLocaleString()}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">30-Day Predicted Daily Demand</h3>
                  <p className="text-xs text-slate-500 mb-4">Model forecast vs 7-day Moving Average baseline with holdout-calibrated uncertainty band</p>
                  <SimpleLineChart
                    labels={fcData.forecastSeries.map((p) => p.date.slice(5))}
                    series={[
                      { label: 'Predicted Demand', color: '#0F766E', values: fcData.forecastSeries.map((p) => p.predictedDemand) },
                      { label: 'Moving Avg Baseline', color: '#64748B', dashed: true, values: fcData.forecastSeries.map((p) => p.maBaseline) },
                    ]}
                    band={{
                      lower: fcData.forecastSeries.map((p) => p.lowerBound),
                      upper: fcData.forecastSeries.map((p) => p.upperBound),
                      color: '#0D9488',
                    }}
                  />
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">Expiry-Aware Stock Depletion Trajectory</h3>
                  <p className="text-xs text-slate-500 mb-4">
                    Stock without delivery vs with pending deliveries ({fcData.expiredDuringHorizon} units expire during 30d window)
                  </p>
                  <SimpleLineChart
                    labels={fcData.stockTrajectory.map((p) => `D${p.dayOffset}`)}
                    series={[
                      { label: 'With Pending Deliveries', color: '#16A34A', values: fcData.stockTrajectory.map((p) => p.stockWithDelivery) },
                      { label: 'Without Delivery', color: '#DC2626', dashed: true, values: fcData.stockTrajectory.map((p) => p.stockWithoutDelivery) },
                    ]}
                  />
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* 3. SCENARIO SIMULATOR (Read-Only) */}
      {tab === 'simulator' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Scenario Controls</h3>
              <p className="text-xs text-slate-500">Read-only what-if analysis. Live inventory is never altered.</p>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">Hospital</label>
                <select value={simHosp} onChange={(e) => setSimHosp(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                  {hospitals.map((h) => <option key={h.hospitalId} value={h.hospitalId}>{h.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">Medicine</label>
                <select value={simMed} onChange={(e) => setSimMed(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                  {catalog.map((m) => <option key={m.medicineId} value={m.medicineId}>{m.name}</option>)}
                </select>
              </div>
              <div>
                <div className="flex justify-between mb-1"><span>Demand Increase</span><strong>+{demandPct}%</strong></div>
                <div className="flex gap-1.5 mb-2">
                  {[0, 20, 30, 50].map((v) => (
                    <button key={v} onClick={() => setDemandPct(v)} className={`flex-1 py-1 rounded border ${demandPct === v ? 'bg-teal-700 text-white border-teal-700' : 'border-slate-200 dark:border-slate-700'}`}>+{v}%</button>
                  ))}
                </div>
              </div>
              <div>
                <div className="flex justify-between mb-1"><span>Supplier Delivery Delay</span><strong>+{delayDays} days</strong></div>
                <div className="flex gap-1.5 mb-2">
                  {[0, 5, 10, 15].map((v) => (
                    <button key={v} onClick={() => setDelayDays(v)} className={`flex-1 py-1 rounded border ${delayDays === v ? 'bg-amber-600 text-white border-amber-600' : 'border-slate-200 dark:border-slate-700'}`}>+{v}d</button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Emergency Demand Spike (+units/day)</label>
                <input type="number" min={0} value={emergencyDaily} onChange={(e) => setEmergencyDaily(Number(e.target.value))} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium mb-1">Extra Stock Received</label>
                  <input type="number" min={0} value={extraStock} onChange={(e) => setExtraStock(Number(e.target.value))} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Transfer-In Qty</label>
                  <input type="number" min={0} value={transferIn} onChange={(e) => setTransferIn(Number(e.target.value))} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
                </div>
              </div>
              <button onClick={() => runSim()} className="w-full py-2.5 rounded-lg font-medium bg-teal-700 text-white hover:bg-teal-800">
                Run Scenario Simulation
              </button>
            </div>
          </div>

          <div className="lg:col-span-2 space-y-4">
            {simResult && (
              <>
                <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl px-4 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-200">
                  {simResult.note}
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                    <div className="flex justify-between items-center"><span className="text-xs font-semibold text-slate-500 uppercase">Current Baseline</span><RiskBadge level={simResult.baseline.riskLevel} /></div>
                    <div className="text-2xl font-bold tabular-nums">{simResult.baseline.daysRemaining} days</div>
                    <div className="text-xs text-slate-500">Stock: {simResult.baseline.usableStock} {simResult.unit} · Demand: {simResult.baseline.avgDailyDemand}/d · 30d shortage: {simResult.baseline.shortageQty30d}</div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 border-2 border-teal-600 rounded-xl p-4 space-y-2">
                    <div className="flex justify-between items-center"><span className="text-xs font-semibold text-teal-700 dark:text-teal-400 uppercase">Simulated Result</span><RiskBadge level={simResult.simulated.riskLevel} /></div>
                    <div className="text-2xl font-bold tabular-nums">
                      {simResult.simulated.daysRemaining} days{' '}
                      <span className={`text-sm font-semibold ${simResult.deltaDays < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                        ({simResult.deltaDays >= 0 ? `+${simResult.deltaDays}` : simResult.deltaDays}d)
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">Effective Stock: {simResult.simulated.effectiveStock} {simResult.unit} · Demand: {simResult.simulated.avgDailyDemand}/d · 30d shortage: {simResult.simulated.shortageQty30d}</div>
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <h4 className="text-sm font-semibold mb-3">Baseline vs Simulated Stock Projection</h4>
                  <SimpleLineChart
                    labels={simResult.comparisonSeries.map((c) => `D${c.dayOffset}`)}
                    series={[
                      { label: 'Baseline Stock', color: '#64748B', dashed: true, values: simResult.comparisonSeries.map((c) => c.baselineStock) },
                      { label: 'Simulated Stock', color: '#0F766E', values: simResult.comparisonSeries.map((c) => c.simulatedStock) },
                    ]}
                  />
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <strong>Recommendation:</strong> {simResult.recommendation}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 4. PREDICTION ACCURACY MONITORING (Authentic Time-Aware Holdout Metrics) */}
      {tab === 'accuracy' && (!metrics ? <LoadingState label="Loading time-aware validation metrics..." /> : (
        <div className="space-y-5">
          <div className="bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-3.5 text-xs text-amber-900 dark:text-amber-200">
            <strong>Validation Transparency:</strong> {metrics.disclaimer}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Random Forest MAE</div>
              <div className="text-2xl font-bold mt-1 tabular-nums text-teal-700 dark:text-teal-400">{metrics.models.randomForest.mae}</div>
              <div className="text-xs text-slate-500">vs MA Baseline: {metrics.models.movingAverage.mae}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Random Forest RMSE</div>
              <div className="text-2xl font-bold mt-1 tabular-nums text-teal-700 dark:text-teal-400">{metrics.models.randomForest.rmse}</div>
              <div className="text-xs text-slate-500">vs MA Baseline: {metrics.models.movingAverage.rmse}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Random Forest WAPE</div>
              <div className="text-2xl font-bold mt-1 tabular-nums text-emerald-600">{metrics.models.randomForest.wape}%</div>
              <div className="text-xs text-slate-500">vs MA Baseline: {metrics.models.movingAverage.wape}%</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Chronological Split</div>
              <div className="text-lg font-bold mt-1">{metrics.splitDate}</div>
              <div className="text-xs text-slate-500">{metrics.trainSamples} train / {metrics.testSamples} test</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold mb-1">Holdout Actual vs Predicted (Paracetamol — DGH Central)</h3>
              <p className="text-xs text-slate-500 mb-4">Unseen chronological test window</p>
              <SimpleLineChart
                labels={metrics.sampleHoldoutSeries.map((s) => s.date.slice(5))}
                series={[
                  { label: 'Actual Consumption', color: '#0F172A', values: metrics.sampleHoldoutSeries.map((s) => s.actual) },
                  { label: 'Random Forest', color: '#0D9488', values: metrics.sampleHoldoutSeries.map((s) => s.rfPredicted) },
                  { label: '7d Moving Avg', color: '#D97706', dashed: true, values: metrics.sampleHoldoutSeries.map((s) => s.maPredicted) },
                ]}
              />
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold mb-3">Top Feature Importances (Random Forest)</h3>
              <div className="space-y-2.5">
                {metrics.featureImportances.slice(0, 8).map((f) => (
                  <div key={f.feature}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-mono text-slate-700 dark:text-slate-300">{f.feature}</span>
                      <span className="tabular-nums text-slate-500">{(f.importance * 100).toFixed(1)}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full bg-teal-600" style={{ width: `${Math.min(100, f.importance * 160)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ))}

      {/* 5. EXPLAINABLE AI ASSISTANT */}
      {tab === 'assistant' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col h-[560px]">
          <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <ShieldCheck size={17} className="text-teal-700" />
              MediForecast AI Operational Assistant
            </div>
            <span className="text-[11px] text-slate-500">Clinical advice blocked by safety guard</span>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.map((m, idx) => (
              <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] rounded-xl px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                }`}>
                  {m.text}
                  {m.meta && <div className="text-[10px] opacity-70 mt-2 pt-1.5 border-t border-slate-200/50 dark:border-slate-700">{m.meta}</div>}
                </div>
              </div>
            ))}
            {chatLoading && <div className="text-xs text-slate-500">Analyzing live stock-out predictions...</div>}
          </div>

          <div className="px-5 py-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
            {[
              'Why is Paracetamol at critical risk?',
              'Which medicines have delayed deliveries?',
              'Recommend inter-hospital stock transfers',
              'Show model accuracy metrics (MAE, RMSE, WAPE)',
            ].map((prompt) => (
              <button
                key={prompt}
                onClick={() => sendChat(prompt)}
                className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950/50 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
              >
                {prompt}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => { e.preventDefault(); sendChat(); }}
            className="p-3 border-t border-slate-200 dark:border-slate-800 flex gap-2"
          >
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask about stock-out risks, delivery delays, transfers, or model validation..."
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
            />
            <button disabled={chatLoading} type="submit" className="px-4 py-2 rounded-lg bg-teal-700 text-white hover:bg-teal-800 inline-flex items-center gap-1.5 text-sm font-medium disabled:opacity-50">
              <Send size={14} /> Send
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
