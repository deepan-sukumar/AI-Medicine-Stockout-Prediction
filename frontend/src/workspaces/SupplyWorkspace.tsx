import React, { useEffect, useState } from 'react';
import {
  Plus,
  CheckCircle2,
  Truck,
  ArrowLeftRight,
  AlertTriangle,
  XCircle,
} from 'lucide-react';
import { api } from '../services/api';
import type {
  AuthUser,
  Hospital,
  MedicineCatalogItem,
  PredictionItem,
  PurchaseRequest,
  RedistributionSuggestion,
  StockTransfer,
  Supplier,
} from '../types/mediforecast';
import { ErrorBanner, LoadingState, Modal, PriorityBadge, RiskBadge, StatusBadge } from '../components/ui';

type SubTab = 'requests' | 'recommendations' | 'transfers' | 'suppliers';

interface Props {
  user: AuthUser;
  selectedHospitalId: string;
  hospitals: Hospital[];
  initialSubTab?: string;
  onDataChanged: () => void;
}

export const SupplyWorkspace: React.FC<Props> = ({
  user,
  selectedHospitalId,
  hospitals,
  initialSubTab,
  onDataChanged,
}) => {
  const [tab, setTab] = useState<SubTab>((initialSubTab as SubTab) || 'requests');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [prs, setPrs] = useState<PurchaseRequest[]>([]);
  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [catalog, setCatalog] = useState<MedicineCatalogItem[]>([]);
  const [allHospitals, setAllHospitals] = useState<Hospital[]>(hospitals);
  const [reorderRecs, setReorderRecs] = useState<PredictionItem[]>([]);
  const [redistRecs, setRedistRecs] = useState<RedistributionSuggestion[]>([]);

  const [showNewPR, setShowNewPR] = useState(false);
  const [showNewTransfer, setShowNewTransfer] = useState(false);
  const [showNewSupplier, setShowNewSupplier] = useState(false);
  const [deliveringPR, setDeliveringPR] = useState<PurchaseRequest | null>(null);

  const canApprovePR = user.role === 'district_admin' || user.role === 'procurement_officer';
  const canApproveTransfer = user.role === 'district_admin';

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [prRes, trRes, supRes, medRes, predRes, hospRes] = await Promise.all([
        api.getPurchaseRequests(selectedHospitalId),
        api.getTransfers(selectedHospitalId),
        api.getSuppliers(),
        api.getMedicines(selectedHospitalId),
        api.getPredictions({ hospitalId: selectedHospitalId }),
        api.getHospitals(),
      ]);
      setPrs(prRes.purchaseRequests);
      setTransfers(trRes.transfers);
      setSuppliers(supRes.suppliers);
      setCatalog(medRes.catalog);
      setAllHospitals(hospRes.allDistrictHospitals || hospitals);
      setReorderRecs(predRes.predictions.filter((p) => p.needsReorder && p.suggestedOrderQty > 0));
      setRedistRecs(predRes.redistributionSuggestions);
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
    setTimeout(() => setFeedback(''), 3800);
  };

  const handlePrStatus = async (id: string, status: string) => {
    try {
      await api.updatePurchaseRequest(id, { status });
      notify(`Updated ${id} to ${status}.`);
      loadAll();
      onDataChanged();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const handleTransferAction = async (id: string, action: 'approve' | 'reject' | 'complete') => {
    try {
      await api.updateTransfer(id, action);
      notify(`Transfer ${id}: ${action}d successfully.`);
      loadAll();
      onDataChanged();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const createFromRecommendation = async (rec: PredictionItem) => {
    try {
      await api.createPurchaseRequest({
        hospitalId: rec.hospitalId,
        medicineId: rec.medicineId,
        supplierId: rec.supplierId,
        quantityOrdered: rec.suggestedOrderQty,
        notes: `AI Reorder Recommendation: ${rec.explanation}`,
      });
      notify(`Created purchase request for ${rec.suggestedOrderQty} ${rec.unit} of ${rec.medicineName} (${rec.hospitalShortName}).`);
      setTab('requests');
      loadAll();
      onDataChanged();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const requestFromRedistribution = async (s: RedistributionSuggestion) => {
    try {
      await api.createTransfer({
        medicineId: s.medicineId,
        sourceHospitalId: s.sourceHospitalId,
        targetHospitalId: s.targetHospitalId,
        quantity: s.suggestedQuantity,
        reason: s.reason,
      });
      notify(`Requested transfer of ${s.suggestedQuantity} ${s.unit} of ${s.medicineName} (awaiting District Admin approval).`);
      setTab('transfers');
      loadAll();
      onDataChanged();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-1 gap-1">
          {([
            ['requests', `Purchase Requests (${prs.length})`],
            ['recommendations', `Reorder Recommendations (${reorderRecs.length})`],
            ['transfers', `Inter-Hospital Transfers (${transfers.length})`],
            ['suppliers', `Suppliers (${suppliers.length})`],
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
          {tab === 'transfers' && (
            <button onClick={() => setShowNewTransfer(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800">
              <ArrowLeftRight size={14} /> Request Transfer
            </button>
          )}
          {tab === 'suppliers' && canApprovePR && (
            <button onClick={() => setShowNewSupplier(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800">
              <Plus size={14} /> Add Supplier
            </button>
          )}
          {tab === 'requests' && (
            <button onClick={() => setShowNewPR(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800">
              <Plus size={14} /> New Purchase Request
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

      {loading ? (
        <LoadingState />
      ) : tab === 'requests' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 uppercase">
                <tr>
                  <th className="text-left px-4 py-3">PR ID</th>
                  <th className="text-left px-3 py-3">Medicine & Hospital</th>
                  <th className="text-left px-3 py-3">Supplier</th>
                  <th className="text-right px-3 py-3">Qty Ordered</th>
                  <th className="text-left px-3 py-3">Expected Delivery</th>
                  <th className="text-left px-3 py-3">Status</th>
                  <th className="text-right px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {prs.map((pr) => (
                  <tr key={pr.requestId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-800 dark:text-slate-200">{pr.requestId}</td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-2">
                        {pr.medicineName} <PriorityBadge priority={pr.priority} />
                      </div>
                      <div className="text-xs text-slate-500">{pr.hospitalName}</div>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-400">{pr.supplierName}</td>
                    <td className="px-3 py-3 text-right tabular-nums font-semibold">{pr.quantityOrdered.toLocaleString()}</td>
                    <td className="px-3 py-3 text-xs">
                      <div className="tabular-nums text-slate-800 dark:text-slate-200">{pr.expectedDeliveryDate}</div>
                      {pr.actualDeliveryDate && (
                        <div className="text-emerald-600 dark:text-emerald-400">Delivered: {pr.actualDeliveryDate}</div>
                      )}
                      {pr.delayDays > 0 && pr.status !== 'Delivered' && (
                        <div className="text-red-600 dark:text-red-400 inline-flex items-center gap-1 font-medium">
                          <AlertTriangle size={11} /> {pr.delayDays}d delayed
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3"><StatusBadge status={pr.status} /></td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {canApprovePR && pr.status === 'Pending Approval' && (
                          <button onClick={() => handlePrStatus(pr.requestId, 'Approved')} className="px-2.5 py-1 rounded text-xs font-medium bg-teal-50 text-teal-700 hover:bg-teal-100 dark:bg-teal-950/60 dark:text-teal-300">
                            Approve
                          </button>
                        )}
                        {canApprovePR && pr.status === 'Approved' && (
                          <button onClick={() => handlePrStatus(pr.requestId, 'Dispatched')} className="px-2.5 py-1 rounded text-xs font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300">
                            Mark Dispatched
                          </button>
                        )}
                        {['Approved', 'Dispatched', 'Delayed'].includes(pr.status) && (
                          <button onClick={() => setDeliveringPR(pr)} className="px-2.5 py-1 rounded text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 inline-flex items-center gap-1">
                            <Truck size={12} /> Receive
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'recommendations' ? (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Smart Reorder Recommendations</h3>
              <p className="text-xs text-slate-500">Accounts for usable stock, expiry during horizon, supplier lead time, pending orders, and safety stock.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="text-left px-4 py-3">Medicine & Hospital</th>
                    <th className="text-left px-3 py-3">Risk</th>
                    <th className="text-right px-3 py-3">Suggested Qty</th>
                    <th className="text-left px-3 py-3">Order By</th>
                    <th className="text-left px-3 py-3">Rationale</th>
                    <th className="text-right px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {reorderRecs.length === 0 ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500 text-sm">No urgent reorders required right now.</td></tr>
                  ) : reorderRecs.map((rec) => (
                    <tr key={`${rec.hospitalId}-${rec.medicineId}`}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{rec.medicineName}</div>
                        <div className="text-xs text-slate-500">{rec.hospitalShortName} • {rec.urgency}</div>
                      </td>
                      <td className="px-3 py-3"><RiskBadge level={rec.riskLevel} /></td>
                      <td className="px-3 py-3 text-right font-semibold tabular-nums">{rec.suggestedOrderQty.toLocaleString()} {rec.unit}</td>
                      <td className="px-3 py-3 text-xs tabular-nums">{rec.recommendedOrderDate}</td>
                      <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-400 max-w-sm">{rec.explanation}</td>
                      <td className="px-4 py-3 text-right">
                        <button onClick={() => createFromRecommendation(rec)} className="px-3 py-1.5 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800 whitespace-nowrap">
                          Create PR
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {redistRecs.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">Recommended Inter-Hospital Transfers</h3>
              <p className="text-xs text-slate-500 mb-4">Matches hospitals with excess usable stock (&gt;32 days cover) to shortage hospitals. Admin approval is always required.</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {redistRecs.map((s) => (
                  <div key={s.suggestionId} className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">{s.medicineName}</div>
                        <div className="text-xs text-slate-500">
                          {s.sourceHospitalShort} ({s.sourceDaysRemaining}d) → <span className="font-medium text-red-600 dark:text-red-400">{s.targetHospitalShort} ({s.targetDaysRemaining}d)</span>
                        </div>
                      </div>
                      <RiskBadge level={s.targetRiskLevel} />
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{s.reason}</p>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs font-semibold text-teal-700 dark:text-teal-400">Suggest: {s.suggestedQuantity} {s.unit} • {s.feasibility}</span>
                      <button onClick={() => requestFromRedistribution(s)} className="px-2.5 py-1 rounded text-xs font-medium bg-teal-700 text-white hover:bg-teal-800">
                        Request Transfer
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : tab === 'transfers' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3 bg-amber-50/70 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-200">
            Policy: Inter-hospital transfers NEVER modify live stock automatically. Explicit District Administrator approval and completion are required.
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="text-left px-4 py-3">Transfer ID</th>
                  <th className="text-left px-3 py-3">Medicine</th>
                  <th className="text-left px-3 py-3">From → To</th>
                  <th className="text-right px-3 py-3">Qty</th>
                  <th className="text-left px-3 py-3">Status</th>
                  <th className="text-right px-4 py-3">Admin Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {transfers.map((t) => (
                  <tr key={t.transferId}>
                    <td className="px-4 py-3 font-mono text-xs">{t.transferId}</td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{t.medicineName}</div>
                      <div className="text-xs text-slate-500 max-w-xs truncate" title={t.reason}>{t.reason}</div>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-700 dark:text-slate-300">
                      <div>{t.sourceHospitalName}</div>
                      <div className="text-slate-400">→ {t.targetHospitalName}</div>
                    </td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums">{t.quantity.toLocaleString()}</td>
                    <td className="px-3 py-3"><StatusBadge status={t.status} /></td>
                    <td className="px-4 py-3 text-right">
                      {canApproveTransfer ? (
                        <div className="flex items-center justify-end gap-1.5">
                          {t.status === 'Pending Approval' && (
                            <>
                              <button onClick={() => handleTransferAction(t.transferId, 'approve')} className="px-2.5 py-1 rounded text-xs font-medium bg-teal-700 text-white hover:bg-teal-800 inline-flex items-center gap-1">
                                <CheckCircle2 size={12} /> Approve
                              </button>
                              <button onClick={() => handleTransferAction(t.transferId, 'reject')} className="px-2.5 py-1 rounded text-xs font-medium bg-red-50 text-red-700 hover:bg-red-100 inline-flex items-center gap-1">
                                <XCircle size={12} /> Reject
                              </button>
                            </>
                          )}
                          {t.status === 'Approved' && (
                            <button onClick={() => handleTransferAction(t.transferId, 'complete')} className="px-2.5 py-1 rounded text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700">
                              Complete & Move Stock
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">District Admin only</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {suppliers.map((sup) => (
            <div key={sup.supplierId} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex items-start justify-between">
                <div>
                  <h4 className="font-semibold text-sm text-slate-900 dark:text-slate-100">{sup.name}</h4>
                  <p className="text-xs text-slate-500">{sup.category}</p>
                </div>
                <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{sup.code}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
                <div className="p-2 rounded bg-slate-50 dark:bg-slate-800">
                  <div className="text-slate-500">Avg Lead Time</div>
                  <div className="font-bold text-slate-900 dark:text-slate-100">{sup.avgLeadTimeDays} days</div>
                </div>
                <div className="p-2 rounded bg-slate-50 dark:bg-slate-800">
                  <div className="text-slate-500">Reliability</div>
                  <div className={`font-bold ${sup.reliabilityScore >= 85 ? 'text-emerald-600' : sup.reliabilityScore >= 75 ? 'text-amber-600' : 'text-red-600'}`}>
                    {sup.reliabilityScore}%
                  </div>
                </div>
              </div>
              <div className="text-xs text-slate-500 pt-1">
                {sup.contactPerson} • {sup.phone}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modals */}
      {showNewPR && (
        <NewPrModal
          hospitals={hospitals}
          catalog={catalog}
          suppliers={suppliers}
          defaultHospitalId={selectedHospitalId !== 'ALL' ? selectedHospitalId : hospitals[0]?.hospitalId || 'HOSP-001'}
          onClose={() => setShowNewPR(false)}
          onSaved={(msg) => { setShowNewPR(false); notify(msg); loadAll(); onDataChanged(); }}
        />
      )}
      {showNewTransfer && (
        <NewTransferModal
          hospitals={allHospitals}
          catalog={catalog}
          onClose={() => setShowNewTransfer(false)}
          onSaved={(msg) => { setShowNewTransfer(false); notify(msg); loadAll(); onDataChanged(); }}
        />
      )}
      {showNewSupplier && (
        <NewSupplierModal
          onClose={() => setShowNewSupplier(false)}
          onSaved={(msg) => { setShowNewSupplier(false); notify(msg); loadAll(); }}
        />
      )}
      {deliveringPR && (
        <ReceiveDeliveryModal
          pr={deliveringPR}
          onClose={() => setDeliveringPR(null)}
          onSaved={(msg) => { setDeliveringPR(null); notify(msg); loadAll(); onDataChanged(); }}
        />
      )}
    </div>
  );
};

const NewPrModal: React.FC<{
  hospitals: Hospital[];
  catalog: MedicineCatalogItem[];
  suppliers: Supplier[];
  defaultHospitalId: string;
  onClose: () => void;
  onSaved: (msg: string) => void;
}> = ({ hospitals, catalog, suppliers, defaultHospitalId, onClose, onSaved }) => {
  const [hospitalId, setHospitalId] = useState(defaultHospitalId);
  const [medicineId, setMedicineId] = useState(catalog[0]?.medicineId || 'MED-001');
  const [supplierId, setSupplierId] = useState(suppliers[0]?.supplierId || 'SUP-001');
  const [quantityOrdered, setQuantityOrdered] = useState(500);
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 10);
    return d.toISOString().slice(0, 10);
  });
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createPurchaseRequest({ hospitalId, medicineId, supplierId, quantityOrdered: Number(quantityOrdered), expectedDeliveryDate, notes });
      onSaved('Purchase request created.');
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  };

  return (
    <Modal title="New Purchase Request" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-sm">
        {err && <div className="text-xs text-red-600 bg-red-50 p-2 rounded">{err}</div>}
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Hospital</label>
          <select value={hospitalId} onChange={(e) => setHospitalId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
            {hospitals.map((h) => <option key={h.hospitalId} value={h.hospitalId}>{h.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Medicine</label>
          <select value={medicineId} onChange={(e) => setMedicineId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
            {catalog.map((m) => <option key={m.medicineId} value={m.medicineId}>{m.name} ({m.priority})</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Supplier</label>
            <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
              {suppliers.map((s) => <option key={s.supplierId} value={s.supplierId}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Quantity</label>
            <input required type="number" min={1} value={quantityOrdered} onChange={(e) => setQuantityOrdered(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Expected Delivery Date</label>
          <input required type="date" value={expectedDeliveryDate} onChange={(e) => setExpectedDeliveryDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Notes</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700">Cancel</button>
          <button type="submit" className="px-4 py-2 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800">Submit Request</button>
        </div>
      </form>
    </Modal>
  );
};

const NewTransferModal: React.FC<{
  hospitals: Hospital[];
  catalog: MedicineCatalogItem[];
  onClose: () => void;
  onSaved: (msg: string) => void;
}> = ({ hospitals, catalog, onClose, onSaved }) => {
  const [medicineId, setMedicineId] = useState(catalog[0]?.medicineId || 'MED-001');
  const [sourceHospitalId, setSourceHospitalId] = useState(hospitals[1]?.hospitalId || hospitals[0]?.hospitalId || 'HOSP-002');
  const [targetHospitalId, setTargetHospitalId] = useState(hospitals[0]?.hospitalId || 'HOSP-001');
  const [quantity, setQuantity] = useState(200);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createTransfer({ medicineId, sourceHospitalId, targetHospitalId, quantity: Number(quantity), reason });
      onSaved('Transfer request submitted for District Administrator approval.');
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  };

  return (
    <Modal title="Request Inter-Hospital Transfer" subtitle="Requires District Administrator approval before stock moves." onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-sm">
        {err && <div className="text-xs text-red-600 bg-red-50 p-2 rounded">{err}</div>}
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Medicine</label>
          <select value={medicineId} onChange={(e) => setMedicineId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
            {catalog.map((m) => <option key={m.medicineId} value={m.medicineId}>{m.name}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Source Hospital (Excess)</label>
            <select value={sourceHospitalId} onChange={(e) => setSourceHospitalId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
              {hospitals.map((h) => <option key={h.hospitalId} value={h.hospitalId}>{h.shortName}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Target Hospital (Need)</label>
            <select value={targetHospitalId} onChange={(e) => setTargetHospitalId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
              {hospitals.map((h) => <option key={h.hospitalId} value={h.hospitalId}>{h.shortName}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Quantity</label>
          <input required type="number" min={1} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Reason / Justification</label>
          <input required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Bridging predicted stock-out before delayed PR arrival" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700">Cancel</button>
          <button type="submit" className="px-4 py-2 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800">Submit Transfer Request</button>
        </div>
      </form>
    </Modal>
  );
};

const NewSupplierModal: React.FC<{ onClose: () => void; onSaved: (msg: string) => void }> = ({ onClose, onSaved }) => {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [avgLeadTimeDays, setAvgLeadTimeDays] = useState(10);
  const [reliabilityScore, setReliabilityScore] = useState(85);
  const [category, setCategory] = useState('Essential & Generics');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.createSupplier({ name, code, contactPerson, phone, avgLeadTimeDays: Number(avgLeadTimeDays), reliabilityScore: Number(reliabilityScore), category });
    onSaved(`Added supplier ${name}.`);
  };

  return (
    <Modal title="Add Supplier" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-sm">
        <input required placeholder="Supplier Name" value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        <div className="grid grid-cols-2 gap-3">
          <input placeholder="Code (e.g. SMSC)" value={code} onChange={(e) => setCode(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          <input placeholder="Category" value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          <input placeholder="Contact Person" value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          <input placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          <input type="number" min={1} placeholder="Avg Lead Time (d)" value={avgLeadTimeDays} onChange={(e) => setAvgLeadTimeDays(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
          <input type="number" min={0} max={100} placeholder="Reliability %" value={reliabilityScore} onChange={(e) => setReliabilityScore(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700">Cancel</button>
          <button type="submit" className="px-4 py-2 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800">Save Supplier</button>
        </div>
      </form>
    </Modal>
  );
};

const ReceiveDeliveryModal: React.FC<{ pr: PurchaseRequest; onClose: () => void; onSaved: (msg: string) => void }> = ({ pr, onClose, onSaved }) => {
  const [actualDeliveryDate, setActualDeliveryDate] = useState(new Date().toISOString().slice(0, 10));
  const [expiryDate, setExpiryDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 300);
    return d.toISOString().slice(0, 10);
  });
  const [batchNumber, setBatchNumber] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.markDelivered(pr.requestId, { actualDeliveryDate, expiryDate, batchNumber });
    onSaved(`Received delivery ${pr.requestId} (+${pr.quantityOrdered} units added to hospital inventory).`);
  };

  return (
    <Modal title={`Receive Delivery — ${pr.requestId}`} subtitle={`${pr.medicineName} (${pr.quantityOrdered} units) → ${pr.hospitalName}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-sm">
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Actual Delivery Date</label>
          <input required type="date" value={actualDeliveryDate} onChange={(e) => setActualDeliveryDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">New Batch Expiry Date</label>
          <input required type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Batch Number (optional)</label>
          <input value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700">Cancel</button>
          <button type="submit" className="px-4 py-2 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700">Confirm Receipt & Add Stock</button>
        </div>
      </form>
    </Modal>
  );
};
