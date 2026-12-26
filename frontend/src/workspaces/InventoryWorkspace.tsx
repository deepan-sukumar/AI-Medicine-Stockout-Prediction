import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Plus,
  PackagePlus,
  Activity,
  Edit3,
  Eye,
} from 'lucide-react';
import { api } from '../services/api';
import type {
  AuthUser,
  BatchRow,
  ConsumptionRecord,
  Hospital,
  InventoryRow,
  MedicineCatalogItem,
  PriorityLevel,
  StockMovement,
  Supplier,
} from '../types/mediforecast';
import { ErrorBanner, LoadingState, Modal, PriorityBadge, RiskBadge, StatusBadge } from '../components/ui';

type SubTab = 'medicines' | 'batches' | 'consumption' | 'movements';

interface Props {
  user: AuthUser;
  selectedHospitalId: string;
  hospitals: Hospital[];
  initialSubTab?: string;
  onDataChanged: () => void;
}

export const InventoryWorkspace: React.FC<Props> = ({
  user,
  selectedHospitalId,
  hospitals,
  initialSubTab,
  onDataChanged,
}) => {
  const [tab, setTab] = useState<SubTab>((initialSubTab as SubTab) || 'medicines');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [inventory, setInventory] = useState<InventoryRow[]>([]);
  const [catalog, setCatalog] = useState<MedicineCatalogItem[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [consumption, setConsumption] = useState<ConsumptionRecord[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);

  // Filters
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'risk' | 'name' | 'stock' | 'days'>('days');

  // Modals
  const [showAddMed, setShowAddMed] = useState(false);
  const [editingMed, setEditingMed] = useState<MedicineCatalogItem | null>(null);
  const [showIntake, setShowIntake] = useState<InventoryRow | null>(null);
  const [showConsume, setShowConsume] = useState<InventoryRow | null>(null);
  const [detailRow, setDetailRow] = useState<InventoryRow | null>(null);

  const canWriteInventory = user.role !== 'procurement_officer';

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [medRes, batRes, conRes, movRes, supRes] = await Promise.all([
        api.getMedicines(selectedHospitalId),
        api.getBatches(selectedHospitalId),
        api.getConsumption(selectedHospitalId),
        api.getStockMovements(selectedHospitalId),
        api.getSuppliers(),
      ]);
      setInventory(medRes.inventory);
      setCatalog(medRes.catalog);
      setCategories(medRes.categories);
      setBatches(batRes.batches);
      setConsumption(conRes.records);
      setMovements(movRes.movements);
      setSuppliers(supRes.suppliers);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [selectedHospitalId]);

  const notify = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3500);
  };

  const filteredInv = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = inventory.filter((i) => {
      if (q && !`${i.medicineName} ${i.genericName} ${i.category} ${i.hospitalShortName}`.toLowerCase().includes(q)) return false;
      if (catFilter !== 'ALL' && i.category !== catFilter) return false;
      if (riskFilter !== 'ALL' && i.riskLevel !== riskFilter) return false;
      return true;
    });
    const rOrder = { Critical: 4, High: 3, Medium: 2, Low: 1 };
    list.sort((a, b) => {
      if (sortBy === 'name') return a.medicineName.localeCompare(b.medicineName);
      if (sortBy === 'stock') return a.usableStock - b.usableStock;
      if (sortBy === 'risk') return rOrder[b.riskLevel] - rOrder[a.riskLevel] || a.daysRemaining - b.daysRemaining;
      return a.daysRemaining - b.daysRemaining;
    });
    return list;
  }, [inventory, search, catFilter, riskFilter, sortBy]);

  const filteredBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return batches.filter((b) => !q || `${b.medicineName} ${b.batchNumber} ${b.hospitalShortName}`.toLowerCase().includes(q));
  }, [batches, search]);

  return (
    <div className="space-y-5">
      {/* Workspace sub-tabs & quick actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-1 gap-1">
          {([
            ['medicines', 'Medicines & Stock'],
            ['batches', 'Batches & Expiry'],
            ['consumption', 'Daily Consumption'],
            ['movements', 'Stock Adjustments'],
          ] as Array<[SubTab, string]>).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                tab === id
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {canWriteInventory && (
            <button
              onClick={() => setShowAddMed(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800"
            >
              <Plus size={14} /> Add Medicine
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 px-4 py-2.5 rounded-lg text-xs font-medium">
          {feedback}
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={loadAll} />}

      {/* Search & filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search medicines, categories, batches..."
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
          />
        </div>
        {tab === 'medicines' && (
          <>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <option value="ALL">All Categories</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <option value="ALL">All Risks</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'risk' | 'name' | 'stock' | 'days')}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <option value="days">Sort: Days Left</option>
              <option value="risk">Sort: Risk Level</option>
              <option value="stock">Sort: Lowest Stock</option>
              <option value="name">Sort: Name A–Z</option>
            </select>
          </>
        )}
      </div>

      {loading ? (
        <LoadingState />
      ) : tab === 'medicines' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 uppercase">
                <tr>
                  <th className="text-left px-4 py-3">Medicine</th>
                  <th className="text-left px-3 py-3">Hospital</th>
                  <th className="text-left px-3 py-3">Priority</th>
                  <th className="text-right px-3 py-3">Usable Stock</th>
                  <th className="text-right px-3 py-3">Daily Avg</th>
                  <th className="text-right px-3 py-3">Days Left</th>
                  <th className="text-left px-3 py-3">Risk</th>
                  <th className="text-right px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredInv.map((row) => {
                  const catItem = catalog.find((c) => c.medicineId === row.medicineId);
                  return (
                    <tr key={row.inventoryId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{row.medicineName}</div>
                        <div className="text-xs text-slate-500">
                          {row.category}
                          {row.expiredStock > 0 && (
                            <span className="ml-2 text-red-600 dark:text-red-400 font-medium">
                              ({row.expiredStock} expired excluded)
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-700 dark:text-slate-300">{row.hospitalShortName}</td>
                      <td className="px-3 py-3"><PriorityBadge priority={row.priority} /></td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{row.usableStock.toLocaleString()}</span>
                        <span className="text-xs text-slate-500 ml-1">{row.unit}</span>
                        {row.expiringIn30Days > 0 && (
                          <div className="text-[11px] text-amber-600 dark:text-amber-400">{row.expiringIn30Days} expiring ≤30d</div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-600 dark:text-slate-400">{row.avgDailyDemand}/d</td>
                      <td className="px-3 py-3 text-right tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        ~{row.daysRemaining}d
                      </td>
                      <td className="px-3 py-3"><RiskBadge level={row.riskLevel} /></td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => setDetailRow(row)}
                            title="View details & batches"
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Eye size={14} />
                          </button>
                          {canWriteInventory && (
                            <>
                              <button
                                onClick={() => setShowIntake(row)}
                                title="Stock intake (add batch)"
                                className="p-1.5 rounded-md text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50"
                              >
                                <PackagePlus size={14} />
                              </button>
                              <button
                                onClick={() => setShowConsume(row)}
                                title="Record daily consumption"
                                className="p-1.5 rounded-md text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50"
                              >
                                <Activity size={14} />
                              </button>
                              {catItem && (
                                <button
                                  onClick={() => setEditingMed(catItem)}
                                  title="Edit medicine metadata & priority"
                                  className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <Edit3 size={14} />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'batches' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 uppercase">
                <tr>
                  <th className="text-left px-4 py-3">Batch #</th>
                  <th className="text-left px-4 py-3">Medicine</th>
                  <th className="text-left px-3 py-3">Hospital</th>
                  <th className="text-right px-3 py-3">Quantity</th>
                  <th className="text-left px-3 py-3">Expiry Date</th>
                  <th className="text-right px-3 py-3">Days Left</th>
                  <th className="text-left px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredBatches.map((b) => (
                  <tr key={b.batchId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-700 dark:text-slate-300">{b.batchNumber}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">{b.medicineName}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-400">{b.hospitalShortName || b.hospitalId}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-medium">{b.quantity.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-700 dark:text-slate-300">{b.expiryDate}</td>
                    <td className={`px-3 py-2.5 text-right tabular-nums text-xs font-semibold ${(b.daysToExpiry ?? 0) < 0 ? 'text-red-600' : (b.daysToExpiry ?? 0) <= 30 ? 'text-amber-600' : 'text-slate-600 dark:text-slate-400'}`}>
                      {(b.daysToExpiry ?? 0) < 0 ? `Expired (${b.daysToExpiry}d)` : `${b.daysToExpiry}d`}
                    </td>
                    <td className="px-4 py-2.5"><StatusBadge status={b.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'consumption' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 uppercase">
                <tr>
                  <th className="text-left px-4 py-3">Date</th>
                  <th className="text-left px-4 py-3">Medicine</th>
                  <th className="text-left px-3 py-3">Hospital</th>
                  <th className="text-right px-3 py-3">Qty Consumed</th>
                  <th className="text-right px-3 py-3">OPD Volume</th>
                  <th className="text-left px-4 py-3">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {consumption.slice(0, 80).map((c) => (
                  <tr key={c.recordId}>
                    <td className="px-4 py-2.5 text-xs text-slate-700 dark:text-slate-300 tabular-nums">{c.date}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">{c.medicineName}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-400">{hospitals.find((h) => h.hospitalId === c.hospitalId)?.shortName || c.hospitalId}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{c.quantityConsumed}</td>
                    <td className="px-3 py-2.5 text-right text-xs text-slate-500 tabular-nums">{c.patientVolumeAggregate}</td>
                    <td className="px-4 py-2.5"><StatusBadge status={c.source === 'USER_RECORDED' ? 'Recorded' : 'Synthetic Demo'} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 uppercase">
                <tr>
                  <th className="text-left px-4 py-3">Date</th>
                  <th className="text-left px-3 py-3">Type</th>
                  <th className="text-left px-4 py-3">Medicine</th>
                  <th className="text-right px-3 py-3">Qty Change</th>
                  <th className="text-left px-3 py-3">By</th>
                  <th className="text-left px-4 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {movements.slice(0, 80).map((m) => (
                  <tr key={m.movementId}>
                    <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">{m.date}</td>
                    <td className="px-3 py-2.5"><StatusBadge status={m.type.replace('_', ' ')} /></td>
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">{m.medicineName}</td>
                    <td className={`px-3 py-2.5 text-right font-semibold tabular-nums ${m.quantity >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                      {m.quantity >= 0 ? `+${m.quantity}` : m.quantity}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-400">{m.recordedBy}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">{m.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Medicine Modal */}
      {(showAddMed || editingMed) && (
        <MedicineFormModal
          existing={editingMed}
          suppliers={suppliers}
          hospitals={hospitals}
          defaultHospitalId={selectedHospitalId !== 'ALL' ? selectedHospitalId : hospitals[0]?.hospitalId || 'HOSP-001'}
          onClose={() => { setShowAddMed(false); setEditingMed(null); }}
          onSaved={(msg) => { setShowAddMed(false); setEditingMed(null); notify(msg); loadAll(); onDataChanged(); }}
        />
      )}

      {/* Stock Intake Modal */}
      {showIntake && (
        <IntakeModal
          row={showIntake}
          onClose={() => setShowIntake(null)}
          onSaved={(msg) => { setShowIntake(null); notify(msg); loadAll(); onDataChanged(); }}
        />
      )}

      {/* Record Daily Consumption Modal */}
      {showConsume && (
        <ConsumptionModal
          row={showConsume}
          onClose={() => setShowConsume(null)}
          onSaved={(msg) => { setShowConsume(null); notify(msg); loadAll(); onDataChanged(); }}
        />
      )}

      {/* Medicine Details Drawer Modal */}
      {detailRow && (
        <Modal
          title={detailRow.medicineName}
          subtitle={`${detailRow.hospitalName} • ${detailRow.category}`}
          onClose={() => setDetailRow(null)}
          maxWidth="max-w-2xl"
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
                <div className="text-slate-500">Usable Stock</div>
                <div className="text-base font-bold mt-0.5">{detailRow.usableStock} {detailRow.unit}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
                <div className="text-slate-500">Avg Daily Demand</div>
                <div className="text-base font-bold mt-0.5">{detailRow.avgDailyDemand}/day</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
                <div className="text-slate-500">Predicted Stock-Out</div>
                <div className="text-base font-bold mt-0.5">~{detailRow.daysRemaining} days</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
                <div className="text-slate-500">Storage</div>
                <div className="text-sm font-semibold mt-1">{detailRow.storage}</div>
              </div>
            </div>
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Batches at this Hospital (FEFO order)</h4>
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                {batches.filter((b) => b.hospitalId === detailRow.hospitalId && b.medicineId === detailRow.medicineId).map((b) => (
                  <div key={b.batchId} className="flex items-center justify-between px-3 py-2 text-xs">
                    <div>
                      <span className="font-mono font-medium">{b.batchNumber}</span>
                      <span className="text-slate-500 ml-2">Exp: {b.expiryDate}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-semibold tabular-nums">{b.quantity} {detailRow.unit}</span>
                      <StatusBadge status={b.status} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

const MedicineFormModal: React.FC<{
  existing: MedicineCatalogItem | null;
  suppliers: Supplier[];
  hospitals: Hospital[];
  defaultHospitalId: string;
  onClose: () => void;
  onSaved: (msg: string) => void;
}> = ({ existing, suppliers, hospitals, defaultHospitalId, onClose, onSaved }) => {
  const [name, setName] = useState(existing?.name || '');
  const [genericName, setGenericName] = useState(existing?.genericName || '');
  const [category, setCategory] = useState(existing?.category || 'Analgesics & Antipyretics');
  const [unit, setUnit] = useState(existing?.unit || 'Tablets');
  const [priority, setPriority] = useState<PriorityLevel>(existing?.priority || 'Essential');
  const [supplierId, setSupplierId] = useState(existing?.supplierId || suppliers[0]?.supplierId || 'SUP-001');
  const [leadTimeDays, setLeadTimeDays] = useState(existing?.leadTimeDays || 10);
  const [unitCost, setUnitCost] = useState(existing?.unitCost || 5);
  const [initialQty, setInitialQty] = useState(0);
  const [hospitalId, setHospitalId] = useState(defaultHospitalId);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr('');
    try {
      if (existing) {
        await api.updateMedicine(existing.medicineId, { name, genericName, category, unit, priority, supplierId, leadTimeDays: Number(leadTimeDays), unitCost: Number(unitCost) });
        onSaved(`Updated ${name}.`);
      } else {
        await api.createMedicine({ name, genericName, category, unit, priority, supplierId, leadTimeDays: Number(leadTimeDays), unitCost: Number(unitCost), initialQty: Number(initialQty), hospitalId });
        onSaved(`Added ${name} to hospital catalog.`);
      }
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={existing ? 'Edit Medicine' : 'Add New Medicine'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-sm">
        {err && <div className="text-xs text-red-600 bg-red-50 p-2 rounded">{err}</div>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Medicine Name</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Generic Name</label>
            <input value={genericName} onChange={(e) => setGenericName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Category</label>
            <input required value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Priority Level</label>
            <select value={priority} onChange={(e) => setPriority(e.target.value as PriorityLevel)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
              <option value="Critical">Critical</option>
              <option value="Essential">Essential</option>
              <option value="Routine">Routine</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Unit</label>
            <input required value={unit} onChange={(e) => setUnit(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Primary Supplier</label>
            <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
              {suppliers.map((s) => <option key={s.supplierId} value={s.supplierId}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Lead Time (days)</label>
            <input type="number" min={1} value={leadTimeDays} onChange={(e) => setLeadTimeDays(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
          {!existing && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Initial Hospital</label>
                <select value={hospitalId} onChange={(e) => setHospitalId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
                  {hospitals.map((h) => <option key={h.hospitalId} value={h.hospitalId}>{h.shortName}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Initial Stock Qty</label>
                <input type="number" min={0} value={initialQty} onChange={(e) => setInitialQty(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
              </div>
            </>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Unit Cost (INR)</label>
            <input type="number" step="0.1" min={0} value={unitCost} onChange={(e) => setUnitCost(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-3">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700">Cancel</button>
          <button disabled={saving} type="submit" className="px-4 py-2 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50">
            {saving ? 'Saving...' : existing ? 'Save Changes' : 'Add Medicine'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const IntakeModal: React.FC<{ row: InventoryRow; onClose: () => void; onSaved: (msg: string) => void }> = ({ row, onClose, onSaved }) => {
  const [quantity, setQuantity] = useState(200);
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 240);
    return d.toISOString().slice(0, 10);
  });
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr('');
    try {
      await api.intakeStock({ hospitalId: row.hospitalId, medicineId: row.medicineId, quantity: Number(quantity), batchNumber, expiryDate, notes });
      onSaved(`Added ${quantity} ${row.unit} of ${row.medicineName} to ${row.hospitalShortName}.`);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Stock Intake" subtitle={`${row.medicineName} • ${row.hospitalShortName}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-sm">
        {err && <div className="text-xs text-red-600 bg-red-50 p-2 rounded">{err}</div>}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Quantity ({row.unit})</label>
            <input required type="number" min={1} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Batch Number</label>
            <input placeholder="Auto if empty" value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Expiry Date</label>
          <input required type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Notes</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Receipt reference or store rack" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700">Cancel</button>
          <button disabled={saving} type="submit" className="px-4 py-2 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800">
            {saving ? 'Adding...' : 'Record Intake'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const ConsumptionModal: React.FC<{ row: InventoryRow; onClose: () => void; onSaved: (msg: string) => void }> = ({ row, onClose, onSaved }) => {
  const [quantityConsumed, setQuantityConsumed] = useState(Math.max(1, Math.min(row.usableStock, Math.round(row.avgDailyDemand))));
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [patientVolumeAggregate, setPatientVolumeAggregate] = useState(450);
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr('');
    try {
      await api.logConsumption({
        hospitalId: row.hospitalId,
        medicineId: row.medicineId,
        quantityConsumed: Number(quantityConsumed),
        date,
        patientVolumeAggregate: Number(patientVolumeAggregate),
        notes,
      });
      onSaved(`Logged ${quantityConsumed} ${row.unit} consumed (FEFO deducted from usable batches).`);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Record Daily Consumption" subtitle={`${row.medicineName} • Available usable: ${row.usableStock} ${row.unit}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-sm">
        {err && <div className="text-xs text-red-600 bg-red-50 p-2 rounded">{err}</div>}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Qty Consumed ({row.unit})</label>
            <input required type="number" min={1} max={row.usableStock} value={quantityConsumed} onChange={(e) => setQuantityConsumed(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Date</label>
            <input required type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Aggregate Patient Volume (OPD/IPD)</label>
          <input type="number" min={0} value={patientVolumeAggregate} onChange={(e) => setPatientVolumeAggregate(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Ward / Notes</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. General OPD & Fever Ward" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700">Cancel</button>
          <button disabled={saving} type="submit" className="px-4 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700">
            {saving ? 'Logging...' : 'Log & Deduct Stock'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
