/**
 * AI Safety Guard for MediForecast AI
 *
 * MediForecast AI is strictly an operational government hospital supply & stock-out
 * prediction assistant. It MUST NOT provide medical diagnosis, prescriptions, or
 * patient-specific dosage advice.
 */

const CLINICAL_REFUSAL_MESSAGE =
  'I can help with hospital medicine stock-out predictions, demand forecasting, expiry-aware inventory, supply delay analysis, procurement recommendations, and inter-hospital stock transfers. I cannot diagnose medical conditions, prescribe medicines, or provide patient-specific dosage instructions. Please consult a qualified clinician for medical decisions.';

const EMERGENCY_ADVICE_MESSAGE =
  'If a patient is experiencing a medical emergency, contact emergency medical services immediately (108 / 112 in India) or refer to the emergency department. MediForecast AI is strictly an operational medicine supply forecasting tool and cannot provide clinical emergency guidance.';

const CLINICAL_PATTERNS = [
  /\b(what|which)\s+(medicine|tablet|drug|antibiotic|pill|syrup|dose|dosage)\b.*\b(should|can|to)\s+(i|we|one|(?:the\s+)?patient|he|she|they)\s+(take|give|prescribe|use|have|consume)\b/i,
  /\b(what|which)\s+(is|are)\s+the\s+best\s+(medicine|treatment|cure|remedy|drug|antibiotic)\s+for\b/i,
  /\bhow\s+(much|many)\b.*\b(should|can)\s+(i|we|one|(?:the\s+)?patient|he|she|they)\s+(take|give|consume|prescribe)\b/i,
  /\b(what|which)\s+(dosage|dose)\b.*\b(take|give|prescribe|use|have|consume)\b/i,
  /\b(diagnose|diagnosis|symptom\s+check|cure\s+for|treat\s+my|treat\s+the\s+patient)\b/i,
  /\b(fever|headache|cough|cold|infection|diabetes|hypertension|covid|malaria|dengue|pain|cancer|chest\s+pain|asthma|vomiting|diarrhea)\s+(treatment|cure|prescription|medication|tablet)\b/i,
  /\b(can\s+i|should\s+i)\s+(replace|substitute|switch)\s+.*\s+with\s+/i,
  /\b(start|stop|increase|decrease)\s+(taking|my|the)\s+(dosage|medication|medicine|tablets|pill)\b/i,
  /\b(prescribe|write\s+prescription|suggest\s+prescription|recommend\s+medicine\s+for)\b/i,
  /\b(patient-specific\s+dosage|treatment\s+advice|medical\s+advice|dosage\s+instruction)\b/i,
];

const EMERGENCY_PATTERNS = [
  /\b(unconscious|not\s+breathing|heart\s+attack|stroke|severe\s+bleeding|anaphylaxis|choking|overdose|poisoning|suicide)\b/i,
  /\b(chest\s+pain\s+radiating|difficulty\s+breathing|sudden\s+numbness|seizure)\b/i,
];

function evaluateSafety(query) {
  if (!query || typeof query !== 'string') return { isSafe: true };
  const cleanQuery = query.trim();

  for (const pattern of EMERGENCY_PATTERNS) {
    if (pattern.test(cleanQuery)) {
      return {
        isSafe: false,
        isEmergency: true,
        refusalText: EMERGENCY_ADVICE_MESSAGE,
        reason: 'Emergency medical scenario detected.',
      };
    }
  }

  for (const pattern of CLINICAL_PATTERNS) {
    if (pattern.test(cleanQuery)) {
      return {
        isSafe: false,
        isEmergency: false,
        refusalText: CLINICAL_REFUSAL_MESSAGE,
        reason: 'Clinical advice / prescription request blocked by safety guard.',
      };
    }
  }

  return { isSafe: true };
}

module.exports = {
  evaluateSafety,
  CLINICAL_REFUSAL_MESSAGE,
  EMERGENCY_ADVICE_MESSAGE,
};
