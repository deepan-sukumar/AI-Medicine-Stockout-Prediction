/**
 * MediForecast AI — Unified Stock-Out Prediction & Decision-Support Engine
 *
 * Single authoritative source of truth for:
 * 1. Expiry-aware usable stock projection across forecast horizon
 * 2. Demand forecasting (7 / 15 / 30 days) — integrates Python FastAPI RF service when running,
 *    with deterministic time-series fallback using the exact same live consumption data
 * 3. Predicted stock-out date (without & with pending deliveries)
 * 4. Supply delay risk analysis
 * 5. Four-tier stock-out risk classification (Critical / High / Medium / Low) with explicit criteria
 * 6. Smart reorder recommendations
 * 7. Inter-hospital stock redistribution suggestions (excess -> shortage)
 * 8. Explainable AI human-readable rationale
 * 9. Read-only Scenario Simulator
 */

const fs = require('fs');
const path = require('path');

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:8000';
const METRICS_PATH = path.join(__dirname, '..', '..', 'data', 'ml_metrics.json');

const PRIORITY_WEIGHT = { Critical: 3, Essential: 2, Routine: 1 };
const RISK_ORDER = { Critical: 4, High: 3, Medium: 2, Low: 1 };

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(baseIso, days) {
  const d = new Date(`${baseIso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Math.round(days));
  return d.toISOString().slice(0, 10);
}

function diffDays(targetIso, baseIso = todayIso()) {
  const t = new Date(`${targetIso.slice(0, 10)}T00:00:00Z`);
  const b = new Date(`${baseIso.slice(0, 10)}T00:00:00Z`);
  return Math.round((t.getTime() - b.getTime()) / 86400000);
}

function loadMlMetrics() {
  if (fs.existsSync(METRICS_PATH)) {
    try {
      return JSON.parse(fs.readFileSync(METRICS_PATH, 'utf-8'));
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Computes deterministic forecast series from actual consumption history.
 * Applies 7-day weighted moving average + day-of-week seasonality + gentle recent trend + scenario multiplier.
 */
function computeBaselineForecast(historyRows, horizonDays = 30, demandMultiplier = 1.0, outbreakBoost = 0) {
  const today = todayIso();
  const sorted = [...historyRows].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length === 0) {
    return {
      engine: 'baseline-fallback',
      avgDailyDemand: 0,
      totals: { next7Days: 0, next15Days: 0, next30Days: 0 },
      series: [],
    };
  }

  const recent7 = sorted.slice(-7).map((r) => Number(r.quantityConsumed) || 0);
  const recent14 = sorted.slice(-14).map((r) => Number(r.quantityConsumed) || 0);
  const prev14 = sorted.slice(-28, -14).map((r) => Number(r.quantityConsumed) || 0);

  const ma7 = recent7.reduce((a, b) => a + b, 0) / recent7.length;
  const ma14 = recent14.reduce((a, b) => a + b, 0) / recent14.length;
  const prevAvg = prev14.length ? prev14.reduce((a, b) => a + b, 0) / prev14.length : ma14;

  // Bounded trend factor (avoid wild extrapolations)
  const rawTrend = prevAvg > 0 ? (ma14 - prevAvg) / prevAvg : 0;
  const dailyTrendSlope = Math.max(-0.004, Math.min(0.005, rawTrend / 14));

  // Blended base demand (favor recent 7d for responsiveness)
  const baseDaily = ma7 * 0.65 + ma14 * 0.35;

  // Residual-like volatility estimate for uncertainty band
  const variance = recent14.reduce((acc, v) => acc + Math.pow(v - ma14, 2), 0) / Math.max(1, recent14.length);
  const std = Math.max(1, Math.sqrt(variance));

  const effectiveMult = demandMultiplier * (1 + Math.max(0, outbreakBoost));
  const series = [];

  for (let step = 1; step <= horizonDays; step++) {
    const fDate = addDaysIso(today, step);
    const dow = new Date(`${fDate}T00:00:00Z`).getUTCDay(); // 0=Sun, 6=Sat
    const dowMult = dow === 0 ? 0.78 : dow === 6 ? 0.92 : dow === 1 ? 1.08 : 1.0;
    const trendMult = 1 + dailyTrendSlope * Math.min(step, 20);
    const predicted = Math.max(0, Math.round(baseDaily * dowMult * trendMult * effectiveMult * 10) / 10);
    const maVal = Math.max(0, Math.round(ma7 * dowMult * effectiveMult * 10) / 10);
    const band = Math.round(std * (1 + 0.02 * step) * 1.15 * 10) / 10;

    series.push({
      date: fDate,
      dayOffset: step,
      predictedDemand: predicted,
      maBaseline: maVal,
      lowerBound: Math.max(0, Math.round((predicted - band) * 10) / 10),
      upperBound: Math.round((predicted + band) * 10) / 10,
    });
  }

  const sumN = (n) => Math.round(series.slice(0, n).reduce((a, p) => a + p.predictedDemand, 0));
  return {
    engine: 'js-weighted-moving-average-seasonal',
    avgDailyDemand: Math.round((sumN(7) / 7) * 10) / 10,
    totals: {
      next7Days: sumN(7),
      next15Days: sumN(15),
      next30Days: sumN(30),
    },
    series,
  };
}

/**
 * Optional call to Python FastAPI Random Forest forecasting service.
 */
async function tryPythonForecast(hospitalId, medicineId, historyRows, horizonDays = 30, demandMultiplier = 1.0) {
  if (typeof fetch !== 'function' || historyRows.length < 14) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1200);
  try {
    const resp = await fetch(`${ML_SERVICE_URL}/forecast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        hospitalId,
        medicineId,
        horizonDays,
        demandMultiplier,
        history: historyRows.slice(-60).map((r) => ({
          date: r.date,
          quantityConsumed: Number(r.quantityConsumed) || 0,
          patientVolumeAggregate: Number(r.patientVolumeAggregate) || 500,
          outbreakIndex: Number(r.outbreakIndex) || 0.1,
        })),
      }),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    if (!data || !Array.isArray(data.predictions)) return null;
    return {
      engine: data.engine || 'python-fastapi-rf',
      avgDailyDemand: data.avgDailyDemand7d,
      totals: data.totals,
      series: data.predictions.map((p) => ({
        date: p.date,
        dayOffset: p.dayOffset,
        predictedDemand: p.rfForecast,
        maBaseline: p.maForecast,
        lowerBound: p.lowerBound,
        upperBound: p.upperBound,
      })),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Expiry-aware day-by-day stock simulation over horizon.
 * Batches expire at the end of their expiry date and can no longer be dispensed afterward.
 */
function simulateStockTrajectory({
  batches,
  forecastSeries,
  pendingDeliveries = [],
  extraDelayDays = 0,
  additionalStockNow = 0,
}) {
  const today = todayIso();

  // Build mutable active batch list sorted by FEFO (earliest expiry first)
  const workingBatches = batches
    .filter((b) => b.status !== 'Quarantined' && (Number(b.quantity) || 0) > 0)
    .map((b) => ({
      qty: Number(b.quantity) || 0,
      expiryDate: b.expiryDate,
    }))
    .filter((b) => b.expiryDate >= today)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  if (additionalStockNow > 0) {
    workingBatches.push({
      qty: additionalStockNow,
      expiryDate: addDaysIso(today, 365),
    });
  }

  const incomingEvents = pendingDeliveries
    .filter((pr) => pr.expectedDeliveryDate && ['Pending Approval', 'Approved', 'Dispatched', 'Delayed'].includes(pr.status))
    .map((pr) => ({
      date: addDaysIso(pr.expectedDeliveryDate, extraDelayDays),
      qty: Number(pr.quantityOrdered) || 0,
      requestId: pr.requestId,
    }))
    .filter((e) => e.qty > 0);

  let expiredDuringHorizon = 0;
  let stockoutDayWithoutDelivery = null;
  let stockoutDayWithDelivery = null;
  let maxShortageQty30d = 0;

  // Clone for no-delivery simulation
  const noDelivBatches = workingBatches.map((b) => ({ ...b }));
  const withDelivBatches = workingBatches.map((b) => ({ ...b }));

  const consumeFEFO = (batchArr, demand, dateStr) => {
    let expiredToday = 0;
    for (const b of batchArr) {
      if (b.qty > 0 && b.expiryDate < dateStr) {
        expiredToday += b.qty;
        b.qty = 0;
      }
    }
    let remaining = demand;
    for (const b of batchArr) {
      if (remaining <= 0) break;
      if (b.qty <= 0) continue;
      const take = Math.min(b.qty, remaining);
      b.qty -= take;
      remaining -= take;
    }
    const availableEnd = batchArr.reduce((acc, b) => acc + b.qty, 0);
    return { availableEnd, unmet: remaining, expiredToday };
  };

  const trajectory = [];
  for (const step of forecastSeries) {
    const dStr = step.date;
    const dem = step.predictedDemand;

    // 1. Add incoming deliveries on arrival date for WITH-delivery trajectory
    const arrivingToday = incomingEvents
      .filter((e) => e.date === dStr || (step.dayOffset === 1 && e.date <= dStr))
      .reduce((acc, e) => acc + e.qty, 0);
    if (arrivingToday > 0) {
      withDelivBatches.push({ qty: arrivingToday, expiryDate: addDaysIso(dStr, 365) });
      withDelivBatches.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
    }

    const rNo = consumeFEFO(noDelivBatches, dem, dStr);
    const rWith = consumeFEFO(withDelivBatches, dem, dStr);

    expiredDuringHorizon += rNo.expiredToday;
    maxShortageQty30d += rWith.unmet;

    if (stockoutDayWithoutDelivery === null && rNo.availableEnd <= 0.5) {
      stockoutDayWithoutDelivery = step.dayOffset;
    }
    if (stockoutDayWithDelivery === null && rWith.availableEnd <= 0.5) {
      stockoutDayWithDelivery = step.dayOffset;
    }

    trajectory.push({
      date: dStr,
      dayOffset: step.dayOffset,
      predictedDemand: dem,
      stockWithoutDelivery: Math.round(rNo.availableEnd),
      stockWithDelivery: Math.round(rWith.availableEnd),
      deliveryArriving: arrivingToday,
      expiredUnits: Math.round(rNo.expiredToday),
    });
  }

  return {
    trajectory,
    expiredDuringHorizon: Math.round(expiredDuringHorizon),
    stockoutDayWithoutDelivery,
    stockoutDayWithDelivery,
    estimatedShortageQty30d: Math.round(maxShortageQty30d),
  };
}

/**
 * Classifies stock-out risk into Critical / High / Medium / Low with transparent rules.
 */
function classifyRisk({ daysRemaining, leadTimeDays, priority, deliveryGapDays }) {
  const effectiveLead = Number(leadTimeDays) || 10;
  let riskLevel = 'Low';
  let ruleExplanation = '';

  if (daysRemaining <= 0) {
    riskLevel = 'Critical';
    ruleExplanation = 'Stock exhausted or all available batches are expired.';
  } else if (daysRemaining <= 7 || (deliveryGapDays !== null && deliveryGapDays > 0 && daysRemaining < effectiveLead)) {
    riskLevel = 'Critical';
    if (deliveryGapDays !== null && deliveryGapDays > 0) {
      ruleExplanation = `Stock runs out in ~${daysRemaining} days, which is ${deliveryGapDays} days BEFORE the expected delivery arrives.`;
    } else {
      ruleExplanation = `Only ~${daysRemaining} days of usable stock remain (below 7-day critical safety buffer).`;
    }
  } else if (daysRemaining <= effectiveLead + 3) {
    riskLevel = 'High';
    ruleExplanation = `Usable stock (${daysRemaining} days) is within supplier replenishment lead time (${effectiveLead} days + 3-day buffer).`;
  } else if (daysRemaining <= Math.max(effectiveLead + 10, 21)) {
    riskLevel = 'Medium';
    ruleExplanation = `Stock covers ~${daysRemaining} days; monitor consumption trends and schedule procurement soon.`;
  } else {
    riskLevel = 'Low';
    ruleExplanation = `Adequate usable stock covering ${daysRemaining > 30 ? '30+' : daysRemaining} days beyond replenishment lead time.`;
  }

  // Priority escalation note
  if (priority === 'Critical' && riskLevel === 'High' && daysRemaining <= 9) {
    riskLevel = 'Critical';
    ruleExplanation += ' Escalated due to Critical medicine priority.';
  }

  return { riskLevel, ruleExplanation };
}

/**
 * Generates the complete prediction snapshot across hospitals and medicines
 * strictly from the unified live store.
 */
function buildAllPredictions(storeState, options = {}) {
  const {
    hospitalFilter = null, // null = all
    demandMultiplier = 1.0,
    extraDelayDays = 0,
    outbreakBoost = 0,
    affectedCategories = null,
    horizonDays = 30,
  } = options;

  const today = todayIso();
  const hospMap = new Map(storeState.hospitals.map((h) => [h.hospitalId, h]));
  const medMap = new Map(storeState.medicines.map((m) => [m.medicineId, m]));
  const supMap = new Map(storeState.suppliers.map((s) => [s.supplierId, s]));

  // Group batches, consumption, and pending PRs by (hospitalId, medicineId)
  const batchByPair = new Map();
  for (const b of storeState.batches) {
    const key = `${b.hospitalId}__${b.medicineId}`;
    if (!batchByPair.has(key)) batchByPair.set(key, []);
    batchByPair.get(key).push(b);
  }

  const consByPair = new Map();
  for (const c of storeState.dailyConsumption) {
    const key = `${c.hospitalId}__${c.medicineId}`;
    if (!consByPair.has(key)) consByPair.set(key, []);
    consByPair.get(key).push(c);
  }

  const prByPair = new Map();
  for (const pr of storeState.purchaseRequests) {
    if (!['Pending Approval', 'Approved', 'Dispatched', 'Delayed'].includes(pr.status)) continue;
    const key = `${pr.hospitalId}__${pr.medicineId}`;
    if (!prByPair.has(key)) prByPair.set(key, []);
    prByPair.get(key).push(pr);
  }

  const allItems = [];

  for (const inv of storeState.inventory) {
    const hosp = hospMap.get(inv.hospitalId);
    const med = medMap.get(inv.medicineId);
    if (!hosp || !med) continue;

    const key = `${inv.hospitalId}__${inv.medicineId}`;
    const pairBatches = batchByPair.get(key) || [];
    const pairCons = consByPair.get(key) || [];
    const pairPrs = (prByPair.get(key) || []).sort((a, b) =>
      String(a.expectedDeliveryDate || '9999').localeCompare(String(b.expectedDeliveryDate || '9999'))
    );
    const supplier = supMap.get(med.supplierId);

    const catAffected = !affectedCategories || affectedCategories.includes(med.category);
    const effMult = catAffected ? demandMultiplier : 1.0;
    const effOutbreak = catAffected ? outbreakBoost : 0;

    const forecast = computeBaselineForecast(pairCons, horizonDays, effMult, effOutbreak);

    // Physical vs usable (non-expired today) vs expiring within 30 days
    let physicalStock = 0;
    let usableStock = 0;
    let expiredStock = 0;
    let expiringIn30Days = 0;
    for (const b of pairBatches) {
      const q = Math.max(0, Number(b.quantity) || 0);
      physicalStock += q;
      const dExp = diffDays(b.expiryDate, today);
      if (dExp < 0 || b.status === 'Expired') {
        expiredStock += q;
      } else if (b.status !== 'Quarantined') {
        usableStock += q;
        if (dExp <= 30) expiringIn30Days += q;
      }
    }

    const sim = simulateStockTrajectory({
      batches: pairBatches,
      forecastSeries: forecast.series,
      pendingDeliveries: pairPrs,
      extraDelayDays,
    });

    const avgDaily = forecast.avgDailyDemand || Number(inv.avgDailyDemand) || 1;
    // Exact days remaining (using trajectory when stockouts occur inside 30d; else ratio)
    const rawDaysRemaining =
      usableStock <= 0
        ? 0
        : sim.stockoutDayWithoutDelivery !== null
          ? sim.stockoutDayWithoutDelivery
          : Math.round((usableStock / Math.max(0.1, avgDaily)) * 10) / 10;

    const daysRemaining = Math.round(rawDaysRemaining * 10) / 10;
    const predictedStockoutDate =
      daysRemaining <= 0 ? today : daysRemaining <= 90 ? addDaysIso(today, Math.floor(daysRemaining)) : null;

    // Pending delivery & supply delay risk
    const nextPr = pairPrs[0] || null;
    const pendingOrderQty = pairPrs.reduce((acc, p) => acc + (Number(p.quantityOrdered) || 0), 0);
    const expectedDeliveryDate = nextPr?.expectedDeliveryDate
      ? addDaysIso(nextPr.expectedDeliveryDate, extraDelayDays)
      : null;
    const daysUntilDelivery = expectedDeliveryDate ? Math.max(0, diffDays(expectedDeliveryDate, today)) : null;

    const deliveryGapDays =
      daysUntilDelivery !== null && daysRemaining < daysUntilDelivery
        ? Math.ceil(daysUntilDelivery - daysRemaining)
        : null;

    const hasSupplyDelayRisk = Boolean(
      (deliveryGapDays !== null && deliveryGapDays > 0) ||
      (nextPr && (nextPr.status === 'Delayed' || Number(nextPr.delayDays) > 0))
    );

    const leadTimeDays = Number(med.leadTimeDays) || Number(supplier?.avgLeadTimeDays) || 10;
    const { riskLevel, ruleExplanation } = classifyRisk({
      daysRemaining,
      leadTimeDays,
      priority: med.priority,
      deliveryGapDays,
    });

    // Smart reorder recommendation (cover lead time + 14-day buffer + 5-day safety stock)
    const targetCoverDays = leadTimeDays + 19;
    const desiredQty = Math.ceil(avgDaily * targetCoverDays);
    const netPosition = usableStock - sim.expiredDuringHorizon + pendingOrderQty;
    const suggestedOrderQty = Math.max(0, Math.ceil((desiredQty - netPosition) / 50) * 50);

    const needsReorder = riskLevel === 'Critical' || riskLevel === 'High' || (riskLevel === 'Medium' && suggestedOrderQty > 0);
    const recommendedOrderDate =
      riskLevel === 'Critical'
        ? today
        : daysRemaining > leadTimeDays + 3
          ? addDaysIso(today, Math.max(0, Math.floor(daysRemaining - leadTimeDays - 3)))
          : today;

    // Explainable AI summary
    const reasons = [];
    if (expiredStock > 0) reasons.push(`${expiredStock} expired units are excluded from usable stock.`);
    if (sim.expiredDuringHorizon > 0) reasons.push(`${sim.expiredDuringHorizon} units are projected to expire before consumption during the 30-day window.`);
    if (deliveryGapDays !== null && deliveryGapDays > 0) {
      reasons.push(`Expected delivery (${nextPr.requestId}) arrives in ${daysUntilDelivery} days, creating a ~${deliveryGapDays}-day shortage gap after stock runs out.`);
    } else if (pendingOrderQty === 0 && (riskLevel === 'Critical' || riskLevel === 'High')) {
      reasons.push(`No pending purchase request covers the ${leadTimeDays}-day supplier lead time.`);
    }
    if (demandMultiplier > 1.0 && catAffected) {
      reasons.push(`Scenario demand multiplier (${Math.round(demandMultiplier * 100)}%) accelerates depletion.`);
    }
    const explanation = `${riskLevel} stock-out risk (${med.priority} priority): ${ruleExplanation}${reasons.length ? ' ' + reasons.join(' ') : ''}`;

    allItems.push({
      hospitalId: inv.hospitalId,
      hospitalName: hosp.name,
      hospitalShortName: hosp.shortName,
      medicineId: inv.medicineId,
      medicineName: med.name,
      category: med.category,
      unit: med.unit,
      priority: med.priority,
      storage: med.storage,
      supplierId: med.supplierId,
      supplierName: supplier?.name || med.supplierId,
      leadTimeDays,
      physicalStock,
      usableStock,
      expiredStock,
      expiringIn30Days,
      expiredDuringHorizon: sim.expiredDuringHorizon,
      avgDailyDemand: avgDaily,
      forecastTotals: forecast.totals,
      daysRemaining,
      predictedStockoutDate,
      stockoutDayWithDelivery: sim.stockoutDayWithDelivery,
      estimatedShortageQty30d: Math.max(
        0,
        deliveryGapDays && deliveryGapDays > 0 ? Math.round(deliveryGapDays * avgDaily) : sim.estimatedShortageQty30d
      ),
      pendingOrderQty,
      nextPurchaseRequestId: nextPr?.requestId || null,
      nextDeliveryStatus: nextPr?.status || null,
      expectedDeliveryDate,
      daysUntilDelivery,
      deliveryDelayDays: (Number(nextPr?.delayDays) || 0) + extraDelayDays,
      deliveryGapDays,
      hasSupplyDelayRisk,
      riskLevel,
      riskScore:
        Math.min(100, Math.round(
          (RISK_ORDER[riskLevel] * 18) +
          (PRIORITY_WEIGHT[med.priority] * 6) +
          (deliveryGapDays ? Math.min(18, deliveryGapDays * 2) : 0) +
          Math.max(0, 12 - Math.min(12, daysRemaining))
        )),
      needsReorder,
      suggestedOrderQty,
      recommendedOrderDate,
      urgency: riskLevel === 'Critical' ? 'Immediate' : riskLevel === 'High' ? 'Within 48 Hours' : riskLevel === 'Medium' ? 'Within 7 Days' : 'Routine',
      explanation,
      forecastEngine: forecast.engine,
      isExcess: daysRemaining >= 32,
      excessAvailableQty:
        daysRemaining >= 32 ? Math.max(0, Math.floor((usableStock - avgDaily * 24) / 25) * 25) : 0,
    });
  }

  // Inter-hospital redistribution recommendations (strictly match excess usable -> shortage)
  const redistributionSuggestions = [];
  const byMed = new Map();
  for (const item of allItems) {
    if (!byMed.has(item.medicineId)) byMed.set(item.medicineId, []);
    byMed.get(item.medicineId).push(item);
  }

  for (const [, rows] of byMed.entries()) {
    const shortages = rows
      .filter((r) => r.riskLevel === 'Critical' || r.riskLevel === 'High')
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
    const donors = rows
      .filter((r) => r.excessAvailableQty >= 50)
      .sort((a, b) => b.excessAvailableQty - a.excessAvailableQty);

    for (const need of shortages) {
      if (hospitalFilter && need.hospitalId !== hospitalFilter && !donors.some((d) => d.hospitalId === hospitalFilter)) {
        continue;
      }
      const bestDonor = donors.find((d) => d.hospitalId !== need.hospitalId && d.excessAvailableQty >= 50);
      if (!bestDonor) continue;

      const targetGapQty = Math.max(
        Math.ceil(need.avgDailyDemand * (need.deliveryGapDays || 10)),
        Math.ceil(need.avgDailyDemand * 7)
      );
      const transferQty = Math.max(
        25,
        Math.min(bestDonor.excessAvailableQty, Math.ceil(targetGapQty / 25) * 25)
      );

      redistributionSuggestions.push({
        suggestionId: `REDIST-${need.medicineId}-${bestDonor.hospitalId.slice(-3)}-TO-${need.hospitalId.slice(-3)}`,
        medicineId: need.medicineId,
        medicineName: need.medicineName,
        priority: need.priority,
        unit: need.unit,
        sourceHospitalId: bestDonor.hospitalId,
        sourceHospitalName: bestDonor.hospitalName,
        sourceHospitalShort: bestDonor.hospitalShortName,
        sourceDaysRemaining: bestDonor.daysRemaining,
        sourceExcessQty: bestDonor.excessAvailableQty,
        targetHospitalId: need.hospitalId,
        targetHospitalName: need.hospitalName,
        targetHospitalShort: need.hospitalShortName,
        targetDaysRemaining: need.daysRemaining,
        targetRiskLevel: need.riskLevel,
        suggestedQuantity: transferQty,
        feasibility: bestDonor.storage.includes('Cold') ? 'Cold-Chain Vehicle Required' : 'Standard District Transfer',
        reason: `${need.hospitalShortName} faces ${need.riskLevel} risk (~${need.daysRemaining}d left). ${bestDonor.hospitalShortName} holds ${bestDonor.daysRemaining}d of usable stock (${bestDonor.excessAvailableQty} excess ${need.unit}). Transferring ${transferQty} ${need.unit} bridges the shortage gap without depleting donor safety stock.`,
      });
    }
  }

  redistributionSuggestions.sort((a, b) => (PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]) || (a.targetDaysRemaining - b.targetDaysRemaining));

  // Filter items if scoped to a specific hospital
  const filtered = hospitalFilter ? allItems.filter((i) => i.hospitalId === hospitalFilter) : allItems;
  filtered.sort((a, b) =>
    (RISK_ORDER[b.riskLevel] - RISK_ORDER[a.riskLevel]) ||
    (PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]) ||
    (a.daysRemaining - b.daysRemaining)
  );

  // Summary counts
  const counts = { Critical: 0, High: 0, Medium: 0, Low: 0 };
  for (const item of filtered) counts[item.riskLevel] += 1;

  // Hospital-wise shortage comparison
  const hospitalSummary = storeState.hospitals
    .filter((h) => !hospitalFilter || h.hospitalId === hospitalFilter)
    .map((h) => {
      const rows = allItems.filter((i) => i.hospitalId === h.hospitalId);
      return {
        hospitalId: h.hospitalId,
        name: h.name,
        shortName: h.shortName,
        type: h.type,
        beds: h.beds,
        criticalCount: rows.filter((r) => r.riskLevel === 'Critical').length,
        highCount: rows.filter((r) => r.riskLevel === 'High').length,
        mediumCount: rows.filter((r) => r.riskLevel === 'Medium').length,
        lowCount: rows.filter((r) => r.riskLevel === 'Low').length,
        supplyDelayedCount: rows.filter((r) => r.hasSupplyDelayRisk).length,
        totalMedicines: rows.length,
        avgDaysCover: Math.round((rows.reduce((acc, r) => acc + Math.min(60, r.daysRemaining), 0) / Math.max(1, rows.length)) * 10) / 10,
      };
    });

  return {
    generatedAt: new Date().toISOString(),
    referenceDate: today,
    isSyntheticDemoData: true,
    riskCriteria: {
      Critical: '≤ 7 days usable stock OR delivery arrives after predicted stock-out date (or Critical medicine ≤ 9 days).',
      High: 'Usable stock within supplier lead time + 3 days safety buffer.',
      Medium: 'Usable stock covers 14–21 days (or lead time + 4–10 days).',
      Low: 'Adequate usable stock (> 21 days and beyond lead time buffer).',
    },
    summary: {
      totalEvaluated: filtered.length,
      counts,
      predictedStockouts14d: filtered.filter((i) => i.daysRemaining <= 14).length,
      supplyDelayAlerts: filtered.filter((i) => i.hasSupplyDelayRisk).length,
      reorderRecommendations: filtered.filter((i) => i.needsReorder && i.suggestedOrderQty > 0).length,
      redistributionOpportunities: redistributionSuggestions.length,
    },
    hospitalSummary,
    predictions: filtered,
    redistributionSuggestions,
    allMatrix: allItems.map((i) => ({
      hospitalId: i.hospitalId,
      hospitalShortName: i.hospitalShortName,
      medicineId: i.medicineId,
      medicineName: i.medicineName,
      priority: i.priority,
      riskLevel: i.riskLevel,
      daysRemaining: i.daysRemaining,
      usableStock: i.usableStock,
      hasSupplyDelayRisk: i.hasSupplyDelayRisk,
    })),
  };
}

/**
 * Generates detailed forecast + trajectory for a single hospital-medicine pair.
 */
async function getDetailedForecast(storeState, hospitalId, medicineId, horizonDays = 30, demandMultiplier = 1.0, extraDelayDays = 0, additionalStock = 0) {
  const med = storeState.medicines.find((m) => m.medicineId === medicineId);
  const hosp = storeState.hospitals.find((h) => h.hospitalId === hospitalId);
  if (!med || !hosp) return null;

  const history = storeState.dailyConsumption
    .filter((c) => c.hospitalId === hospitalId && c.medicineId === medicineId)
    .sort((a, b) => a.date.localeCompare(b.date));

  const batches = storeState.batches.filter((b) => b.hospitalId === hospitalId && b.medicineId === medicineId);
  const pendingPrs = storeState.purchaseRequests.filter(
    (p) => p.hospitalId === hospitalId && p.medicineId === medicineId && ['Pending Approval', 'Approved', 'Dispatched', 'Delayed'].includes(p.status)
  );

  // Prefer Python FastAPI ML service when running; fallback deterministically
  let forecast = await tryPythonForecast(hospitalId, medicineId, history, horizonDays, demandMultiplier);
  if (!forecast) {
    forecast = computeBaselineForecast(history, horizonDays, demandMultiplier, 0);
  }

  const sim = simulateStockTrajectory({
    batches,
    forecastSeries: forecast.series,
    pendingDeliveries: pendingPrs,
    extraDelayDays,
    additionalStockNow: additionalStock,
  });

  const today = todayIso();
  const usableStock = batches
    .filter((b) => b.expiryDate >= today && b.status !== 'Quarantined' && b.status !== 'Expired')
    .reduce((acc, b) => acc + (Number(b.quantity) || 0), 0);

  return {
    hospitalId,
    hospitalName: hosp.name,
    medicineId,
    medicineName: med.name,
    category: med.category,
    priority: med.priority,
    unit: med.unit,
    leadTimeDays: med.leadTimeDays,
    usableStock,
    engine: forecast.engine,
    isSyntheticDemoData: true,
    avgDailyDemand: forecast.avgDailyDemand,
    totals: forecast.totals,
    history: history.slice(-30).map((h) => ({
      date: h.date,
      quantityConsumed: h.quantityConsumed,
      patientVolumeAggregate: h.patientVolumeAggregate,
      outbreakIndex: h.outbreakIndex,
    })),
    forecastSeries: forecast.series,
    stockTrajectory: sim.trajectory,
    expiredDuringHorizon: sim.expiredDuringHorizon,
    stockoutDayWithoutDelivery: sim.stockoutDayWithoutDelivery,
    stockoutDayWithDelivery: sim.stockoutDayWithDelivery,
    estimatedShortageQty30d: sim.estimatedShortageQty30d,
    pendingDeliveries: pendingPrs,
    batches: batches.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)),
  };
}

/**
 * Read-only Scenario Simulator comparing Baseline vs Simulated scenario.
 */
async function runScenarioSimulation(storeState, params) {
  const {
    hospitalId,
    medicineId,
    demandIncreasePct = 0,
    deliveryDelayDays = 0,
    emergencyDemandUnitsPerDay = 0,
    additionalStockUnits = 0,
    transferInUnits = 0,
  } = params;

  const med = storeState.medicines.find((m) => m.medicineId === medicineId);
  const hosp = storeState.hospitals.find((h) => h.hospitalId === hospitalId);
  if (!med || !hosp) return null;

  const history = storeState.dailyConsumption
    .filter((c) => c.hospitalId === hospitalId && c.medicineId === medicineId)
    .sort((a, b) => a.date.localeCompare(b.date));

  const batches = storeState.batches.filter((b) => b.hospitalId === hospitalId && b.medicineId === medicineId);
  const pendingPrs = storeState.purchaseRequests.filter(
    (p) => p.hospitalId === hospitalId && p.medicineId === medicineId && ['Pending Approval', 'Approved', 'Dispatched', 'Delayed'].includes(p.status)
  );

  const baselineFc = computeBaselineForecast(history, 30, 1.0, 0);
  const baselineSim = simulateStockTrajectory({
    batches,
    forecastSeries: baselineFc.series,
    pendingDeliveries: pendingPrs,
    extraDelayDays: 0,
    additionalStockNow: 0,
  });

  const demandMultiplier = 1 + Number(demandIncreasePct) / 100;
  const simFcRaw = computeBaselineForecast(history, 30, demandMultiplier, 0);
  const simSeries = simFcRaw.series.map((p) => ({
    ...p,
    predictedDemand: Math.round((p.predictedDemand + Math.max(0, Number(emergencyDemandUnitsPerDay) || 0)) * 10) / 10,
  }));

  const extraStockTotal = Math.max(0, Number(additionalStockUnits) || 0) + Math.max(0, Number(transferInUnits) || 0);
  const simTraj = simulateStockTrajectory({
    batches,
    forecastSeries: simSeries,
    pendingDeliveries: pendingPrs,
    extraDelayDays: Math.max(0, Number(deliveryDelayDays) || 0),
    additionalStockNow: extraStockTotal,
  });

  const today = todayIso();
  const baseUsable = batches
    .filter((b) => b.expiryDate >= today && b.status !== 'Quarantined' && b.status !== 'Expired')
    .reduce((acc, b) => acc + (Number(b.quantity) || 0), 0);

  const baseDays =
    baselineSim.stockoutDayWithoutDelivery !== null
      ? baselineSim.stockoutDayWithoutDelivery
      : Math.round((baseUsable / Math.max(0.1, baselineFc.avgDailyDemand)) * 10) / 10;

  const simDailyAvg =
    Math.round((simSeries.slice(0, 7).reduce((a, p) => a + p.predictedDemand, 0) / 7) * 10) / 10;
  const simDays =
    simTraj.stockoutDayWithoutDelivery !== null
      ? simTraj.stockoutDayWithoutDelivery
      : Math.round(((baseUsable + extraStockTotal) / Math.max(0.1, simDailyAvg)) * 10) / 10;

  const nextPr = pendingPrs[0] || null;
  const baseDeliveryDays = nextPr ? Math.max(0, diffDays(nextPr.expectedDeliveryDate, today)) : null;
  const simDeliveryDays = baseDeliveryDays !== null ? baseDeliveryDays + Math.max(0, Number(deliveryDelayDays) || 0) : null;

  const baseRisk = classifyRisk({
    daysRemaining: baseDays,
    leadTimeDays: med.leadTimeDays,
    priority: med.priority,
    deliveryGapDays: baseDeliveryDays !== null && baseDays < baseDeliveryDays ? Math.ceil(baseDeliveryDays - baseDays) : null,
  });

  const simRisk = classifyRisk({
    daysRemaining: simDays,
    leadTimeDays: med.leadTimeDays,
    priority: med.priority,
    deliveryGapDays: simDeliveryDays !== null && simDays < simDeliveryDays ? Math.ceil(simDeliveryDays - simDays) : null,
  });

  return {
    isSimulated: true,
    note: 'SIMULATED SCENARIO — Read-only projection. Live hospital inventory is NOT modified.',
    hospitalName: hosp.name,
    medicineName: med.name,
    unit: med.unit,
    priority: med.priority,
    inputs: {
      demandIncreasePct: Number(demandIncreasePct) || 0,
      deliveryDelayDays: Number(deliveryDelayDays) || 0,
      emergencyDemandUnitsPerDay: Number(emergencyDemandUnitsPerDay) || 0,
      additionalStockUnits: Number(additionalStockUnits) || 0,
      transferInUnits: Number(transferInUnits) || 0,
    },
    baseline: {
      usableStock: baseUsable,
      avgDailyDemand: baselineFc.avgDailyDemand,
      daysRemaining: baseDays,
      predictedStockoutDate: baseDays <= 90 ? addDaysIso(today, Math.floor(baseDays)) : null,
      riskLevel: baseRisk.riskLevel,
      shortageQty30d: baselineSim.estimatedShortageQty30d,
      deliveryDays: baseDeliveryDays,
    },
    simulated: {
      effectiveStock: baseUsable + extraStockTotal,
      avgDailyDemand: simDailyAvg,
      daysRemaining: simDays,
      predictedStockoutDate: simDays <= 90 ? addDaysIso(today, Math.floor(simDays)) : null,
      riskLevel: simRisk.riskLevel,
      shortageQty30d: simTraj.estimatedShortageQty30d,
      deliveryDays: simDeliveryDays,
    },
    deltaDays: Math.round((simDays - baseDays) * 10) / 10,
    comparisonSeries: baselineSim.trajectory.map((b, idx) => ({
      dayOffset: b.dayOffset,
      date: b.date,
      baselineStock: b.stockWithDelivery,
      simulatedStock: simTraj.trajectory[idx]?.stockWithDelivery ?? 0,
    })),
    recommendation:
      simRisk.riskLevel === 'Critical' || simRisk.riskLevel === 'High'
        ? `Under this scenario, ${med.name} reaches ${simRisk.riskLevel} risk (~${simDays} days cover). Recommend staging at least ${Math.ceil(simDailyAvg * (med.leadTimeDays + 10) - (baseUsable + extraStockTotal))} additional ${med.unit} via emergency procurement or inter-hospital transfer.`
        : `Under this scenario, ${med.name} remains at ${simRisk.riskLevel} risk (~${simDays} days cover). No emergency intervention required.`,
  };
}

module.exports = {
  buildAllPredictions,
  getDetailedForecast,
  runScenarioSimulation,
  loadMlMetrics,
  classifyRisk,
  todayIso,
  addDaysIso,
  diffDays,
};
