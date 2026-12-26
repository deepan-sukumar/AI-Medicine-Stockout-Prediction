"""
MediForecast AI — FastAPI Demand Forecasting & Prediction Service

Runs a Scikit-learn Random Forest Regressor alongside a 7-day Moving Average baseline.
Provides recursive multi-step forecasts for 7, 15, and 30 days ahead.
"""

import json
import os
from datetime import datetime, timedelta
from typing import List, Optional

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MODEL_PATH = os.path.join(ROOT, "ml_service", "models", "demand_rf.joblib")
METRICS_PATH = os.path.join(ROOT, "data", "ml_metrics.json")

app = FastAPI(
    title="MediForecast AI — ML Forecasting Service",
    description="Time-aware medicine demand forecasting using Random Forest Regressor and Moving Average baseline.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

ARTIFACT = None
if os.path.exists(MODEL_PATH):
    ARTIFACT = joblib.load(MODEL_PATH)


class HistoryPoint(BaseModel):
    date: str
    quantityConsumed: float
    patientVolumeAggregate: float = 500.0
    outbreakIndex: float = 0.1


class ForecastRequest(BaseModel):
    hospitalId: str
    medicineId: str
    history: List[HistoryPoint]
    horizonDays: int = Field(default=30, ge=7, le=60)
    demandMultiplier: float = Field(default=1.0, ge=0.2, le=4.0)
    outbreakIndexOverride: Optional[float] = Field(default=None, ge=0.0, le=1.0)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "modelLoaded": ARTIFACT is not None,
        "modelType": "RandomForestRegressor",
        "syntheticDemoData": True,
    }


@app.get("/metrics")
def get_metrics():
    if not os.path.exists(METRICS_PATH):
        raise HTTPException(status_code=404, detail="Metrics not generated yet. Run train_and_evaluate.py.")
    with open(METRICS_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


@app.post("/forecast")
def forecast(req: ForecastRequest):
    if len(req.history) < 7:
        raise HTTPException(status_code=400, detail="At least 7 days of consumption history are required.")

    sorted_hist = sorted(req.history, key=lambda h: h.date)
    qty_series = [max(0.0, float(h.quantityConsumed)) for h in sorted_hist]
    last_date = datetime.fromisoformat(sorted_hist[-1].date[:10]).date()
    avg_pat_vol = float(np.mean([h.patientVolumeAggregate for h in sorted_hist[-14:]]))
    base_outbreak = float(np.mean([h.outbreakIndex for h in sorted_hist[-7:]]))
    if req.outbreakIndexOverride is not None:
        base_outbreak = req.outbreakIndexOverride

    ma_7 = float(np.mean(qty_series[-7:]))
    ma_14 = float(np.mean(qty_series[-min(14, len(qty_series)):]))

    # Use RF model when loaded and series has >= 14 days
    use_rf = ARTIFACT is not None and len(qty_series) >= 14
    predictions = []
    rolling_buf = list(qty_series)

    if use_rf:
        model = ARTIFACT["model"]
        hosp_cats = ARTIFACT["hospCategories"]
        med_cats = ARTIFACT["medCategories"]
        res_std = float(ARTIFACT.get("residualStd", max(1.0, ma_7 * 0.12)))
        hosp_code = hosp_cats.index(req.hospitalId) if req.hospitalId in hosp_cats else 0
        med_code = med_cats.index(req.medicineId) if req.medicineId in med_cats else 0
    else:
        res_std = max(1.0, ma_7 * 0.15)

    for step in range(1, req.horizonDays + 1):
        fut_date = last_date + timedelta(days=step)
        dow = fut_date.weekday()
        is_weekend = 1 if dow >= 5 else 0
        dow_mult = 0.78 if dow == 6 else (0.92 if dow == 5 else (1.08 if dow == 0 else 1.0))

        ma_val = round(max(0.0, ma_7 * dow_mult * req.demandMultiplier), 1)

        if use_rf:
            lag_1 = rolling_buf[-1]
            lag_7 = rolling_buf[-7]
            lag_14 = rolling_buf[-14]
            roll_mean_7 = float(np.mean(rolling_buf[-7:]))
            roll_mean_14 = float(np.mean(rolling_buf[-14:]))
            roll_std_7 = float(np.std(rolling_buf[-7:]))

            row = pd.DataFrame([{
                "lag_1": lag_1,
                "lag_7": lag_7,
                "lag_14": lag_14,
                "roll_mean_7": roll_mean_7,
                "roll_mean_14": roll_mean_14,
                "roll_std_7": roll_std_7,
                "dow": dow,
                "is_weekend": is_weekend,
                "month": fut_date.month,
                "patientVolumeAggregate": avg_pat_vol,
                "outbreakIndex": base_outbreak,
                "hosp_code": hosp_code,
                "med_code": med_code,
            }])
            raw_pred = float(model.predict(row)[0])
            rf_val = round(max(0.0, raw_pred * req.demandMultiplier), 1)
            rolling_buf.append(raw_pred)
        else:
            rf_val = ma_val

        # Widen uncertainty interval modestly over longer horizons (based on holdout residual std)
        spread = round(res_std * (1.0 + 0.025 * step) * 1.28, 1)  # ~80% interval
        predictions.append({
            "date": fut_date.isoformat(),
            "dayOffset": step,
            "rfForecast": rf_val,
            "maForecast": ma_val,
            "lowerBound": round(max(0.0, rf_val - spread), 1),
            "upperBound": round(rf_val + spread, 1),
        })

    def sum_days(n):
        return round(sum(p["rfForecast"] for p in predictions[:n]), 1)

    return {
        "hospitalId": req.hospitalId,
        "medicineId": req.medicineId,
        "engine": "python-fastapi-rf" if use_rf else "python-fastapi-ma-fallback",
        "isSyntheticDemoData": True,
        "avgDailyDemand7d": round(sum_days(7) / 7.0, 1),
        "totals": {
            "next7Days": sum_days(7),
            "next15Days": sum_days(15),
            "next30Days": sum_days(30),
        },
        "maBaselineDaily": round(ma_7 * req.demandMultiplier, 1),
        "predictions": predictions,
    }
