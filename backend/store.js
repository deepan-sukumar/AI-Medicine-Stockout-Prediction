/**
 * Unified Data Store for MediForecast AI
 *
 * Uses isolated local synthetic store (data/mediforecast_store.json) seeded from
 * data/mediforecast_seed.json by default. Never touches the legacy PharmaFlow Firestore DB.
 * When a NEW Firebase project is configured, Firestore syncing can be enabled via USE_FIRESTORE=true.
 */

const fs = require('fs');
const path = require('path');
const { db, isConnected } = require('./firebase');

const DATA_DIR = path.join(__dirname, '..', 'data');
const SEED_PATH = path.join(DATA_DIR, 'mediforecast_seed.json');
const STORE_PATH = path.join(DATA_DIR, 'mediforecast_store.json');

let state = null;
let persistDisabled = false;

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function loadSeed() {
  if (!fs.existsSync(SEED_PATH)) {
    throw new Error(`Seed dataset missing at ${SEED_PATH}. Run: python scripts/generate_hospital_dataset.py`);
  }
  return JSON.parse(fs.readFileSync(SEED_PATH, 'utf-8'));
}

function initStore() {
  if (state) return state;
  if (fs.existsSync(STORE_PATH)) {
    try {
      state = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8'));
      return state;
    } catch (err) {
      console.warn('⚠️ Failed to parse local store, reloading seed:', err.message);
    }
  }
  state = loadSeed();
  persist();
  return state;
}

function persist() {
  if (persistDisabled || !state) return;
  try {
    fs.writeFileSync(STORE_PATH, JSON.stringify(state, null, 2), 'utf-8');
  } catch {
    // Serverless read-only filesystems fall back cleanly to in-memory
    persistDisabled = true;
  }
}

function getState() {
  return initStore();
}

function resetStore() {
  state = clone(loadSeed());
  persist();
  return state;
}

function getCollection(name) {
  const s = initStore();
  if (!Array.isArray(s[name])) {
    s[name] = [];
  }
  return s[name];
}

function recalcInventoryForPair(hospitalId, medicineId) {
  const s = initStore();
  const med = s.medicines.find((m) => m.medicineId === medicineId);
  if (!med) return null;
  const todayStr = new Date().toISOString().slice(0, 10);

  const pairBatches = s.batches.filter((b) => b.hospitalId === hospitalId && b.medicineId === medicineId);
  let physicalStock = 0;
  let usableStock = 0;

  for (const b of pairBatches) {
    const qty = Math.max(0, Number(b.quantity) || 0);
    physicalStock += qty;
    const isExpired = b.expiryDate < todayStr || b.status === 'Expired';
    if (!isExpired && b.status !== 'Quarantined') {
      usableStock += qty;
      const daysLeft = Math.ceil((new Date(b.expiryDate) - new Date(todayStr)) / 86400000);
      b.status = daysLeft <= 30 ? 'Near Expiry' : 'Active';
    } else if (b.expiryDate < todayStr) {
      b.status = 'Expired';
    }
  }

  // Recompute recent 14-day average daily demand
  const hist = s.dailyConsumption
    .filter((c) => c.hospitalId === hospitalId && c.medicineId === medicineId)
    .sort((a, b) => a.date.localeCompare(b.date));
  const recent = hist.slice(-14);
  const avgDailyDemand = recent.length
    ? Math.round((recent.reduce((acc, r) => acc + Number(r.quantityConsumed || 0), 0) / recent.length) * 10) / 10
    : med.baseDailyDGH || 10;

  let inv = s.inventory.find((i) => i.hospitalId === hospitalId && i.medicineId === medicineId);
  if (!inv) {
    inv = {
      inventoryId: `INV-${hospitalId.slice(-3)}-${medicineId.slice(-3)}`,
      hospitalId,
      medicineId,
      medicineName: med.name,
      category: med.category,
      priority: med.priority,
      unit: med.unit,
      physicalStock,
      usableStock,
      avgDailyDemand,
      reorderPoint: Math.round(avgDailyDemand * ((med.leadTimeDays || 10) + 5)),
      safetyStock: Math.round(avgDailyDemand * 5),
      lastUpdated: todayStr,
    };
    s.inventory.push(inv);
  } else {
    inv.medicineName = med.name;
    inv.category = med.category;
    inv.priority = med.priority;
    inv.unit = med.unit;
    inv.physicalStock = physicalStock;
    inv.usableStock = usableStock;
    inv.avgDailyDemand = avgDailyDemand;
    inv.reorderPoint = Math.round(avgDailyDemand * ((med.leadTimeDays || 10) + 5));
    inv.safetyStock = Math.round(avgDailyDemand * 5);
    inv.lastUpdated = todayStr;
  }

  persist();
  return inv;
}

function addAuditLog(user, action, entity, details, hospitalId = null) {
  const logs = getCollection('auditLogs');
  const entry = {
    logId: `AUD-${String(logs.length + 1).padStart(4, '0')}-${Date.now().toString().slice(-4)}`,
    timestamp: new Date().toISOString(),
    userId: user?.userId || 'SYSTEM',
    userName: user?.fullName || 'System',
    role: user?.role || 'system',
    hospitalId: hospitalId || user?.hospitalId || 'ALL',
    action,
    entity,
    details,
  };
  logs.unshift(entry);
  persist();
  return entry;
}

async function maybeMirrorToFirestore(collectionName, docId, data) {
  if (process.env.USE_FIRESTORE !== 'true' || !isConnected() || !db) return;
  try {
    await db.collection(collectionName).doc(String(docId)).set(data, { merge: true });
  } catch (err) {
    console.warn(`Firestore mirror skipped (${collectionName}/${docId}):`, err.message);
  }
}

module.exports = {
  getState,
  resetStore,
  getCollection,
  persist,
  recalcInventoryForPair,
  addAuditLog,
  maybeMirrorToFirestore,
};
