import type {
  AuthUser,
  BatchRow,
  ConsumptionRecord,
  DashboardSummary,
  DetailedForecastResponse,
  Hospital,
  InventoryRow,
  MedicineCatalogItem,
  MlAccuracyMetrics,
  PredictionsResponse,
  PurchaseRequest,
  SimulationResponse,
  StockMovement,
  StockTransfer,
  Supplier,
} from '../types/mediforecast';

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  (typeof window !== 'undefined' && window.location.hostname === 'localhost' && window.location.port !== '5000'
    ? 'http://localhost:5000/api'
    : '/api');

let authToken = '';

export function setAuthToken(token: string) {
  authToken = (token || '').trim();
}

export function getAuthToken() {
  return authToken;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  // Health
  health: () => request<{ status: string; database: { mode: string }; mlService: { online: boolean; mode: string } }>('/health'),

  // Auth
  login: (email: string, password: string) =>
    request<{ token: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (payload: { fullName: string; email: string; password: string; role: string; hospitalId: string }) =>
    request<{ token: string; user: AuthUser }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () => request<{ user: AuthUser }>('/auth/me'),

  // Hospitals & Dashboard
  getHospitals: () =>
    request<{ district: { name: string }; hospitals: Hospital[]; allDistrictHospitals: Hospital[] }>('/hospitals'),
  getDashboardSummary: (hospitalId?: string) =>
    request<DashboardSummary>(`/dashboard/summary${hospitalId && hospitalId !== 'ALL' ? `?hospitalId=${encodeURIComponent(hospitalId)}` : ''}`),

  // Medicine Inventory
  getMedicines: (hospitalId?: string) =>
    request<{ catalog: MedicineCatalogItem[]; inventory: InventoryRow[]; categories: string[] }>(
      `/medicines${hospitalId && hospitalId !== 'ALL' ? `?hospitalId=${encodeURIComponent(hospitalId)}` : ''}`
    ),
  createMedicine: (payload: Record<string, unknown>) =>
    request<{ medicine: MedicineCatalogItem }>('/medicines', { method: 'POST', body: JSON.stringify(payload) }),
  updateMedicine: (id: string, payload: Record<string, unknown>) =>
    request<{ medicine: MedicineCatalogItem }>(`/medicines/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  getBatches: (hospitalId?: string, medicineId?: string) => {
    const qs = new URLSearchParams();
    if (hospitalId && hospitalId !== 'ALL') qs.set('hospitalId', hospitalId);
    if (medicineId) qs.set('medicineId', medicineId);
    return request<{ batches: BatchRow[] }>(`/batches${qs.toString() ? `?${qs}` : ''}`);
  },
  intakeStock: (payload: Record<string, unknown>) =>
    request<{ batch: BatchRow; inventory: InventoryRow }>('/inventory/intake', { method: 'POST', body: JSON.stringify(payload) }),
  getConsumption: (hospitalId?: string, medicineId?: string) => {
    const qs = new URLSearchParams();
    if (hospitalId && hospitalId !== 'ALL') qs.set('hospitalId', hospitalId);
    if (medicineId) qs.set('medicineId', medicineId);
    return request<{ records: ConsumptionRecord[] }>(`/consumption${qs.toString() ? `?${qs}` : ''}`);
  },
  logConsumption: (payload: Record<string, unknown>) =>
    request<{ record: ConsumptionRecord; inventory: InventoryRow }>('/consumption', { method: 'POST', body: JSON.stringify(payload) }),
  getStockMovements: (hospitalId?: string) =>
    request<{ movements: StockMovement[] }>(
      `/stock-movements${hospitalId && hospitalId !== 'ALL' ? `?hospitalId=${encodeURIComponent(hospitalId)}` : ''}`
    ),

  // Supply Management
  getSuppliers: () => request<{ suppliers: Supplier[] }>('/suppliers'),
  createSupplier: (payload: Record<string, unknown>) =>
    request<{ supplier: Supplier }>('/suppliers', { method: 'POST', body: JSON.stringify(payload) }),
  getPurchaseRequests: (hospitalId?: string) =>
    request<{ purchaseRequests: PurchaseRequest[] }>(
      `/purchase-requests${hospitalId && hospitalId !== 'ALL' ? `?hospitalId=${encodeURIComponent(hospitalId)}` : ''}`
    ),
  createPurchaseRequest: (payload: Record<string, unknown>) =>
    request<{ purchaseRequest: PurchaseRequest }>('/purchase-requests', { method: 'POST', body: JSON.stringify(payload) }),
  updatePurchaseRequest: (id: string, payload: Record<string, unknown>) =>
    request<{ purchaseRequest: PurchaseRequest }>(`/purchase-requests/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  markDelivered: (id: string, payload: Record<string, unknown>) =>
    request<{ purchaseRequest: PurchaseRequest; batch: BatchRow }>(`/purchase-requests/${id}/deliver`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getTransfers: (hospitalId?: string) =>
    request<{ transfers: StockTransfer[] }>(
      `/transfers${hospitalId && hospitalId !== 'ALL' ? `?hospitalId=${encodeURIComponent(hospitalId)}` : ''}`
    ),
  createTransfer: (payload: Record<string, unknown>) =>
    request<{ transfer: StockTransfer }>('/transfers', { method: 'POST', body: JSON.stringify(payload) }),
  updateTransfer: (id: string, action: 'approve' | 'reject' | 'complete') =>
    request<{ transfer: StockTransfer }>(`/transfers/${id}`, { method: 'PUT', body: JSON.stringify({ action }) }),

  // AI Intelligence
  getPredictions: (params?: { hospitalId?: string; scenario?: string; demandMultiplier?: number; extraDelayDays?: number }) => {
    const qs = new URLSearchParams();
    if (params?.hospitalId && params.hospitalId !== 'ALL') qs.set('hospitalId', params.hospitalId);
    if (params?.scenario) qs.set('scenario', params.scenario);
    if (params?.demandMultiplier) qs.set('demandMultiplier', String(params.demandMultiplier));
    if (params?.extraDelayDays !== undefined) qs.set('extraDelayDays', String(params.extraDelayDays));
    return request<PredictionsResponse>(`/ai/predictions${qs.toString() ? `?${qs}` : ''}`);
  },
  getDetailedForecast: (hospitalId: string, medicineId: string, demandMultiplier = 1, extraDelayDays = 0) =>
    request<DetailedForecastResponse>(
      `/ai/forecasts/${encodeURIComponent(hospitalId)}/${encodeURIComponent(medicineId)}?demandMultiplier=${demandMultiplier}&extraDelayDays=${extraDelayDays}`
    ),
  getAccuracyMetrics: () => request<MlAccuracyMetrics>('/ai/accuracy'),
  simulateScenario: (payload: Record<string, unknown>) =>
    request<SimulationResponse>('/ai/simulate', { method: 'POST', body: JSON.stringify(payload) }),
  askAssistant: (query: string, hospitalId?: string) =>
    request<{ answer: string; blockedBySafetyGuard: boolean; source: string; isEmergency?: boolean }>('/ai/assistant', {
      method: 'POST',
      body: JSON.stringify({ query, hospitalId }),
    }),
};
