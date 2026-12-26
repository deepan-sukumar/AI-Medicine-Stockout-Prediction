export type UserRole = 'district_admin' | 'hospital_admin' | 'pharmacist' | 'procurement_officer';
export type RiskLevel = 'Critical' | 'High' | 'Medium' | 'Low';
export type PriorityLevel = 'Critical' | 'Essential' | 'Routine';
export type WorkspaceId = 'dashboard' | 'inventory' | 'supply' | 'ai';

export interface AuthUser {
  userId: string;
  fullName: string;
  email: string;
  role: UserRole;
  roleLabel: string;
  districtId: string;
  hospitalId: string;
  hospitalName: string;
  department?: string;
}

export interface Hospital {
  hospitalId: string;
  districtId?: string;
  name: string;
  shortName: string;
  type?: string;
  beds?: number;
  dailyOpdAvg?: number;
  location?: string;
  contactPhone?: string;
  status?: string;
}

export interface MedicineCatalogItem {
  medicineId: string;
  name: string;
  genericName: string;
  category: string;
  unit: string;
  priority: PriorityLevel;
  supplierId: string;
  leadTimeDays: number;
  unitCost: number;
  storage: string;
}

export interface InventoryRow {
  inventoryId: string;
  hospitalId: string;
  hospitalName: string;
  hospitalShortName: string;
  medicineId: string;
  medicineName: string;
  genericName: string;
  category: string;
  priority: PriorityLevel;
  unit: string;
  storage: string;
  unitCost: number;
  leadTimeDays: number;
  supplierId: string;
  physicalStock: number;
  usableStock: number;
  expiredStock: number;
  expiringIn30Days: number;
  avgDailyDemand: number;
  reorderPoint: number;
  safetyStock: number;
  daysRemaining: number;
  riskLevel: RiskLevel;
  predictedStockoutDate: string | null;
  lastUpdated: string;
}

export interface BatchRow {
  batchId: string;
  batchNumber: string;
  hospitalId: string;
  hospitalShortName?: string;
  medicineId: string;
  medicineName: string;
  supplierId: string;
  quantity: number;
  initialQuantity: number;
  manufacturingDate: string;
  expiryDate: string;
  receivedDate: string;
  status: string;
  daysToExpiry?: number;
}

export interface ConsumptionRecord {
  recordId: string;
  hospitalId: string;
  medicineId: string;
  medicineName: string;
  date: string;
  quantityConsumed: number;
  patientVolumeAggregate: number;
  outbreakIndex: number;
  source: string;
}

export interface StockMovement {
  movementId: string;
  hospitalId: string;
  medicineId: string;
  medicineName: string;
  type: string;
  quantity: number;
  date: string;
  reference: string;
  recordedBy: string;
  notes: string;
}

export interface Supplier {
  supplierId: string;
  name: string;
  code: string;
  contactPerson: string;
  email: string;
  phone: string;
  avgLeadTimeDays: number;
  reliabilityScore: number;
  category: string;
  status: string;
}

export interface PurchaseRequest {
  requestId: string;
  hospitalId: string;
  hospitalName: string;
  medicineId: string;
  medicineName: string;
  supplierId: string;
  supplierName: string;
  quantityOrdered: number;
  unitCost: number;
  estimatedCost: number;
  priority: PriorityLevel;
  status: 'Pending Approval' | 'Approved' | 'Dispatched' | 'Delayed' | 'Delivered' | 'Cancelled';
  requestedBy: string;
  requestedDate: string;
  approvedDate: string | null;
  expectedDeliveryDate: string;
  actualDeliveryDate: string | null;
  delayDays: number;
  notes: string;
}

export interface StockTransfer {
  transferId: string;
  medicineId: string;
  medicineName: string;
  sourceHospitalId: string;
  sourceHospitalName: string;
  targetHospitalId: string;
  targetHospitalName: string;
  quantity: number;
  status: 'Pending Approval' | 'Approved' | 'Completed' | 'Rejected';
  reason: string;
  requestedBy: string;
  requestedDate: string;
  approvedBy: string | null;
  approvedDate: string | null;
  completedDate: string | null;
}

export interface PredictionItem {
  hospitalId: string;
  hospitalName: string;
  hospitalShortName: string;
  medicineId: string;
  medicineName: string;
  category: string;
  unit: string;
  priority: PriorityLevel;
  storage: string;
  supplierId: string;
  supplierName: string;
  leadTimeDays: number;
  physicalStock: number;
  usableStock: number;
  expiredStock: number;
  expiringIn30Days: number;
  expiredDuringHorizon: number;
  avgDailyDemand: number;
  forecastTotals: {
    next7Days: number;
    next15Days: number;
    next30Days: number;
  };
  daysRemaining: number;
  predictedStockoutDate: string | null;
  stockoutDayWithDelivery: number | null;
  estimatedShortageQty30d: number;
  pendingOrderQty: number;
  nextPurchaseRequestId: string | null;
  nextDeliveryStatus: string | null;
  expectedDeliveryDate: string | null;
  daysUntilDelivery: number | null;
  deliveryDelayDays: number;
  deliveryGapDays: number | null;
  hasSupplyDelayRisk: boolean;
  riskLevel: RiskLevel;
  riskScore: number;
  needsReorder: boolean;
  suggestedOrderQty: number;
  recommendedOrderDate: string;
  urgency: string;
  explanation: string;
  forecastEngine: string;
  isExcess: boolean;
  excessAvailableQty: number;
}

export interface RedistributionSuggestion {
  suggestionId: string;
  medicineId: string;
  medicineName: string;
  priority: PriorityLevel;
  unit: string;
  sourceHospitalId: string;
  sourceHospitalName: string;
  sourceHospitalShort: string;
  sourceDaysRemaining: number;
  sourceExcessQty: number;
  targetHospitalId: string;
  targetHospitalName: string;
  targetHospitalShort: string;
  targetDaysRemaining: number;
  targetRiskLevel: RiskLevel;
  suggestedQuantity: number;
  feasibility: string;
  reason: string;
}

export interface HospitalRiskSummary {
  hospitalId: string;
  name: string;
  shortName: string;
  type: string;
  beds: number;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  supplyDelayedCount: number;
  totalMedicines: number;
  avgDaysCover: number;
}

export interface ScenarioPreset {
  id: string;
  name: string;
  demandMultiplier: number;
  extraDelayDays: number;
  description: string;
}

export interface DashboardSummary {
  referenceDate: string;
  isSyntheticDemoData: boolean;
  scope: string;
  kpis: {
    totalHospitalsMonitored: number;
    totalMedicines: number;
    criticalRiskCount: number;
    highRiskCount: number;
    predictedStockouts14d: number;
    pendingProcurementRequests: number;
    upcomingDeliveries: number;
    delayedDeliveries: number;
    pendingTransfers: number;
  };
  availabilityOverview: Record<RiskLevel, number>;
  hospitalSummary: HospitalRiskSummary[];
  highRiskMedicines: PredictionItem[];
  upcomingShortages: PredictionItem[];
  heatmapMatrix: Array<{
    hospitalId: string;
    hospitalShortName: string;
    medicineId: string;
    medicineName: string;
    priority: PriorityLevel;
    riskLevel: RiskLevel;
    daysRemaining: number;
    usableStock: number;
    hasSupplyDelayRisk: boolean;
  }>;
  riskCriteria: Record<RiskLevel, string>;
  hospitals: Hospital[];
  medicines: Array<{ medicineId: string; name: string; priority: PriorityLevel; category: string }>;
}

export interface PredictionsResponse {
  generatedAt: string;
  referenceDate: string;
  isSyntheticDemoData: boolean;
  riskCriteria: Record<RiskLevel, string>;
  summary: {
    totalEvaluated: number;
    counts: Record<RiskLevel, number>;
    predictedStockouts14d: number;
    supplyDelayAlerts: number;
    reorderRecommendations: number;
    redistributionOpportunities: number;
  };
  hospitalSummary: HospitalRiskSummary[];
  predictions: PredictionItem[];
  redistributionSuggestions: RedistributionSuggestion[];
  activeScenario: { id: string; name: string; demandMultiplier: number; extraDelayDays: number };
  scenarioPresets: ScenarioPreset[];
}

export interface DetailedForecastResponse {
  hospitalId: string;
  hospitalName: string;
  medicineId: string;
  medicineName: string;
  category: string;
  priority: PriorityLevel;
  unit: string;
  leadTimeDays: number;
  usableStock: number;
  engine: string;
  isSyntheticDemoData: boolean;
  avgDailyDemand: number;
  totals: { next7Days: number; next15Days: number; next30Days: number };
  history: Array<{ date: string; quantityConsumed: number; patientVolumeAggregate: number; outbreakIndex: number }>;
  forecastSeries: Array<{
    date: string;
    dayOffset: number;
    predictedDemand: number;
    maBaseline: number;
    lowerBound: number;
    upperBound: number;
  }>;
  stockTrajectory: Array<{
    date: string;
    dayOffset: number;
    predictedDemand: number;
    stockWithoutDelivery: number;
    stockWithDelivery: number;
    deliveryArriving: number;
    expiredUnits: number;
  }>;
  expiredDuringHorizon: number;
  stockoutDayWithoutDelivery: number | null;
  stockoutDayWithDelivery: number | null;
  estimatedShortageQty30d: number;
  pendingDeliveries: PurchaseRequest[];
  batches: BatchRow[];
}

export interface MlAccuracyMetrics {
  modelName: string;
  baselineName: string;
  validationMethod: string;
  splitDate: string;
  trainSamples: number;
  testSamples: number;
  trainDateRange: [string, string];
  testDateRange: [string, string];
  isSyntheticDemoData: boolean;
  disclaimer: string;
  trainedAt: string;
  models: {
    randomForest: { mae: number; rmse: number; wape: number; residualStd: number };
    movingAverage: { mae: number; rmse: number; wape: number };
  };
  improvementOverBaseline: { maeDelta: number; rmseDelta: number; wapeDeltaPctPoints: number };
  featureImportances: Array<{ feature: string; importance: number }>;
  medicineAccuracy: Array<{
    medicineId: string;
    medicineName: string;
    category: string;
    samples: number;
    rfMae: number;
    rfWape: number;
    maMae: number;
    maWape: number;
  }>;
  sampleHoldoutSeries: Array<{ date: string; actual: number; rfPredicted: number; maPredicted: number }>;
}

export interface SimulationResponse {
  isSimulated: boolean;
  note: string;
  hospitalName: string;
  medicineName: string;
  unit: string;
  priority: PriorityLevel;
  inputs: {
    demandIncreasePct: number;
    deliveryDelayDays: number;
    emergencyDemandUnitsPerDay: number;
    additionalStockUnits: number;
    transferInUnits: number;
  };
  baseline: {
    usableStock: number;
    avgDailyDemand: number;
    daysRemaining: number;
    predictedStockoutDate: string | null;
    riskLevel: RiskLevel;
    shortageQty30d: number;
    deliveryDays: number | null;
  };
  simulated: {
    effectiveStock: number;
    avgDailyDemand: number;
    daysRemaining: number;
    predictedStockoutDate: string | null;
    riskLevel: RiskLevel;
    shortageQty30d: number;
    deliveryDays: number | null;
  };
  deltaDays: number;
  comparisonSeries: Array<{ dayOffset: number; date: string; baselineStock: number; simulatedStock: number }>;
  recommendation: string;
}
