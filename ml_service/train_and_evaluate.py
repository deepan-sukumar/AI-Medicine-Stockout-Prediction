"""
MediForecast AI — Time-Aware ML Training & Validation Script

Compares:
1. Baseline: 7-day Moving Average
2. ML Model: Random Forest Regressor (Scikit-learn)

CRITICAL: Uses strict TIME-BASED train/test splitting (first 80% of dates for training,
final 20% of dates for holdout evaluation) — NO random splitting!

Saves:
- data/ml_metrics.json (authentic evaluation metrics MAE, RMSE, WAPE, feature importances)
- ml_service/models/demand_rf.joblib (trained model artifact)
"""

import json
import math
import os
from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SEED_PATH = os.path.join(ROOT, "data", "mediforecast_seed.json")
METRICS_PATH = os.path.join(ROOT, "data", "ml_metrics.json")
MODEL_DIR = os.path.join(ROOT, "ml_service", "models")
MODEL_PATH = os.path.join(MODEL_DIR, "demand_rf.joblib")

os.makedirs(MODEL_DIR, exist_ok=True)


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    df = df.sort_values(["hospitalId", "medicineId", "date"]).copy()
    grp = df.groupby(["hospitalId", "medicineId"])["quantityConsumed"]

    df["lag_1"] = grp.shift(1)
    df["lag_7"] = grp.shift(7)
    df["lag_14"] = grp.shift(14)
    df["roll_mean_7"] = grp.transform(lambda s: s.shift(1).rolling(7, min_periods=3).mean())
    df["roll_mean_14"] = grp.transform(lambda s: s.shift(1).rolling(14, min_periods=5).mean())
    df["roll_std_7"] = grp.transform(lambda s: s.shift(1).rolling(7, min_periods=3).std()).fillna(0.0)
    df["dow"] = pd.to_datetime(df["date"]).dt.dayofweek
    df["is_weekend"] = (df["dow"] >= 5).astype(int)
    df["month"] = pd.to_datetime(df["date"]).dt.month
    df["hosp_code"] = df["hospitalId"].astype("category").cat.codes
    df["med_code"] = df["medicineId"].astype("category").cat.codes

    return df.dropna(subset=["lag_1", "lag_7", "lag_14", "roll_mean_7", "roll_mean_14"]).copy()


def wape(y_true, y_pred) -> float:
    denom = float(np.sum(np.abs(y_true)))
    if denom == 0:
        return 0.0
    return float(np.sum(np.abs(y_true - y_pred)) / denom * 100.0)


def main():
    if not os.path.exists(SEED_PATH):
        raise FileNotFoundError(f"Seed dataset not found at {SEED_PATH}. Run scripts/generate_hospital_dataset.py first.")

    with open(SEED_PATH, "r", encoding="utf-8") as f:
        seed = json.load(f)

    raw_df = pd.DataFrame(seed["dailyConsumption"])
    feat_df = build_features(raw_df)

    # Strict chronological 80 / 20 split by date
    unique_dates = sorted(feat_df["date"].unique())
    split_idx = int(len(unique_dates) * 0.80)
    split_date = unique_dates[split_idx]

    train_df = feat_df[feat_df["date"] < split_date].copy()
    test_df = feat_df[feat_df["date"] >= split_date].copy()

    feature_cols = [
        "lag_1",
        "lag_7",
        "lag_14",
        "roll_mean_7",
        "roll_mean_14",
        "roll_std_7",
        "dow",
        "is_weekend",
        "month",
        "patientVolumeAggregate",
        "outbreakIndex",
        "hosp_code",
        "med_code",
    ]

    X_train, y_train = train_df[feature_cols], train_df["quantityConsumed"]
    X_test, y_test = test_df[feature_cols], test_df["quantityConsumed"]

    # 1. Baseline: 7-day Moving Average
    ma_pred = test_df["roll_mean_7"].values
    ma_mae = float(mean_absolute_error(y_test, ma_pred))
    ma_rmse = float(math.sqrt(mean_squared_error(y_test, ma_pred)))
    ma_wape = wape(y_test.values, ma_pred)

    # 2. Random Forest Regressor
    rf = RandomForestRegressor(
        n_estimators=180,
        max_depth=12,
        min_samples_leaf=3,
        random_state=42,
        n_jobs=-1,
    )
    rf.fit(X_train, y_train)
    rf_pred = np.maximum(0.0, rf.predict(X_test))

    rf_mae = float(mean_absolute_error(y_test, rf_pred))
    rf_rmse = float(math.sqrt(mean_squared_error(y_test, rf_pred)))
    rf_wape = wape(y_test.values, rf_pred)

    # Residual std for uncertainty / prediction intervals (statistically grounded!)
    residuals = y_test.values - rf_pred
    residual_std = float(np.std(residuals))

    # Category-level breakdown for transparency
    med_meta = {m["medicineId"]: m for m in seed["medicines"]}
    test_eval = test_df.copy()
    test_eval["rf_pred"] = rf_pred
    test_eval["ma_pred"] = ma_pred
    test_eval["category"] = test_eval["medicineId"].map(lambda mid: med_meta.get(mid, {}).get("category", "General"))

    by_medicine = []
    for mid, grp in test_eval.groupby("medicineId"):
        by_medicine.append({
            "medicineId": mid,
            "medicineName": med_meta.get(mid, {}).get("name", mid),
            "category": med_meta.get(mid, {}).get("category", "General"),
            "samples": int(len(grp)),
            "rfMae": round(float(mean_absolute_error(grp["quantityConsumed"], grp["rf_pred"])), 2),
            "rfWape": round(wape(grp["quantityConsumed"].values, grp["rf_pred"].values), 2),
            "maMae": round(float(mean_absolute_error(grp["quantityConsumed"], grp["ma_pred"])), 2),
            "maWape": round(wape(grp["quantityConsumed"].values, grp["ma_pred"].values), 2),
        })
    by_medicine.sort(key=lambda x: x["rfWape"])

    # Sample actual vs predicted series for DGH Central Paracetamol (holdout window)
    sample_series = (
        test_eval[(test_eval["hospitalId"] == "HOSP-001") & (test_eval["medicineId"] == "MED-001")]
        .sort_values("date")
        .tail(21)
    )
    actual_vs_predicted = [
        {
            "date": row["date"],
            "actual": round(float(row["quantityConsumed"]), 1),
            "rfPredicted": round(float(row["rf_pred"]), 1),
            "maPredicted": round(float(row["ma_pred"]), 1),
        }
        for _, row in sample_series.iterrows()
    ]

    # Feature importances
    importances = [
        {"feature": col, "importance": round(float(imp), 4)}
        for col, imp in zip(feature_cols, rf.feature_importances_)
    ]
    importances.sort(key=lambda x: x["importance"], reverse=True)

    # Mappings for FastAPI inference
    hosp_cats = list(raw_df.sort_values("hospitalId")["hospitalId"].astype("category").cat.categories)
    med_cats = list(raw_df.sort_values("medicineId")["medicineId"].astype("category").cat.categories)

    artifact = {
        "model": rf,
        "featureCols": feature_cols,
        "hospCategories": hosp_cats,
        "medCategories": med_cats,
        "residualStd": residual_std,
        "trainedAt": datetime.now(timezone.utc).isoformat(),
    }
    joblib.dump(artifact, MODEL_PATH)

    metrics = {
        "modelName": "Random Forest Regressor (Scikit-learn)",
        "baselineName": "7-Day Moving Average Baseline",
        "validationMethod": "Chronological Time-Based Split (80% Train / 20% Holdout Test)",
        "splitDate": split_date,
        "trainSamples": int(len(train_df)),
        "testSamples": int(len(test_df)),
        "trainDateRange": [str(train_df["date"].min()), str(train_df["date"].max())],
        "testDateRange": [str(test_df["date"].min()), str(test_df["date"].max())],
        "isSyntheticDemoData": True,
        "disclaimer": "Metrics are evaluated on synthetic demonstration data using a time-aware holdout split. Real hospital performance requires retraining on validated hospital EHR/store records.",
        "trainedAt": datetime.now(timezone.utc).isoformat(),
        "models": {
            "randomForest": {
                "mae": round(rf_mae, 2),
                "rmse": round(rf_rmse, 2),
                "wape": round(rf_wape, 2),
                "residualStd": round(residual_std, 2),
            },
            "movingAverage": {
                "mae": round(ma_mae, 2),
                "rmse": round(ma_rmse, 2),
                "wape": round(ma_wape, 2),
            },
        },
        "improvementOverBaseline": {
            "maeDelta": round(ma_mae - rf_mae, 2),
            "rmseDelta": round(ma_rmse - rf_rmse, 2),
            "wapeDeltaPctPoints": round(ma_wape - rf_wape, 2),
        },
        "featureImportances": importances,
        "medicineAccuracy": by_medicine,
        "sampleHoldoutSeries": actual_vs_predicted,
    }

    with open(METRICS_PATH, "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)

    print("=== MediForecast AI Model Training Complete ===")
    print(f"Split Date: {split_date} | Train: {len(train_df)} | Test: {len(test_df)}")
    print(f"7-Day Moving Avg -> MAE: {ma_mae:.2f} | RMSE: {ma_rmse:.2f} | WAPE: {ma_wape:.2f}%")
    print(f"Random Forest    -> MAE: {rf_mae:.2f} | RMSE: {rf_rmse:.2f} | WAPE: {rf_wape:.2f}%")
    print(f"Saved metrics to {METRICS_PATH} and model to {MODEL_PATH}")


if __name__ == "__main__":
    main()
