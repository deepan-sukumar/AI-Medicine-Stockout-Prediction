/**
 * MediForecast AI — Backend REST API Server
 * AI-Based Medicine Stock-Out Prediction System for Government Hospitals
 *
 * Security & RBAC:
 * - JWT-based authentication (Bearer token)
 * - Strict backend Role-Based Access Control across all 4 roles:
 *   district_admin, hospital_admin, pharmacist, procurement_officer
 * - Hospital-level data isolation enforced server-side
 * - Never connects to the legacy PharmaFlow Firestore database
 */

const express = require('express');
const cors = require('cors');
require('dotenv').config();

const { getFirebaseStatus } = require('./firebase');
const {
  ROLE_LABELS,
  hashPassword,
  verifyPassword,
  signToken,
  sanitizeUser,
  isDistrictWideRole,
  requireAuth,
  requireRole,
  canAccessHospital,
  getScopedHospitalFilter,
} = require('./middleware/auth');
const store = require('./store');
const {
  buildAllPredictions,
  getDetailedForecast,
  runScenarioSimulation,
  loadMlMetrics,
  todayIso,
  addDaysIso,
} = require('./services/forecastingEngine');
const { handleAssistantQuery } = require('./services/aiService');

const app = express();
app.use(cors());
app.use(express.json({ limit: '4mb' }));

// Initialize store once on boot
store.getState();

// ──────────────────────────────────────────────────────────────
// HEALTH & METADATA
// ──────────────────────────────────────────────────────────────
app.get('/api/health', async (req, res) => {
  let mlOnline = false;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 500);
    const resp = await fetch(`${process.env.ML_SERVICE_URL || 'http://localhost:8000'}/health`, { signal: controller.signal });
    clearTimeout(timer);
    mlOnline = resp.ok;
  } catch {
    mlOnline = false;
  }
  const s = store.getState();
  res.json({
    status: 'ok',
    system: 'MediForecast AI',
    title: 'AI-Based Medicine Stock-Out Prediction System for Government Hospitals',
    database: getFirebaseStatus(),
    mlService: {
      online: mlOnline,
      url: process.env.ML_SERVICE_URL || 'http://localhost:8000',
      mode: mlOnline ? 'python-fastapi-rf' : 'js-seasonal-baseline-fallback',
    },
    counts: {
      hospitals: s.hospitals.length,
      medicines: s.medicines.length,
      batches: s.batches.length,
      dailyConsumption: s.dailyConsumption.length,
    },
    isSyntheticDemoData: true,
    timestamp: new Date().toISOString(),
  });
});

// ──────────────────────────────────────────────────────────────
// AUTHENTICATION
// ──────────────────────────────────────────────────────────────
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  const users = store.getCollection('users');
  const user = users.find((u) => u.email.toLowerCase() === String(email).trim().toLowerCase());
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  const safeUser = sanitizeUser(user);
  const token = signToken({
    userId: user.userId,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    hospitalId: user.hospitalId,
    districtId: user.districtId,
  });
  store.addAuditLog(safeUser, 'USER_LOGIN', user.userId, `${safeUser.fullName} signed in as ${safeUser.roleLabel}.`);
  return res.json({ token, user: safeUser });
});

app.post('/api/auth/register', (req, res) => {
  const { fullName, email, password, role = 'pharmacist', hospitalId = 'HOSP-001' } = req.body || {};
  if (!fullName || !email || !password) {
    return res.status(400).json({ error: 'Full name, email, and password are required.' });
  }
  if (!ROLE_LABELS[role]) {
    return res.status(400).json({ error: 'Invalid role selected.' });
  }
  const users = store.getCollection('users');
  if (users.some((u) => u.email.toLowerCase() === String(email).trim().toLowerCase())) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }
  const hospitals = store.getCollection('hospitals');
  const hosp = hospitals.find((h) => h.hospitalId === hospitalId);
  const assignedHospId = isDistrictWideRole(role) ? 'ALL' : hosp ? hosp.hospitalId : 'HOSP-001';
  const newUser = {
    userId: `USR-${String(users.length + 1).padStart(3, '0')}`,
    fullName: String(fullName).trim(),
    email: String(email).trim().toLowerCase(),
    passwordHash: hashPassword(password),
    role,
    roleLabel: ROLE_LABELS[role],
    districtId: 'DIST-01',
    hospitalId: assignedHospId,
    hospitalName: assignedHospId === 'ALL' ? 'Metro Central Health District (All Hospitals)' : (hosp?.name || 'District General Hospital Central'),
    department: role === 'procurement_officer' ? 'Procurement Cell' : role === 'pharmacist' ? 'Central Medical Store' : 'Administration',
  };
  users.push(newUser);
  store.persist();
  const safeUser = sanitizeUser(newUser);
  const token = signToken({
    userId: newUser.userId,
    email: newUser.email,
    fullName: newUser.fullName,
    role: newUser.role,
    hospitalId: newUser.hospitalId,
    districtId: newUser.districtId,
  });
  store.addAuditLog(safeUser, 'USER_REGISTERED', newUser.userId, `Registered new ${safeUser.roleLabel} account.`);
  return res.status(201).json({ token, user: safeUser });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const users = store.getCollection('users');
  const user = users.find((u) => u.userId === req.user.userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  return res.json({ user: sanitizeUser(user) });
});

// ──────────────────────────────────────────────────────────────
// HOSPITALS & DASHBOARD
// ──────────────────────────────────────────────────────────────
app.get('/api/hospitals', requireAuth, (req, res) => {
  const s = store.getState();
  const list = isDistrictWideRole(req.user.role)
    ? s.hospitals
    : s.hospitals.filter((h) => h.hospitalId === req.user.hospitalId);
  res.json({
    district: s.district,
    hospitals: list,
    allDistrictHospitals: s.hospitals.map((h) => ({ hospitalId: h.hospitalId, name: h.name, shortName: h.shortName })),
  });
});

app.get('/api/dashboard/summary', requireAuth, (req, res) => {
  const s = store.getState();
  const hospitalFilter = getScopedHospitalFilter(req.user, req.query.hospitalId);
  const pred = buildAllPredictions(s, { hospitalFilter });

  const scopedPRs = s.purchaseRequests.filter((p) => !hospitalFilter || p.hospitalId === hospitalFilter);
  const pendingPRs = scopedPRs.filter((p) => p.status === 'Pending Approval' || p.status === 'Approved');
  const upcomingDeliveries = scopedPRs.filter((p) => p.status === 'Dispatched' || p.status === 'Delayed' || p.status === 'Approved');
  const delayedDeliveries = scopedPRs.filter((p) => p.status === 'Delayed' || Number(p.delayDays) > 0);
  const pendingTransfers = s.transfers.filter(
    (t) =>
      (t.status === 'Pending Approval' || t.status === 'Approved') &&
      (!hospitalFilter || t.sourceHospitalId === hospitalFilter || t.targetHospitalId === hospitalFilter)
  );

  res.json({
    referenceDate: pred.referenceDate,
    isSyntheticDemoData: true,
    scope: hospitalFilter || 'ALL',
    kpis: {
      totalHospitalsMonitored: hospitalFilter ? 1 : s.hospitals.length,
      totalMedicines: s.medicines.length,
      criticalRiskCount: pred.summary.counts.Critical,
      highRiskCount: pred.summary.counts.High,
      predictedStockouts14d: pred.summary.predictedStockouts14d,
      pendingProcurementRequests: pendingPRs.length,
      upcomingDeliveries: upcomingDeliveries.length,
      delayedDeliveries: delayedDeliveries.length,
      pendingTransfers: pendingTransfers.length,
    },
    availabilityOverview: pred.summary.counts,
    hospitalSummary: pred.hospitalSummary,
    highRiskMedicines: pred.predictions.filter((p) => p.riskLevel === 'Critical' || p.riskLevel === 'High').slice(0, 10),
    upcomingShortages: pred.predictions.filter((p) => p.daysRemaining <= 14).slice(0, 10),
    heatmapMatrix: pred.allMatrix,
    riskCriteria: pred.riskCriteria,
    hospitals: s.hospitals.map((h) => ({ hospitalId: h.hospitalId, name: h.name, shortName: h.shortName })),
    medicines: s.medicines.map((m) => ({ medicineId: m.medicineId, name: m.name, priority: m.priority, category: m.category })),
  });
});

// ──────────────────────────────────────────────────────────────
// MEDICINE INVENTORY, BATCHES, CONSUMPTION & MOVEMENTS
// ──────────────────────────────────────────────────────────────
app.get('/api/medicines', requireAuth, (req, res) => {
  const s = store.getState();
  const hospitalFilter = getScopedHospitalFilter(req.user, req.query.hospitalId);
  const pred = buildAllPredictions(s, { hospitalFilter });
  const predMap = new Map(pred.predictions.map((p) => [`${p.hospitalId}__${p.medicineId}`, p]));

  const rows = s.inventory
    .filter((i) => !hospitalFilter || i.hospitalId === hospitalFilter)
    .map((inv) => {
      const med = s.medicines.find((m) => m.medicineId === inv.medicineId) || {};
      const hosp = s.hospitals.find((h) => h.hospitalId === inv.hospitalId) || {};
      const pr = predMap.get(`${inv.hospitalId}__${inv.medicineId}`);
      return {
        ...inv,
        genericName: med.genericName || '',
        storage: med.storage || 'Ambient',
        unitCost: med.unitCost || 0,
        leadTimeDays: med.leadTimeDays || 10,
        supplierId: med.supplierId || '',
        hospitalName: hosp.name || inv.hospitalId,
        hospitalShortName: hosp.shortName || inv.hospitalId,
        daysRemaining: pr?.daysRemaining ?? 0,
        riskLevel: pr?.riskLevel ?? 'Low',
        expiredStock: pr?.expiredStock ?? 0,
        expiringIn30Days: pr?.expiringIn30Days ?? 0,
        predictedStockoutDate: pr?.predictedStockoutDate ?? null,
      };
    });

  res.json({
    catalog: s.medicines,
    inventory: rows,
    categories: [...new Set(s.medicines.map((m) => m.category))].sort(),
  });
});

app.post('/api/medicines', requireAuth, requireRole('district_admin', 'hospital_admin', 'pharmacist', 'procurement_officer'), (req, res) => {
  const s = store.getState();
  const { name, genericName = '', category, unit = 'Tablets', priority = 'Essential', supplierId = 'SUP-001', leadTimeDays = 10, unitCost = 5, storage = 'Ambient', initialQty = 0, expiryDate, hospitalId } = req.body || {};
  if (!name || !category) {
    return res.status(400).json({ error: 'Medicine name and category are required.' });
  }
  const newId = `MED-${String(s.medicines.length + 1).padStart(3, '0')}`;
  const med = {
    medicineId: newId,
    name: String(name).trim(),
    genericName: String(genericName).trim(),
    category: String(category).trim(),
    unit: String(unit).trim(),
    priority: ['Critical', 'Essential', 'Routine'].includes(priority) ? priority : 'Essential',
    supplierId,
    leadTimeDays: Math.max(1, Number(leadTimeDays) || 10),
    unitCost: Math.max(0, Number(unitCost) || 0),
    baseDailyDGH: 20,
    seasonProfile: 'steady',
    storage,
  };
  s.medicines.push(med);

  // Create inventory slots for all hospitals so district matrix stays consistent
  const targetHosp = isDistrictWideRole(req.user.role) ? (hospitalId || 'HOSP-001') : req.user.hospitalId;
  for (const h of s.hospitals) {
    s.inventory.push({
      inventoryId: `INV-${h.hospitalId.slice(-3)}-${newId.slice(-3)}`,
      hospitalId: h.hospitalId,
      medicineId: newId,
      medicineName: med.name,
      category: med.category,
      priority: med.priority,
      unit: med.unit,
      physicalStock: 0,
      usableStock: 0,
      avgDailyDemand: 10,
      reorderPoint: 150,
      safetyStock: 50,
      lastUpdated: todayIso(),
    });
  }

  if (Number(initialQty) > 0 && targetHosp !== 'ALL') {
    const exp = expiryDate || addDaysIso(todayIso(), 240);
    s.batches.push({
      batchId: `BAT-${String(s.batches.length + 1).padStart(4, '0')}`,
      batchNumber: `${newId.slice(-3)}-INIT-${Date.now().toString().slice(-3)}`,
      hospitalId: targetHosp,
      medicineId: newId,
      medicineName: med.name,
      supplierId,
      quantity: Number(initialQty),
      initialQuantity: Number(initialQty),
      manufacturingDate: todayIso(),
      expiryDate: exp,
      receivedDate: todayIso(),
      status: 'Active',
    });
    store.recalcInventoryForPair(targetHosp, newId);
  }

  store.persist();
  store.addAuditLog(req.user, 'MEDICINE_CREATED', newId, `Added medicine ${med.name} (${med.priority} priority).`);
  res.status(201).json({ medicine: med });
});

app.put('/api/medicines/:id', requireAuth, requireRole('district_admin', 'hospital_admin', 'pharmacist', 'procurement_officer'), (req, res) => {
  const s = store.getState();
  const med = s.medicines.find((m) => m.medicineId === req.params.id);
  if (!med) return res.status(404).json({ error: 'Medicine not found.' });

  const { name, genericName, category, unit, priority, supplierId, leadTimeDays, unitCost, storage } = req.body || {};
  if (name) med.name = String(name).trim();
  if (genericName !== undefined) med.genericName = String(genericName).trim();
  if (category) med.category = String(category).trim();
  if (unit) med.unit = String(unit).trim();
  if (priority && ['Critical', 'Essential', 'Routine'].includes(priority)) med.priority = priority;
  if (supplierId) med.supplierId = supplierId;
  if (leadTimeDays !== undefined) med.leadTimeDays = Math.max(1, Number(leadTimeDays) || 1);
  if (unitCost !== undefined) med.unitCost = Math.max(0, Number(unitCost) || 0);
  if (storage) med.storage = storage;

  // Propagate name/category/priority to inventory & batches
  for (const inv of s.inventory.filter((i) => i.medicineId === med.medicineId)) {
    inv.medicineName = med.name;
    inv.category = med.category;
    inv.priority = med.priority;
    inv.unit = med.unit;
  }
  for (const b of s.batches.filter((x) => x.medicineId === med.medicineId)) {
    b.medicineName = med.name;
  }

  store.persist();
  store.addAuditLog(req.user, 'MEDICINE_UPDATED', med.medicineId, `Updated ${med.name} metadata/priority (${med.priority}).`);
  res.json({ medicine: med });
});

app.get('/api/batches', requireAuth, (req, res) => {
  const s = store.getState();
  const hospitalFilter = getScopedHospitalFilter(req.user, req.query.hospitalId);
  const { medicineId } = req.query;
  const today = todayIso();
  const rows = s.batches
    .filter((b) => (!hospitalFilter || b.hospitalId === hospitalFilter) && (!medicineId || b.medicineId === medicineId))
    .map((b) => {
      const hosp = s.hospitals.find((h) => h.hospitalId === b.hospitalId);
      const daysToExpiry = Math.ceil((new Date(`${b.expiryDate}T00:00:00Z`) - new Date(`${today}T00:00:00Z`)) / 86400000);
      return {
        ...b,
        hospitalShortName: hosp?.shortName || b.hospitalId,
        daysToExpiry,
      };
    })
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  res.json({ batches: rows });
});

app.post('/api/inventory/intake', requireAuth, requireRole('district_admin', 'hospital_admin', 'pharmacist'), (req, res) => {
  const s = store.getState();
  const { hospitalId, medicineId, batchNumber, quantity, expiryDate, manufacturingDate, supplierId, notes = '' } = req.body || {};
  const targetHosp = hospitalId || req.user.hospitalId;
  if (!canAccessHospital(req.user, targetHosp)) {
    return res.status(403).json({ error: 'Not authorized to add stock for another hospital.' });
  }
  const med = s.medicines.find((m) => m.medicineId === medicineId);
  if (!med) return res.status(404).json({ error: 'Medicine not found.' });
  const qty = Math.floor(Number(quantity) || 0);
  if (qty <= 0 || !expiryDate) {
    return res.status(400).json({ error: 'Positive quantity and expiry date are required.' });
  }

  const batch = {
    batchId: `BAT-${String(s.batches.length + 1).padStart(4, '0')}`,
    batchNumber: batchNumber || `${medicineId.slice(-3)}-${Date.now().toString().slice(-4)}`,
    hospitalId: targetHosp,
    medicineId,
    medicineName: med.name,
    supplierId: supplierId || med.supplierId,
    quantity: qty,
    initialQuantity: qty,
    manufacturingDate: manufacturingDate || todayIso(),
    expiryDate,
    receivedDate: todayIso(),
    status: 'Active',
  };
  s.batches.push(batch);
  s.stockMovements.unshift({
    movementId: `MOV-${String(s.stockMovements.length + 1).padStart(5, '0')}`,
    hospitalId: targetHosp,
    medicineId,
    medicineName: med.name,
    type: 'INTAKE',
    quantity: qty,
    date: todayIso(),
    reference: batch.batchNumber,
    recordedBy: req.user.fullName,
    notes: notes || 'Manual stock intake',
  });

  const updatedInv = store.recalcInventoryForPair(targetHosp, medicineId);
  store.addAuditLog(req.user, 'STOCK_INTAKE', batch.batchId, `Added ${qty} ${med.unit} of ${med.name} (Batch ${batch.batchNumber}) to ${targetHosp}.`, targetHosp);
  res.status(201).json({ batch, inventory: updatedInv });
});

app.get('/api/consumption', requireAuth, (req, res) => {
  const s = store.getState();
  const hospitalFilter = getScopedHospitalFilter(req.user, req.query.hospitalId);
  const { medicineId, days = 30 } = req.query;
  const rows = s.dailyConsumption
    .filter((c) => (!hospitalFilter || c.hospitalId === hospitalFilter) && (!medicineId || c.medicineId === medicineId))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, Math.min(500, Math.max(20, Number(days) * 16)));
  res.json({ records: rows });
});

app.post('/api/consumption', requireAuth, requireRole('district_admin', 'hospital_admin', 'pharmacist'), (req, res) => {
  const s = store.getState();
  const { hospitalId, medicineId, quantityConsumed, date, patientVolumeAggregate, notes = '' } = req.body || {};
  const targetHosp = hospitalId || req.user.hospitalId;
  if (!canAccessHospital(req.user, targetHosp)) {
    return res.status(403).json({ error: 'Not authorized to record consumption for another hospital.' });
  }
  const med = s.medicines.find((m) => m.medicineId === medicineId);
  const hosp = s.hospitals.find((h) => h.hospitalId === targetHosp);
  if (!med || !hosp) return res.status(404).json({ error: 'Hospital or medicine not found.' });

  const qty = Math.floor(Number(quantityConsumed) || 0);
  if (qty <= 0) return res.status(400).json({ error: 'Quantity consumed must be positive.' });

  const recDate = date || todayIso();
  // Deduct using FEFO across usable non-expired batches
  const activeBatches = s.batches
    .filter((b) => b.hospitalId === targetHosp && b.medicineId === medicineId && b.quantity > 0 && b.expiryDate >= todayIso() && b.status !== 'Quarantined')
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  const totalUsable = activeBatches.reduce((acc, b) => acc + b.quantity, 0);
  if (qty > totalUsable) {
    return res.status(400).json({
      error: `Insufficient usable stock (${totalUsable} ${med.unit} available, attempted to log ${qty}). Expired/quarantined batches cannot be dispensed.`,
    });
  }

  let remaining = qty;
  for (const b of activeBatches) {
    if (remaining <= 0) break;
    const take = Math.min(b.quantity, remaining);
    b.quantity -= take;
    remaining -= take;
  }

  const record = {
    recordId: `CON-${targetHosp.slice(-3)}-${medicineId.slice(-3)}-${Date.now().toString().slice(-6)}`,
    hospitalId: targetHosp,
    medicineId,
    medicineName: med.name,
    date: recDate,
    quantityConsumed: qty,
    patientVolumeAggregate: Number(patientVolumeAggregate) || hosp.dailyOpdAvg || 400,
    outbreakIndex: 0.12,
    dayOfWeek: new Date(`${recDate}T00:00:00Z`).getUTCDay(),
    source: 'USER_RECORDED',
  };
  s.dailyConsumption.push(record);

  s.stockMovements.unshift({
    movementId: `MOV-${String(s.stockMovements.length + 1).padStart(5, '0')}`,
    hospitalId: targetHosp,
    medicineId,
    medicineName: med.name,
    type: 'CONSUMPTION',
    quantity: -qty,
    date: recDate,
    reference: record.recordId,
    recordedBy: req.user.fullName,
    notes: notes || 'Daily ward & OPD consumption logged (FEFO deducted)',
  });

  const updatedInv = store.recalcInventoryForPair(targetHosp, medicineId);
  store.addAuditLog(req.user, 'CONSUMPTION_LOGGED', medicineId, `Logged ${qty} ${med.unit} consumed for ${med.name} at ${hosp.shortName}.`, targetHosp);
  res.status(201).json({ record, inventory: updatedInv });
});

app.get('/api/stock-movements', requireAuth, (req, res) => {
  const s = store.getState();
  const hospitalFilter = getScopedHospitalFilter(req.user, req.query.hospitalId);
  const rows = s.stockMovements
    .filter((m) => !hospitalFilter || m.hospitalId === hospitalFilter)
    .slice(0, 200);
  res.json({ movements: rows });
});

// ──────────────────────────────────────────────────────────────
// SUPPLY MANAGEMENT: SUPPLIERS, PURCHASE REQUESTS, TRANSFERS
// ──────────────────────────────────────────────────────────────
app.get('/api/suppliers', requireAuth, (req, res) => {
  res.json({ suppliers: store.getCollection('suppliers') });
});

app.post('/api/suppliers', requireAuth, requireRole('district_admin', 'procurement_officer'), (req, res) => {
  const s = store.getState();
  const { name, code, contactPerson, email, phone, avgLeadTimeDays = 10, reliabilityScore = 80, category = 'General' } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Supplier name is required.' });
  const supplier = {
    supplierId: `SUP-${String(s.suppliers.length + 1).padStart(3, '0')}`,
    name: String(name).trim(),
    code: String(code || name.slice(0, 4)).toUpperCase(),
    contactPerson: contactPerson || 'Logistics Officer',
    email: email || '',
    phone: phone || '',
    avgLeadTimeDays: Math.max(1, Number(avgLeadTimeDays) || 10),
    reliabilityScore: Math.max(0, Math.min(100, Number(reliabilityScore) || 80)),
    category,
    status: 'Active',
  };
  s.suppliers.push(supplier);
  store.persist();
  store.addAuditLog(req.user, 'SUPPLIER_ADDED', supplier.supplierId, `Added supplier ${supplier.name}.`);
  res.status(201).json({ supplier });
});

app.get('/api/purchase-requests', requireAuth, (req, res) => {
  const s = store.getState();
  const hospitalFilter = getScopedHospitalFilter(req.user, req.query.hospitalId);
  const rows = s.purchaseRequests
    .filter((p) => !hospitalFilter || p.hospitalId === hospitalFilter)
    .sort((a, b) => b.requestedDate.localeCompare(a.requestedDate));
  res.json({ purchaseRequests: rows });
});

app.post('/api/purchase-requests', requireAuth, requireRole('district_admin', 'hospital_admin', 'procurement_officer', 'pharmacist'), (req, res) => {
  const s = store.getState();
  const { hospitalId, medicineId, supplierId, quantityOrdered, expectedDeliveryDate, notes = '' } = req.body || {};
  const targetHosp = hospitalId || req.user.hospitalId;
  if (!canAccessHospital(req.user, targetHosp)) {
    return res.status(403).json({ error: 'Not authorized to create purchase requests for another hospital.' });
  }
  const med = s.medicines.find((m) => m.medicineId === medicineId);
  const hosp = s.hospitals.find((h) => h.hospitalId === targetHosp);
  if (!med || !hosp) return res.status(404).json({ error: 'Hospital or medicine not found.' });
  const sup = s.suppliers.find((x) => x.supplierId === (supplierId || med.supplierId));
  const qty = Math.floor(Number(quantityOrdered) || 0);
  if (qty <= 0) return res.status(400).json({ error: 'Order quantity must be positive.' });

  const pr = {
    requestId: `PR-2026-${String(s.purchaseRequests.length + 1).padStart(3, '0')}`,
    hospitalId: targetHosp,
    hospitalName: hosp.name,
    medicineId,
    medicineName: med.name,
    supplierId: sup?.supplierId || med.supplierId,
    supplierName: sup?.name || 'State Supplier',
    quantityOrdered: qty,
    unitCost: med.unitCost || 0,
    estimatedCost: Math.round(qty * (med.unitCost || 0)),
    priority: med.priority,
    status: req.user.role === 'district_admin' || req.user.role === 'procurement_officer' ? 'Approved' : 'Pending Approval',
    requestedBy: req.user.fullName,
    requestedDate: todayIso(),
    approvedDate: req.user.role === 'district_admin' || req.user.role === 'procurement_officer' ? todayIso() : null,
    expectedDeliveryDate: expectedDeliveryDate || addDaysIso(todayIso(), med.leadTimeDays || 10),
    actualDeliveryDate: null,
    delayDays: 0,
    notes,
  };
  s.purchaseRequests.unshift(pr);
  store.persist();
  store.addAuditLog(req.user, 'PR_CREATED', pr.requestId, `Created PR for ${qty} ${med.unit} of ${med.name} (${hosp.shortName}).`, targetHosp);
  res.status(201).json({ purchaseRequest: pr });
});

app.put('/api/purchase-requests/:id', requireAuth, requireRole('district_admin', 'procurement_officer'), (req, res) => {
  const s = store.getState();
  const pr = s.purchaseRequests.find((p) => p.requestId === req.params.id);
  if (!pr) return res.status(404).json({ error: 'Purchase request not found.' });

  const { status, expectedDeliveryDate, delayDays, notes } = req.body || {};
  if (status && ['Pending Approval', 'Approved', 'Dispatched', 'Delayed', 'Cancelled'].includes(status)) {
    pr.status = status;
    if (status === 'Approved' && !pr.approvedDate) pr.approvedDate = todayIso();
  }
  if (expectedDeliveryDate) pr.expectedDeliveryDate = expectedDeliveryDate;
  if (delayDays !== undefined) pr.delayDays = Math.max(0, Number(delayDays) || 0);
  if (notes !== undefined) pr.notes = String(notes);

  store.persist();
  store.addAuditLog(req.user, 'PR_UPDATED', pr.requestId, `Updated ${pr.requestId} status to ${pr.status}.`, pr.hospitalId);
  res.json({ purchaseRequest: pr });
});

app.post('/api/purchase-requests/:id/deliver', requireAuth, requireRole('district_admin', 'procurement_officer', 'hospital_admin', 'pharmacist'), (req, res) => {
  const s = store.getState();
  const pr = s.purchaseRequests.find((p) => p.requestId === req.params.id);
  if (!pr) return res.status(404).json({ error: 'Purchase request not found.' });
  if (!canAccessHospital(req.user, pr.hospitalId)) {
    return res.status(403).json({ error: 'Not authorized to receive deliveries for another hospital.' });
  }
  if (pr.status === 'Delivered') {
    return res.status(400).json({ error: 'This purchase request has already been marked as delivered.' });
  }
  const { actualDeliveryDate, expiryDate, batchNumber } = req.body || {};
  const delivDate = actualDeliveryDate || todayIso();
  pr.status = 'Delivered';
  pr.actualDeliveryDate = delivDate;
  const scheduled = new Date(`${pr.expectedDeliveryDate}T00:00:00Z`).getTime();
  const actual = new Date(`${delivDate}T00:00:00Z`).getTime();
  pr.delayDays = Math.max(0, Math.round((actual - scheduled) / 86400000));

  const batch = {
    batchId: `BAT-${String(s.batches.length + 1).padStart(4, '0')}`,
    batchNumber: batchNumber || `DEL-${pr.requestId.slice(-3)}-${Date.now().toString().slice(-3)}`,
    hospitalId: pr.hospitalId,
    medicineId: pr.medicineId,
    medicineName: pr.medicineName,
    supplierId: pr.supplierId,
    quantity: pr.quantityOrdered,
    initialQuantity: pr.quantityOrdered,
    manufacturingDate: todayIso(),
    expiryDate: expiryDate || addDaysIso(todayIso(), 300),
    receivedDate: delivDate,
    status: 'Active',
  };
  s.batches.push(batch);
  s.stockMovements.unshift({
    movementId: `MOV-${String(s.stockMovements.length + 1).padStart(5, '0')}`,
    hospitalId: pr.hospitalId,
    medicineId: pr.medicineId,
    medicineName: pr.medicineName,
    type: 'DELIVERY_RECEIVED',
    quantity: pr.quantityOrdered,
    date: delivDate,
    reference: pr.requestId,
    recordedBy: req.user.fullName,
    notes: `Purchase delivery received (Batch ${batch.batchNumber})`,
  });

  store.recalcInventoryForPair(pr.hospitalId, pr.medicineId);
  store.addAuditLog(req.user, 'DELIVERY_RECEIVED', pr.requestId, `Received ${pr.quantityOrdered} units of ${pr.medicineName} for ${pr.hospitalName}.`, pr.hospitalId);
  res.json({ purchaseRequest: pr, batch });
});

app.get('/api/transfers', requireAuth, (req, res) => {
  const s = store.getState();
  const hospitalFilter = getScopedHospitalFilter(req.user, req.query.hospitalId);
  const rows = s.transfers.filter(
    (t) => !hospitalFilter || t.sourceHospitalId === hospitalFilter || t.targetHospitalId === hospitalFilter
  );
  res.json({ transfers: rows });
});

app.post('/api/transfers', requireAuth, (req, res) => {
  const s = store.getState();
  const { medicineId, sourceHospitalId, targetHospitalId, quantity, reason = '' } = req.body || {};
  if (!medicineId || !sourceHospitalId || !targetHospitalId || sourceHospitalId === targetHospitalId) {
    return res.status(400).json({ error: 'Valid medicine, distinct source hospital, and target hospital are required.' });
  }
  const qty = Math.floor(Number(quantity) || 0);
  if (qty <= 0) return res.status(400).json({ error: 'Transfer quantity must be positive.' });

  const med = s.medicines.find((m) => m.medicineId === medicineId);
  const src = s.hospitals.find((h) => h.hospitalId === sourceHospitalId);
  const dst = s.hospitals.find((h) => h.hospitalId === targetHospitalId);
  if (!med || !src || !dst) return res.status(404).json({ error: 'Medicine or hospital not found.' });

  // Never change stock automatically on request creation — ALWAYS require admin approval!
  const transfer = {
    transferId: `TRF-2026-${String(s.transfers.length + 1).padStart(3, '0')}`,
    medicineId,
    medicineName: med.name,
    sourceHospitalId,
    sourceHospitalName: src.name,
    targetHospitalId,
    targetHospitalName: dst.name,
    quantity: qty,
    status: 'Pending Approval',
    reason: reason || 'Inter-hospital stock balancing request.',
    requestedBy: req.user.fullName,
    requestedDate: todayIso(),
    approvedBy: null,
    approvedDate: null,
    completedDate: null,
  };
  s.transfers.unshift(transfer);
  store.persist();
  store.addAuditLog(req.user, 'TRANSFER_REQUESTED', transfer.transferId, `Requested transfer of ${qty} ${med.unit} ${med.name} from ${src.shortName} to ${dst.shortName}.`);
  res.status(201).json({ transfer });
});

app.put('/api/transfers/:id', requireAuth, requireRole('district_admin'), (req, res) => {
  const s = store.getState();
  const tr = s.transfers.find((t) => t.transferId === req.params.id);
  if (!tr) return res.status(404).json({ error: 'Transfer request not found.' });

  const { action } = req.body || {}; // 'approve' | 'reject' | 'complete'
  if (action === 'reject') {
    tr.status = 'Rejected';
    store.persist();
    store.addAuditLog(req.user, 'TRANSFER_REJECTED', tr.transferId, `Rejected transfer ${tr.transferId}.`);
    return res.json({ transfer: tr });
  }

  if (action === 'approve') {
    tr.status = 'Approved';
    tr.approvedBy = req.user.fullName;
    tr.approvedDate = todayIso();
    store.persist();
    store.addAuditLog(req.user, 'TRANSFER_APPROVED', tr.transferId, `Approved transfer ${tr.transferId} (${tr.quantity} ${tr.medicineName}).`);
    return res.json({ transfer: tr });
  }

  if (action === 'complete') {
    if (tr.status === 'Completed') return res.status(400).json({ error: 'Transfer already completed.' });
    // Execute atomic FEFO deduction from source and batch receipt at target
    const today = todayIso();
    const srcBatches = s.batches
      .filter((b) => b.hospitalId === tr.sourceHospitalId && b.medicineId === tr.medicineId && b.quantity > 0 && b.expiryDate >= today && b.status !== 'Quarantined')
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
    const available = srcBatches.reduce((acc, b) => acc + b.quantity, 0);
    if (available < tr.quantity) {
      return res.status(400).json({ error: `Source hospital has only ${available} usable units available.` });
    }
    let rem = tr.quantity;
    let movedExpiry = addDaysIso(today, 180);
    for (const b of srcBatches) {
      if (rem <= 0) break;
      const take = Math.min(b.quantity, rem);
      b.quantity -= take;
      movedExpiry = b.expiryDate;
      rem -= take;
    }

    s.batches.push({
      batchId: `BAT-${String(s.batches.length + 1).padStart(4, '0')}`,
      batchNumber: `TRF-${tr.transferId.slice(-3)}`,
      hospitalId: tr.targetHospitalId,
      medicineId: tr.medicineId,
      medicineName: tr.medicineName,
      supplierId: 'TRANSFER',
      quantity: tr.quantity,
      initialQuantity: tr.quantity,
      manufacturingDate: today,
      expiryDate: movedExpiry,
      receivedDate: today,
      status: 'Active',
    });

    s.stockMovements.unshift({
      movementId: `MOV-${String(s.stockMovements.length + 1).padStart(5, '0')}`,
      hospitalId: tr.sourceHospitalId,
      medicineId: tr.medicineId,
      medicineName: tr.medicineName,
      type: 'TRANSFER_OUT',
      quantity: -tr.quantity,
      date: today,
      reference: tr.transferId,
      recordedBy: req.user.fullName,
      notes: `Approved transfer to ${tr.targetHospitalName}`,
    });
    s.stockMovements.unshift({
      movementId: `MOV-${String(s.stockMovements.length + 1).padStart(5, '0')}`,
      hospitalId: tr.targetHospitalId,
      medicineId: tr.medicineId,
      medicineName: tr.medicineName,
      type: 'TRANSFER_IN',
      quantity: tr.quantity,
      date: today,
      reference: tr.transferId,
      recordedBy: req.user.fullName,
      notes: `Approved transfer from ${tr.sourceHospitalName}`,
    });

    tr.status = 'Completed';
    if (!tr.approvedBy) {
      tr.approvedBy = req.user.fullName;
      tr.approvedDate = today;
    }
    tr.completedDate = today;

    store.recalcInventoryForPair(tr.sourceHospitalId, tr.medicineId);
    store.recalcInventoryForPair(tr.targetHospitalId, tr.medicineId);
    store.addAuditLog(req.user, 'TRANSFER_COMPLETED', tr.transferId, `Completed transfer of ${tr.quantity} ${tr.medicineName} to ${tr.targetHospitalName}.`);
    return res.json({ transfer: tr });
  }

  return res.status(400).json({ error: 'Invalid action. Use approve, reject, or complete.' });
});

// ──────────────────────────────────────────────────────────────
// AI INTELLIGENCE, FORECASTING, SCENARIOS & ACCURACY
// ──────────────────────────────────────────────────────────────
app.get('/api/ai/predictions', requireAuth, (req, res) => {
  const s = store.getState();
  const hospitalFilter = getScopedHospitalFilter(req.user, req.query.hospitalId);
  const presetId = String(req.query.scenario || 'normal');
  const preset = s.scenarioPresets?.find((p) => p.id === presetId) || { demandMultiplier: 1.0, extraDelayDays: 0 };

  const demandMultiplier = req.query.demandMultiplier ? Number(req.query.demandMultiplier) : preset.demandMultiplier || 1.0;
  const extraDelayDays = req.query.extraDelayDays ? Number(req.query.extraDelayDays) : preset.extraDelayDays || 0;

  const result = buildAllPredictions(s, {
    hospitalFilter,
    demandMultiplier,
    extraDelayDays,
    affectedCategories: preset.affectedCategories || null,
  });

  res.json({
    ...result,
    activeScenario: {
      id: presetId,
      name: preset.name || 'Custom Scenario',
      demandMultiplier,
      extraDelayDays,
    },
    scenarioPresets: s.scenarioPresets || [],
  });
});

app.get('/api/ai/forecasts/:hospitalId/:medicineId', requireAuth, async (req, res) => {
  const { hospitalId, medicineId } = req.params;
  if (!canAccessHospital(req.user, hospitalId)) {
    return res.status(403).json({ error: 'Access denied for this hospital.' });
  }
  const s = store.getState();
  const horizonDays = Math.min(60, Math.max(7, Number(req.query.horizonDays) || 30));
  const demandMultiplier = Math.min(3.0, Math.max(0.5, Number(req.query.demandMultiplier) || 1.0));
  const extraDelayDays = Math.min(30, Math.max(0, Number(req.query.extraDelayDays) || 0));

  const data = await getDetailedForecast(s, hospitalId, medicineId, horizonDays, demandMultiplier, extraDelayDays);
  if (!data) return res.status(404).json({ error: 'Hospital or medicine not found.' });
  res.json(data);
});

app.get('/api/ai/accuracy', requireAuth, (req, res) => {
  const metrics = loadMlMetrics();
  if (!metrics) {
    return res.status(404).json({
      error: 'ML metrics not yet generated. Run python ml_service/train_and_evaluate.py.',
    });
  }
  res.json(metrics);
});

app.post('/api/ai/simulate', requireAuth, async (req, res) => {
  const s = store.getState();
  const hospitalId = req.body?.hospitalId || (req.user.hospitalId !== 'ALL' ? req.user.hospitalId : 'HOSP-001');
  if (!canAccessHospital(req.user, hospitalId)) {
    return res.status(403).json({ error: 'Access denied for simulating another hospital.' });
  }
  const medicineId = req.body?.medicineId || 'MED-001';
  const result = await runScenarioSimulation(s, { ...req.body, hospitalId, medicineId });
  if (!result) return res.status(404).json({ error: 'Hospital or medicine not found.' });
  res.json(result);
});

app.post('/api/ai/assistant', requireAuth, async (req, res) => {
  const { query } = req.body || {};
  if (!query || !String(query).trim()) {
    return res.status(400).json({ error: 'Please enter a question.' });
  }
  const s = store.getState();
  const hospitalFilter = getScopedHospitalFilter(req.user, req.body?.hospitalId);
  const response = await handleAssistantQuery(s, String(query).trim(), hospitalFilter);
  res.json(response);
});

app.get('/api/audit-logs', requireAuth, requireRole('district_admin', 'hospital_admin', 'procurement_officer'), (req, res) => {
  const s = store.getState();
  const hospitalFilter = getScopedHospitalFilter(req.user, req.query.hospitalId);
  const rows = s.auditLogs.filter((l) => !hospitalFilter || l.hospitalId === 'ALL' || l.hospitalId === hospitalFilter).slice(0, 150);
  res.json({ logs: rows });
});

app.get('/api/alerts', requireAuth, (req, res) => {
  const s = store.getState();
  const hospitalFilter = getScopedHospitalFilter(req.user, req.query.hospitalId);
  const pred = buildAllPredictions(s, { hospitalFilter });
  const alerts = pred.predictions
    .filter((p) => p.riskLevel === 'Critical' || p.riskLevel === 'High' || p.hasSupplyDelayRisk)
    .slice(0, 20)
    .map((p) => ({
      id: `${p.hospitalId}-${p.medicineId}`,
      hospitalId: p.hospitalId,
      hospitalShortName: p.hospitalShortName,
      medicineId: p.medicineId,
      medicineName: p.medicineName,
      severity: p.riskLevel,
      type: p.hasSupplyDelayRisk ? 'SUPPLY_DELAY' : 'STOCKOUT_RISK',
      message: p.explanation,
      daysRemaining: p.daysRemaining,
    }));
  res.json({ alerts });
});

// Safe demo reset (district admin only, resets LOCAL synthetic store only!)
app.post('/api/admin/reset-demo', requireAuth, requireRole('district_admin'), (req, res) => {
  store.resetStore();
  store.addAuditLog(req.user, 'DEMO_STORE_RESET', 'LOCAL_STORE', 'Reset local synthetic demo dataset to initial state.');
  res.json({ ok: true, message: 'Local synthetic demo store reset successfully.' });
});

const PORT = Number(process.env.PORT) || 5000;
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`✅ MediForecast AI Backend running on http://localhost:${PORT}`);
    console.log(`   Storage mode: ${getFirebaseStatus().mode}`);
  });
}

module.exports = app;
