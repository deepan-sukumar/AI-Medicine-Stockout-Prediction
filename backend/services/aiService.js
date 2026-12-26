/**
 * Explainable AI Assistant Service for MediForecast AI
 *
 * Uses Gemini (when GEMINI_API_KEY is configured) strictly to explain VERIFIED
 * backend forecasting engine outputs in clear plain language — NEVER inventing
 * stock counts, predictions, or accuracy numbers.
 * Falls back cleanly to a deterministic grounded response when no API key is present.
 */

const { evaluateSafety } = require('./aiSafetyGuard');
const { buildAllPredictions, loadMlMetrics } = require('./forecastingEngine');

let GoogleGenAI = null;
try {
  const pkg = require('@google/genai');
  GoogleGenAI = pkg.GoogleGenAI;
} catch {
  GoogleGenAI = null;
}

const SYSTEM_INSTRUCTION = `
You are MediForecast AI Assistant, an operational supply-chain intelligence copilot for government hospital administrators, pharmacists, and district procurement officers.

STRICT RULES:
1. NEVER diagnose illnesses, recommend treatments, prescribe medicines, or give patient dosage advice.
2. ONLY cite numbers provided in the VERIFIED FORECAST CONTEXT JSON below. NEVER invent stock levels, delivery dates, hospitals, or accuracy percentages.
3. Keep answers clear, concise, structured, and action-oriented. Use short bullet lists or compact Markdown tables where helpful.
4. Clearly note when metrics or records come from synthetic demonstration data.
5. Emphasize preventive actions: urgent purchase orders, supply delay escalation, expiry-aware FEFO usage, and administrator-approved inter-hospital transfers.
`;

function buildDeterministicExplanation(query, snapshot, metrics) {
  const q = String(query || '').toLowerCase();
  const critical = snapshot.predictions.filter((p) => p.riskLevel === 'Critical');
  const high = snapshot.predictions.filter((p) => p.riskLevel === 'High');
  const delayed = snapshot.predictions.filter((p) => p.hasSupplyDelayRisk);
  const transfers = snapshot.redistributionSuggestions;

  // Accuracy question
  if (q.includes('accuracy') || q.includes('mae') || q.includes('rmse') || q.includes('wape') || q.includes('model')) {
    if (!metrics) {
      return `MODEL VALIDATION STATUS\n\nModel metrics are not yet generated. Run \`python ml_service/train_and_evaluate.py\` to generate time-aware validation metrics (MAE, RMSE, WAPE).`;
    }
    const rf = metrics.models.randomForest;
    const ma = metrics.models.movingAverage;
    return [
      `MODEL ACCURACY & VALIDATION SUMMARY (Synthetic Demo Data)`,
      ``,
      `Evaluation uses a strict chronological split (${metrics.validationMethod}) splitting at **${metrics.splitDate}** (${metrics.trainSamples} train rows / ${metrics.testSamples} holdout test rows).`,
      ``,
      `| Model | MAE | RMSE | WAPE |`,
      `| :--- | ---: | ---: | ---: |`,
      `| **Random Forest Regressor** | ${rf.mae} | ${rf.rmse} | ${rf.wape}% |`,
      `| 7-Day Moving Average Baseline | ${ma.mae} | ${ma.rmse} | ${ma.wape}% |`,
      ``,
      `**Note:** ${metrics.disclaimer}`,
    ].join('\n');
  }

  // Paracetamol specific inquiry
  if (q.includes('paracetamol')) {
    const matches = snapshot.predictions.filter((p) => p.medicineName.toLowerCase().includes('paracetamol'));
    if (matches.length > 0) {
      const top = matches[0];
      const tr = transfers.find((t) => t.medicineId === top.medicineId && t.targetHospitalId === top.hospitalId);
      return [
        `PARACETAMOL STOCK-OUT ASSESSMENT`,
        ``,
        `Highest risk facility: **${top.hospitalName}** — **${top.riskLevel} Risk** (${top.priority} priority).`,
        ``,
        `- **Usable Stock:** ${top.usableStock.toLocaleString()} ${top.unit}${top.expiredStock > 0 ? ` (${top.expiredStock} expired excluded)` : ''}`,
        `- **Predicted Daily Demand:** ${top.avgDailyDemand} ${top.unit}/day`,
        `- **Expected Stock-Out:** ~${top.daysRemaining} days${top.predictedStockoutDate ? ` (${top.predictedStockoutDate})` : ''}`,
        `- **Pending Delivery:** ${top.nextPurchaseRequestId ? `${top.nextPurchaseRequestId} (${top.pendingOrderQty} ${top.unit}) due in ${top.daysUntilDelivery} days (${top.expectedDeliveryDate})` : 'None scheduled'}`,
        ``,
        `**Why:** ${top.explanation}`,
        ``,
        `**Recommended Actions:**`,
        `1. Expedite or approve procurement of **${top.suggestedOrderQty.toLocaleString()} ${top.unit}**.`,
        tr
          ? `2. Request admin-approved transfer of **${tr.suggestedQuantity} ${top.unit}** from **${tr.sourceHospitalName}** (which holds ${tr.sourceDaysRemaining} days of stock).`
          : `2. Monitor daily OPD fever/analgesic demand closely and prioritize FEFO dispensing.`,
      ].join('\n');
    }
  }

  // Transfer / redistribution inquiry
  if (q.includes('transfer') || q.includes('redistrib') || q.includes('excess') || q.includes('shift')) {
    if (transfers.length === 0) {
      return `INTER-HOSPITAL REDISTRIBUTION\n\nNo excess-to-shortage transfer matches are currently identified within the authorized hospital scope.`;
    }
    const rows = transfers.slice(0, 6).map(
      (t) => `| ${t.medicineName} | ${t.sourceHospitalShort} (${t.sourceDaysRemaining}d) | ${t.targetHospitalShort} (${t.targetDaysRemaining}d) | ${t.suggestedQuantity} ${t.unit} | ${t.targetRiskLevel} |`
    );
    return [
      `INTER-HOSPITAL STOCK REDISTRIBUTION SUGGESTIONS`,
      ``,
      `**${transfers.length}** transfer opportunities identified where donor hospitals retain excess usable stock (>24 days buffer after transfer).`,
      ``,
      `| Medicine | Source (Excess) | Target (Shortage) | Suggested Qty | Target Risk |`,
      `| :--- | :--- | :--- | ---: | :--- |`,
      ...rows,
      ``,
      `**Important:** All transfers require explicit District Administrator approval in **Supply Management → Inter-Hospital Transfers** before stock is moved.`,
    ].join('\n');
  }

  // Supply delay inquiry
  if (q.includes('delay') || q.includes('late') || q.includes('delivery') || q.includes('supplier')) {
    if (delayed.length === 0) {
      return `SUPPLY DELAY ANALYSIS\n\nNo pending supplier deliveries are currently projected to arrive after stock exhaustion.`;
    }
    const rows = delayed.slice(0, 6).map(
      (d) => `| ${d.medicineName} | ${d.hospitalShortName} | ${d.daysRemaining}d | ${d.daysUntilDelivery ?? '—'}d | ${d.deliveryGapDays ? `+${d.deliveryGapDays}d gap` : `${d.deliveryDelayDays}d late`} |`
    );
    return [
      `SUPPLY DELAY RISK ANALYSIS`,
      ``,
      `**${delayed.length}** hospital-medicine pairs face delivery delays or arrival gaps after projected stock-out.`,
      ``,
      `| Medicine | Hospital | Stock-Out In | Delivery In | Shortage Gap |`,
      `| :--- | :--- | ---: | ---: | :--- |`,
      ...rows,
      ``,
      `**Recommended Actions:**`,
      `1. Escalate delayed purchase orders with suppliers inside **Supply Management**.`,
      `2. Bridge shortage gaps using recommended inter-hospital transfers.`,
    ].join('\n');
  }

  // Default executive risk briefing
  const topList = [...critical, ...high].slice(0, 7);
  const rows = topList.map(
    (p) => `| ${p.medicineName} | ${p.hospitalShortName} | ${p.usableStock} ${p.unit} | ${p.avgDailyDemand}/d | ~${p.daysRemaining}d | ${p.riskLevel} |`
  );

  return [
    `MEDICINE STOCK-OUT RISK BRIEFING`,
    ``,
    `**${critical.length}** critical-risk and **${high.length}** high-risk medicine items require attention (**${delayed.length}** with supply delay risk; **${transfers.length}** transfer opportunities).`,
    ``,
    rows.length
      ? [`| Medicine | Hospital | Usable Stock | Daily Demand | Days Left | Risk |`, `| :--- | :--- | ---: | ---: | ---: | :--- |`, ...rows].join('\n')
      : `All monitored medicines are currently at Medium or Low risk.`,
    ``,
    `**Recommended Actions:**`,
    `1. Prioritize immediate purchase requests for **Critical** medicines with fewer than 7 days of usable stock.`,
    `2. Review **${transfers.length}** inter-hospital redistribution recommendations to cover near-term gaps before delayed deliveries arrive.`,
    `3. Run the **Scenario Simulator** to stress-test seasonal demand surges (+20% to +50%) or extra supplier delays.`,
    ``,
    `_Source: Live MediForecast AI prediction engine on synthetic demonstration data._`,
  ].join('\n');
}

async function handleAssistantQuery(storeState, query, hospitalFilter = null) {
  const safety = evaluateSafety(query);
  if (!safety.isSafe) {
    return {
      answer: safety.refusalText,
      blockedBySafetyGuard: true,
      isEmergency: Boolean(safety.isEmergency),
      source: 'safety-guard',
    };
  }

  const snapshot = buildAllPredictions(storeState, { hospitalFilter });
  const metrics = loadMlMetrics();

  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const modelName = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();

  if (geminiKey && GoogleGenAI) {
    try {
      const ai = new GoogleGenAI({ apiKey: geminiKey });
      const compactContext = {
        referenceDate: snapshot.referenceDate,
        isSyntheticDemoData: true,
        summary: snapshot.summary,
        topRisks: snapshot.predictions.slice(0, 12).map((p) => ({
          hospital: p.hospitalShortName,
          medicine: p.medicineName,
          priority: p.priority,
          riskLevel: p.riskLevel,
          usableStock: p.usableStock,
          expiredStock: p.expiredStock,
          unit: p.unit,
          avgDailyDemand: p.avgDailyDemand,
          daysRemaining: p.daysRemaining,
          predictedStockoutDate: p.predictedStockoutDate,
          pendingOrderQty: p.pendingOrderQty,
          daysUntilDelivery: p.daysUntilDelivery,
          deliveryGapDays: p.deliveryGapDays,
          suggestedOrderQty: p.suggestedOrderQty,
          reason: p.explanation,
        })),
        redistributionSuggestions: snapshot.redistributionSuggestions.slice(0, 6),
        mlValidationMetrics: metrics ? metrics.models : null,
      };

      const prompt = `VERIFIED FORECAST CONTEXT (JSON):\n${JSON.stringify(compactContext, null, 2)}\n\nUSER QUESTION: ${query}`;
      const response = await ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: { systemInstruction: SYSTEM_INSTRUCTION },
      });
      const text = response?.text;
      if (text) {
        return {
          answer: text,
          blockedBySafetyGuard: false,
          source: `gemini:${modelName}`,
          isSyntheticDemoData: true,
        };
      }
    } catch (err) {
      console.warn('Gemini call fell back to deterministic engine:', err.message);
    }
  }

  return {
    answer: buildDeterministicExplanation(query, snapshot, metrics),
    blockedBySafetyGuard: false,
    source: 'deterministic-forecast-engine',
    isSyntheticDemoData: true,
  };
}

module.exports = {
  handleAssistantQuery,
};
