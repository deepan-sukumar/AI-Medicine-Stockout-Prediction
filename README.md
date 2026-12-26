# MediForecast AI — Medicine Stock-Out Prediction System for Government Hospitals

> **Predict Shortages Before They Happen.**

MediForecast AI transforms hospital medicine inventory and consumption data into **actionable stock-out predictions, supply delay alerts, smart reorder recommendations, and administrator-approved inter-hospital redistribution plans** across government health facilities.

---

## Core Workflow

**Collect Hospital Data → Forecast Medicine Demand → Predict Stock-Outs → Identify Critical Risks → Recommend Replenishment or Transfers → Prevent Potential Shortages**

---

## Four Main Workspaces

1. **Dashboard** — Consolidated KPIs (hospitals monitored, total medicines, critical risks, predicted stock-outs, pending procurement, upcoming deliveries), availability overview donut chart, hospital-wise shortage comparison, interactive district shortage heatmap, and high-risk medicine list.
2. **Medicine Inventory** — Medicine catalog (add/edit with Critical/Essential/Routine priority), FEFO batch & expiry tracking, stock intake, daily consumption logging (with FEFO deduction), and stock movement history.
3. **Supply Management** — Suppliers (lead time & reliability), purchase requests & approval workflow, delivery tracking & delay flagging, smart reorder recommendations, and inter-hospital stock transfers (requiring District Administrator approval).
4. **AI Intelligence** — Stock-out date predictions, 4-tier risk classification (Critical/High/Medium/Low), supply delay analysis, 7/15/30-day demand forecasting with expiry-aware stock trajectories, manual seasonal/outbreak scenarios, read-only Scenario Simulator, time-aware model validation metrics (MAE, RMSE, WAPE), and an Explainable AI Assistant.

---

## Architecture & Tech Stack

- **Frontend (`frontend/`)**: React 18, TypeScript, Vite, Tailwind CSS (light + dark mode, responsive)
- **Backend (`backend/`)**: Node.js, Express, HMAC-SHA256 JWT Auth & strict Role-Based Access Control (`district_admin`, `hospital_admin`, `pharmacist`, `procurement_officer`)
- **AI / ML Service (`ml_service/`)**: Python, Pandas, NumPy, Scikit-learn (`RandomForestRegressor` vs. 7-day Moving Average baseline), FastAPI
- **Explainable AI (`backend/services/aiService.js`)**: Grounded deterministic engine + optional Google Gemini synthesis, guarded by `aiSafetyGuard.js` against clinical/prescribing queries
- **Database Protection**: Contains zero hardcoded legacy PharmaFlow credentials. Defaults to an isolated Local Synthetic Demo Store (`data/mediforecast_store.json`), with hospital-scoped Firestore rules in `firestore/firestore.rules` ready for a separate new Firebase project.

---

## Demo Accounts (Synthetic Data)

Password for all demo accounts: **`gov123`**

| Role | Email | Authorized Scope |
| :--- | :--- | :--- |
| **District Administrator** | `district.admin@mediforecast.gov.in` | All 4 hospitals + transfer & PR approvals |
| **Hospital Administrator** | `hospital.admin@mediforecast.gov.in` | District General Hospital Central (`HOSP-001`) |
| **Hospital Pharmacist** | `pharmacist@mediforecast.gov.in` | District General Hospital Central (`HOSP-001`) |
| **Procurement Officer** | `procurement@mediforecast.gov.in` | District-wide suppliers, PRs & forecasts |
| **Hospital Administrator** | `city.admin@mediforecast.gov.in` | City Civil Hospital North (`HOSP-002`) |

---

## Quick Start

### 1. Generate Synthetic Dataset & Train ML Model
```bash
python scripts/generate_hospital_dataset.py
ml_service/.venv/Scripts/python.exe ml_service/train_and_evaluate.py
```

### 2. Start Backend API (Port 5000)
```bash
npm run dev:backend
```

### 3. Optional: Start Python FastAPI ML Service (Port 8000)
```bash
ml_service/.venv/Scripts/uvicorn.exe ml_service.main:app --port 8000
```
*(If not running, the backend automatically uses its matching seasonal weighted moving average fallback engine.)*

### 4. Start Frontend (Port 5173)
```bash
npm run dev
```

---

## Model Validation (Synthetic Demonstration Data)

Evaluated with a strict **chronological 80% / 20% time-based split** (no random splitting) across 120 days of synthetic multi-hospital consumption history (`data/ml_metrics.json`):

| Model | MAE | RMSE | WAPE |
| :--- | ---: | ---: | ---: |
| **7-Day Moving Average Baseline** | 2.99 | 5.01 | 11.02% |
| **Random Forest Regressor (Scikit-learn)** | 1.99 | 3.08 | 7.33% |

> **Disclaimer:** These metrics reflect performance on **synthetic demonstration data** only. Real-world hospital deployment requires retraining and validating on verified historical hospital consumption records.

---

## Verification & Build Commands

```bash
npm test              # Runs backend API, RBAC, prediction, simulator & transfer suite
npm run typecheck     # TypeScript strict check on frontend
npm run build         # Production Vite bundle build
```

---

## Folder Structure

```text
├── api/                         # Vercel serverless entrypoint
├── backend/
│   ├── middleware/auth.js       # JWT auth & backend RBAC enforcement
│   ├── services/
│   │   ├── forecastingEngine.js # Unified prediction, expiry-aware trajectory & simulator
│   │   ├── aiService.js         # Explainable AI assistant (Gemini + deterministic fallback)
│   │   └── aiSafetyGuard.js     # Blocks clinical diagnosis/dosage queries
│   ├── tests/mediforecastApi.test.js
│   ├── firebase.js              # Safe Firebase init (blocks legacy DB)
│   ├── store.js                 # Local synthetic store + optional Firestore mirror
│   └── index.js                 # Express REST API routes
├── ml_service/
│   ├── train_and_evaluate.py    # Time-aware RF vs Moving Average training & validation
│   ├── main.py                  # FastAPI forecasting service
│   └── requirements.txt
├── scripts/
│   └── generate_hospital_dataset.py
├── data/
│   ├── mediforecast_seed.json   # Deterministic multi-hospital synthetic dataset
│   └── ml_metrics.json          # Holdout MAE, RMSE, WAPE metrics
├── csv/                         # Exported CSV datasets
├── firestore/
│   ├── firestore.rules          # Hospital-scoped RBAC security rules
│   └── firestoreImportGuide.md
└── frontend/
    └── src/
        ├── workspaces/          # Dashboard, Inventory, Supply, AI Intelligence
        ├── components/          # UI primitives, ThemeContext, SVG charts
        ├── services/api.ts      # REST client
        ├── types/mediforecast.ts
        ├── Auth.tsx
        └── App.tsx
```

---

## Security Notes

- Never commit `.env` files, service account JSON keys, or API secrets.
- `backend/firebase.js` explicitly refuses to connect to the legacy `pharm-b519f` project ID.
- All role permissions and hospital data scoping are enforced in backend Express middleware.
