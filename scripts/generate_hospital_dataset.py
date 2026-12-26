"""
Synthetic Multi-Hospital Dataset Generator for MediForecast AI
AI-Based Medicine Stock-Out Prediction System for Government Hospitals

Generates deterministic, internally consistent synthetic data for demonstration:
- 1 District, 4 Government Hospitals
- 16 Essential Medicines (Critical / Essential / Routine)
- 120 days of daily consumption history (with weekly pattern, trend, seasonal/outbreak surges, aggregate patient volume)
- Multiple batches per hospital-medicine (including near-expiry and soon-to-expire batches for expiry-aware prediction)
- Suppliers with realistic lead times and reliability scores
- Purchase Requests & Deliveries (Pending, Approved, Dispatched, Delayed, Delivered)
- Inter-Hospital Stock Transfers
- RBAC Users (District Admin, Hospital Admin, Pharmacist, Procurement Officer)
- Stock Movements & Audit Logs

NOTE: All records are synthetic demonstration data.
"""

import csv
import json
import math
import os
import random
from datetime import datetime, timedelta, timezone

SEED = 20261226
random.seed(SEED)

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DATA_DIR = os.path.join(ROOT, "data")
CSV_DIR = os.path.join(ROOT, "csv")

os.makedirs(DATA_DIR, exist_ok=True)
os.makedirs(CSV_DIR, exist_ok=True)

TODAY = datetime.now(timezone.utc).date()
REF_DATE_STR = TODAY.isoformat()

DISTRICT = {
    "districtId": "DIST-01",
    "name": "Metro Central Health District",
    "state": "State Health Department",
    "code": "MCHD-01",
}

HOSPITALS = [
    {
        "hospitalId": "HOSP-001",
        "districtId": "DIST-01",
        "name": "District General Hospital Central",
        "shortName": "DGH Central",
        "type": "Tertiary Referral Hospital",
        "beds": 450,
        "dailyOpdAvg": 920,
        "location": "Central Zone",
        "contactPhone": "080-2201-4100",
        "status": "Active",
    },
    {
        "hospitalId": "HOSP-002",
        "districtId": "DIST-01",
        "name": "City Civil Hospital North",
        "shortName": "CCH North",
        "type": "Secondary District Hospital",
        "beds": 280,
        "dailyOpdAvg": 610,
        "location": "North Zone",
        "contactPhone": "080-2304-5200",
        "status": "Active",
    },
    {
        "hospitalId": "HOSP-003",
        "districtId": "DIST-01",
        "name": "Taluk Government Hospital East",
        "shortName": "TGH East",
        "type": "Taluk Referral Hospital",
        "beds": 120,
        "dailyOpdAvg": 310,
        "location": "East Zone",
        "contactPhone": "080-2512-6300",
        "status": "Active",
    },
    {
        "hospitalId": "HOSP-004",
        "districtId": "DIST-01",
        "name": "Community Health Centre South",
        "shortName": "CHC South",
        "type": "Community Health Centre",
        "beds": 60,
        "dailyOpdAvg": 180,
        "location": "South Zone",
        "contactPhone": "080-2645-7400",
        "status": "Active",
    },
]

# Simple deterministic salted SHA-256 compatible demo password hashes will be computed in Node or here
import hashlib


def hash_password(pw: str) -> str:
    salt = "mediforecast-gov-salt-2026"
    return hashlib.sha256(f"{salt}:{pw}".encode("utf-8")).hexdigest()


USERS = [
    {
        "userId": "USR-001",
        "fullName": "Dr. Kavitha Nair",
        "email": "district.admin@mediforecast.gov.in",
        "passwordHash": hash_password("gov123"),
        "role": "district_admin",
        "roleLabel": "District Administrator",
        "districtId": "DIST-01",
        "hospitalId": "ALL",
        "hospitalName": "Metro Central Health District (All Hospitals)",
        "department": "District Health Directorate",
    },
    {
        "userId": "USR-002",
        "fullName": "Dr. Rajesh Menon",
        "email": "hospital.admin@mediforecast.gov.in",
        "passwordHash": hash_password("gov123"),
        "role": "hospital_admin",
        "roleLabel": "Hospital Administrator",
        "districtId": "DIST-01",
        "hospitalId": "HOSP-001",
        "hospitalName": "District General Hospital Central",
        "department": "Hospital Administration",
    },
    {
        "userId": "USR-003",
        "fullName": "Suresh Kumar R",
        "email": "pharmacist@mediforecast.gov.in",
        "passwordHash": hash_password("gov123"),
        "role": "pharmacist",
        "roleLabel": "Hospital Pharmacist",
        "districtId": "DIST-01",
        "hospitalId": "HOSP-001",
        "hospitalName": "District General Hospital Central",
        "department": "Central Medical Store",
    },
    {
        "userId": "USR-004",
        "fullName": "Anitha Sharma",
        "email": "procurement@mediforecast.gov.in",
        "passwordHash": hash_password("gov123"),
        "role": "procurement_officer",
        "roleLabel": "Procurement Officer",
        "districtId": "DIST-01",
        "hospitalId": "ALL",
        "hospitalName": "District Medical Supplies Depot",
        "department": "Procurement & Logistics Cell",
    },
    {
        "userId": "USR-005",
        "fullName": "Dr. Meenakshi Iyer",
        "email": "city.admin@mediforecast.gov.in",
        "passwordHash": hash_password("gov123"),
        "role": "hospital_admin",
        "roleLabel": "Hospital Administrator",
        "districtId": "DIST-01",
        "hospitalId": "HOSP-002",
        "hospitalName": "City Civil Hospital North",
        "department": "Hospital Administration",
    },
]

SUPPLIERS = [
    {
        "supplierId": "SUP-001",
        "name": "State Medical Supplies Corporation",
        "code": "SMSC",
        "contactPerson": "V. Natarajan",
        "email": "supply@smsc.gov.example",
        "phone": "080-2222-1010",
        "avgLeadTimeDays": 8,
        "reliabilityScore": 88,
        "category": "Essential & Generics",
        "status": "Active",
    },
    {
        "supplierId": "SUP-002",
        "name": "National Essential Generics Depot",
        "code": "NEGD",
        "contactPerson": "P. Deshmukh",
        "email": "orders@negd.gov.example",
        "phone": "080-2222-2020",
        "avgLeadTimeDays": 12,
        "reliabilityScore": 74,
        "category": "Antibiotics & Analgesics",
        "status": "Active",
    },
    {
        "supplierId": "SUP-003",
        "name": "Public Health Biologicals Ltd",
        "code": "PHBL",
        "contactPerson": "Dr. S. Kulkarni",
        "email": "dispatch@phbl.gov.example",
        "phone": "080-2222-3030",
        "avgLeadTimeDays": 10,
        "reliabilityScore": 81,
        "category": "Emergency, Insulin & IV Fluids",
        "status": "Active",
    },
    {
        "supplierId": "SUP-004",
        "name": "Central Emergency Pharma Corp",
        "code": "CEPC",
        "contactPerson": "R. Venkatesh",
        "email": "emergency@cepc.gov.example",
        "phone": "080-2222-4040",
        "avgLeadTimeDays": 5,
        "reliabilityScore": 92,
        "category": "Critical Care & Maternal",
        "status": "Active",
    },
    {
        "supplierId": "SUP-005",
        "name": "Regional Vector & Chronic Supplies",
        "code": "RVCS",
        "contactPerson": "L. Subramanian",
        "email": "logistics@rvcs.gov.example",
        "phone": "080-2222-5050",
        "avgLeadTimeDays": 14,
        "reliabilityScore": 69,
        "category": "Chronic & Outbreak Response",
        "status": "Active",
    },
]

# 16 Essential Medicines with realistic hospital consumption baselines
# (base_daily_dgh for HOSP-001; scaled by hospital beds/OPD ratio)
MEDICINES = [
    {"medicineId": "MED-001", "name": "Paracetamol 500mg Tablet", "genericName": "Acetaminophen", "category": "Analgesics & Antipyretics", "unit": "Tablets", "priority": "Critical", "supplierId": "SUP-002", "leadTimeDays": 12, "unitCost": 1.2, "baseDailyDGH": 100, "seasonProfile": "monsoon_surge", "storage": "Ambient"},
    {"medicineId": "MED-002", "name": "Amoxicillin 500mg Capsule", "genericName": "Amoxicillin", "category": "Antibiotics", "unit": "Capsules", "priority": "Critical", "supplierId": "SUP-002", "leadTimeDays": 12, "unitCost": 4.5, "baseDailyDGH": 65, "seasonProfile": "respiratory_surge", "storage": "Ambient"},
    {"medicineId": "MED-003", "name": "Normal Saline 0.9% 500mL", "genericName": "Sodium Chloride IV", "category": "IV Fluids & Emergency", "unit": "Bottles", "priority": "Critical", "supplierId": "SUP-003", "leadTimeDays": 10, "unitCost": 28.0, "baseDailyDGH": 48, "seasonProfile": "monsoon_surge", "storage": "Ambient"},
    {"medicineId": "MED-004", "name": "Insulin Regular 40IU/mL Vial", "genericName": "Human Insulin", "category": "Antidiabetics", "unit": "Vials", "priority": "Critical", "supplierId": "SUP-003", "leadTimeDays": 10, "unitCost": 145.0, "baseDailyDGH": 16, "seasonProfile": "steady", "storage": "Cold Chain (2-8°C)"},
    {"medicineId": "MED-005", "name": "ORS Packets 20.5g", "genericName": "Oral Rehydration Salts", "category": "Rehydration & GI", "unit": "Packets", "priority": "Essential", "supplierId": "SUP-001", "leadTimeDays": 8, "unitCost": 4.0, "baseDailyDGH": 80, "seasonProfile": "monsoon_surge", "storage": "Ambient"},
    {"medicineId": "MED-006", "name": "Azithromycin 500mg Tablet", "genericName": "Azithromycin", "category": "Antibiotics", "unit": "Tablets", "priority": "Essential", "supplierId": "SUP-002", "leadTimeDays": 11, "unitCost": 12.0, "baseDailyDGH": 36, "seasonProfile": "respiratory_surge", "storage": "Ambient"},
    {"medicineId": "MED-007", "name": "Metformin 500mg Tablet", "genericName": "Metformin HCl", "category": "Antidiabetics", "unit": "Tablets", "priority": "Essential", "supplierId": "SUP-001", "leadTimeDays": 8, "unitCost": 1.8, "baseDailyDGH": 95, "seasonProfile": "steady", "storage": "Ambient"},
    {"medicineId": "MED-008", "name": "Amlodipine 5mg Tablet", "genericName": "Amlodipine Besylate", "category": "Cardiovascular", "unit": "Tablets", "priority": "Essential", "supplierId": "SUP-001", "leadTimeDays": 8, "unitCost": 1.5, "baseDailyDGH": 72, "seasonProfile": "steady", "storage": "Ambient"},
    {"medicineId": "MED-009", "name": "Salbutamol Inhaler 100mcg", "genericName": "Salbutamol", "category": "Respiratory", "unit": "Inhalers", "priority": "Critical", "supplierId": "SUP-004", "leadTimeDays": 6, "unitCost": 95.0, "baseDailyDGH": 14, "seasonProfile": "respiratory_surge", "storage": "Ambient"},
    {"medicineId": "MED-010", "name": "Oxytocin 10IU Injection", "genericName": "Oxytocin", "category": "Maternal & Pediatric", "unit": "Ampoules", "priority": "Critical", "supplierId": "SUP-004", "leadTimeDays": 5, "unitCost": 32.0, "baseDailyDGH": 18, "seasonProfile": "steady", "storage": "Cold Chain (2-8°C)"},
    {"medicineId": "MED-011", "name": "Artemether-Lumefantrine 20/120mg", "genericName": "ACT Antimalarial", "category": "Outbreak & Vector-Borne", "unit": "Strips", "priority": "Critical", "supplierId": "SUP-005", "leadTimeDays": 14, "unitCost": 42.0, "baseDailyDGH": 22, "seasonProfile": "monsoon_surge", "storage": "Ambient"},
    {"medicineId": "MED-012", "name": "Ceftriaxone 1g Injection", "genericName": "Ceftriaxone Sodium", "category": "Antibiotics", "unit": "Vials", "priority": "Critical", "supplierId": "SUP-004", "leadTimeDays": 7, "unitCost": 38.0, "baseDailyDGH": 28, "seasonProfile": "steady", "storage": "Ambient"},
    {"medicineId": "MED-013", "name": "Omeprazole 20mg Capsule", "genericName": "Omeprazole", "category": "Rehydration & GI", "unit": "Capsules", "priority": "Routine", "supplierId": "SUP-001", "leadTimeDays": 8, "unitCost": 2.2, "baseDailyDGH": 58, "seasonProfile": "steady", "storage": "Ambient"},
    {"medicineId": "MED-014", "name": "Cetirizine 10mg Tablet", "genericName": "Cetirizine HCl", "category": "Respiratory", "unit": "Tablets", "priority": "Routine", "supplierId": "SUP-001", "leadTimeDays": 7, "unitCost": 1.1, "baseDailyDGH": 64, "seasonProfile": "respiratory_surge", "storage": "Ambient"},
    {"medicineId": "MED-015", "name": "Iron & Folic Acid Tablet", "genericName": "Ferrous Sulphate + FA", "category": "Maternal & Pediatric", "unit": "Tablets", "priority": "Essential", "supplierId": "SUP-001", "leadTimeDays": 9, "unitCost": 0.9, "baseDailyDGH": 85, "seasonProfile": "steady", "storage": "Ambient"},
    {"medicineId": "MED-016", "name": "Ringer Lactate 500mL", "genericName": "Compound Sodium Lactate", "category": "IV Fluids & Emergency", "unit": "Bottles", "priority": "Critical", "supplierId": "SUP-003", "leadTimeDays": 10, "unitCost": 31.0, "baseDailyDGH": 34, "seasonProfile": "monsoon_surge", "storage": "Ambient"},
]

HOSP_SCALE = {
    "HOSP-001": 1.00,
    "HOSP-002": 0.65,
    "HOSP-003": 0.35,
    "HOSP-004": 0.20,
}

# Desired days-of-stock profiles so the demo showcases Critical / High / Medium / Low + Excess redistribution
# Keyed by (hospitalId, medicineId) -> target usable days of stock
DAYS_OF_STOCK_OVERRIDES = {
    # Flagship prompt scenario: Paracetamol at HOSP-001 -> 500 units, ~100/day -> 5 days, delivery in 12 days (CRITICAL!)
    ("HOSP-001", "MED-001"): 5.0,
    ("HOSP-002", "MED-001"): 48.0,  # Excess at CCH North -> transfer candidate!
    ("HOSP-003", "MED-001"): 28.0,
    ("HOSP-004", "MED-001"): 9.0,   # High risk at CHC South

    ("HOSP-001", "MED-002"): 8.5,   # High
    ("HOSP-002", "MED-002"): 38.0,  # Excess
    ("HOSP-003", "MED-002"): 6.0,   # Critical
    ("HOSP-004", "MED-002"): 22.0,

    ("HOSP-001", "MED-003"): 4.5,   # Critical
    ("HOSP-002", "MED-003"): 42.0,  # Excess
    ("HOSP-003", "MED-003"): 16.0,  # Medium
    ("HOSP-004", "MED-003"): 11.0,  # High

    ("HOSP-001", "MED-004"): 6.0,   # Critical cold-chain
    ("HOSP-002", "MED-004"): 15.0,
    ("HOSP-003", "MED-004"): 32.0,
    ("HOSP-004", "MED-004"): 4.0,   # Critical

    ("HOSP-001", "MED-005"): 13.0,  # Medium
    ("HOSP-002", "MED-005"): 44.0,  # Excess
    ("HOSP-003", "MED-005"): 5.5,   # Critical
    ("HOSP-004", "MED-005"): 26.0,

    ("HOSP-001", "MED-006"): 10.0,  # High
    ("HOSP-002", "MED-006"): 26.0,
    ("HOSP-003", "MED-006"): 40.0,  # Excess
    ("HOSP-004", "MED-006"): 7.0,   # Critical

    ("HOSP-001", "MED-009"): 5.0,   # Critical
    ("HOSP-002", "MED-009"): 34.0,  # Excess
    ("HOSP-003", "MED-009"): 19.0,
    ("HOSP-004", "MED-009"): 12.0,

    ("HOSP-001", "MED-011"): 6.5,   # Critical (14d lead time!)
    ("HOSP-002", "MED-011"): 12.0,  # High
    ("HOSP-003", "MED-011"): 45.0,  # Excess
    ("HOSP-004", "MED-011"): 8.0,   # Critical

    ("HOSP-001", "MED-012"): 14.0,  # Medium
    ("HOSP-002", "MED-012"): 5.0,   # Critical
    ("HOSP-003", "MED-012"): 25.0,
    ("HOSP-004", "MED-012"): 38.0,

    ("HOSP-001", "MED-016"): 9.0,   # High
    ("HOSP-002", "MED-016"): 36.0,  # Excess
    ("HOSP-003", "MED-016"): 11.0,  # High
    ("HOSP-004", "MED-016"): 6.0,   # Critical
}

# Generate 120 days of daily consumption
DAYS_HISTORY = 120
daily_consumption = []
hospital_daily_demand = {}  # (hosp, med) -> avg of last 14 days

for hosp in HOSPITALS:
    h_id = hosp["hospitalId"]
    scale = HOSP_SCALE[h_id]
    for med in MEDICINES:
        m_id = med["medicineId"]
        base_daily = med["baseDailyDGH"] * scale

        recent_vals = []
        for day_offset in range(DAYS_HISTORY, 0, -1):
            dt = TODAY - timedelta(days=day_offset)
            dow = dt.weekday()  # 0=Mon .. 6=Sun
            # Weekend dip (OPD lower on Sunday)
            dow_factor = 0.72 if dow == 6 else (0.90 if dow == 5 else (1.10 if dow == 0 else 1.0))

            # Slight upward demand drift across 120 days
            progress = (DAYS_HISTORY - day_offset) / DAYS_HISTORY
            trend_factor = 0.90 + 0.14 * progress

            # Seasonal / outbreak curve
            season_factor = 1.0
            if med["seasonProfile"] == "monsoon_surge":
                season_factor = 1.0 + 0.22 * math.sin(progress * math.pi * 1.4 - 0.3)
                # Recent uptick in last 15 days
                if day_offset <= 15:
                    season_factor += 0.08
            elif med["seasonProfile"] == "respiratory_surge":
                season_factor = 1.0 + 0.18 * math.cos(progress * math.pi * 1.2)
                if day_offset <= 12:
                    season_factor += 0.10

            # Keep flagship Paracetamol at HOSP-001 tightly calibrated near 100/day recently
            if h_id == "HOSP-001" and m_id == "MED-001":
                val = max(1, round(100 * dow_factor * (0.95 + 0.05 * progress) + random.uniform(-6, 6)))
            else:
                noise = random.uniform(0.88, 1.12)
                val = max(1, round(base_daily * dow_factor * trend_factor * season_factor * noise))

            # Aggregate hospital patient volume for that day
            opd_vol = max(40, round(hosp["dailyOpdAvg"] * dow_factor * trend_factor * random.uniform(0.93, 1.07)))
            outbreak_idx = round(max(0.0, min(1.0, (season_factor - 0.95) * 2.2)), 2)

            if day_offset <= 14:
                recent_vals.append(val)

            daily_consumption.append({
                "recordId": f"CON-{h_id[-3:]}-{m_id[-3:]}-{dt.strftime('%Y%m%d')}",
                "hospitalId": h_id,
                "medicineId": m_id,
                "medicineName": med["name"],
                "date": dt.isoformat(),
                "quantityConsumed": val,
                "patientVolumeAggregate": opd_vol,
                "outbreakIndex": outbreak_idx,
                "dayOfWeek": dow,
                "source": "SYNTHETIC_DEMO",
            })

        hospital_daily_demand[(h_id, m_id)] = round(sum(recent_vals) / len(recent_vals), 1)

# Generate batches (including near-expiry / short-shelf-life batches to prove expiry-aware calculation)
batches = []
inventory = []
stock_movements = []
batch_counter = 1
mov_counter = 1

for hosp in HOSPITALS:
    h_id = hosp["hospitalId"]
    for med in MEDICINES:
        m_id = med["medicineId"]
        avg_d = hospital_daily_demand[(h_id, m_id)]
        target_days = DAYS_OF_STOCK_OVERRIDES.get((h_id, m_id), random.choice([22.0, 28.0, 35.0, 42.0, 18.0]))

        # Exact flagship scenario: HOSP-001 Paracetamol usable stock = 500 units
        if h_id == "HOSP-001" and m_id == "MED-001":
            usable_qty = 500
            expiring_qty = 120  # Expires in 14 days (still usable over 5 days, flagged as near-expiry!)
            main_qty = 380
            b_list = [
                (expiring_qty, 14, "Near Expiry"),
                (main_qty, 210, "Active"),
            ]
        else:
            usable_qty = max(15, round(avg_d * target_days))
            # Split into 2 batches for variety, sometimes add a tiny expired/quarantined or very-soon-expiring lot
            b1 = round(usable_qty * 0.35)
            b2 = usable_qty - b1
            exp1 = random.choice([12, 24, 48, 95, 130])
            exp2 = random.choice([180, 240, 320, 410])
            b_list = [
                (b1, exp1, "Near Expiry" if exp1 <= 30 else "Active"),
                (b2, exp2, "Active"),
            ]
            # Add an expiring/expired batch on select medicines so expiry-aware deduction is clearly demonstrated
            if (h_id == "HOSP-001" and m_id in ["MED-002", "MED-004", "MED-011"]) or (h_id == "HOSP-002" and m_id in ["MED-003", "MED-005"]):
                b_exp_soon = max(20, round(avg_d * 4))
                b_list.insert(0, (b_exp_soon, 6, "Near Expiry"))  # Will partially expire before 30-day horizon!
            if (h_id == "HOSP-001" and m_id == "MED-006") or (h_id == "HOSP-003" and m_id == "MED-002"):
                b_expired = max(15, round(avg_d * 3))
                b_list.insert(0, (b_expired, -4, "Expired"))  # Excluded from usable stock!

        total_physical = 0
        total_usable = 0
        for qty, days_to_exp, b_status in b_list:
            exp_date = (TODAY + timedelta(days=days_to_exp)).isoformat()
            mfg_date = (TODAY - timedelta(days=max(60, 365 - max(days_to_exp, 0)))).isoformat()
            b_id = f"BAT-{batch_counter:04d}"
            batch_counter += 1
            batches.append({
                "batchId": b_id,
                "batchNumber": f"{med['medicineId'][-3:]}-{h_id[-2:]}-{batch_counter:03d}",
                "hospitalId": h_id,
                "medicineId": m_id,
                "medicineName": med["name"],
                "supplierId": med["supplierId"],
                "quantity": qty,
                "initialQuantity": round(qty * 1.35),
                "manufacturingDate": mfg_date,
                "expiryDate": exp_date,
                "receivedDate": (TODAY - timedelta(days=random.randint(18, 90))).isoformat(),
                "status": b_status,
            })
            total_physical += qty
            if days_to_exp > 0:
                total_usable += qty

        inv_id = f"INV-{h_id[-3:]}-{m_id[-3:]}"
        inventory.append({
            "inventoryId": inv_id,
            "hospitalId": h_id,
            "medicineId": m_id,
            "medicineName": med["name"],
            "category": med["category"],
            "priority": med["priority"],
            "unit": med["unit"],
            "physicalStock": total_physical,
            "usableStock": total_usable,
            "avgDailyDemand": avg_d,
            "reorderPoint": round(avg_d * (med["leadTimeDays"] + 5)),
            "safetyStock": round(avg_d * 5),
            "lastUpdated": TODAY.isoformat(),
        })

        # Add recent stock movement records
        stock_movements.append({
            "movementId": f"MOV-{mov_counter:05d}",
            "hospitalId": h_id,
            "medicineId": m_id,
            "medicineName": med["name"],
            "type": "CONSUMPTION",
            "quantity": -round(avg_d),
            "date": (TODAY - timedelta(days=1)).isoformat(),
            "reference": f"DAILY-{h_id[-3:]}-{(TODAY - timedelta(days=1)).isoformat()}",
            "recordedBy": "Suresh Kumar R" if h_id == "HOSP-001" else "Store Pharmacist",
            "notes": "Daily aggregate ward & OPD consumption",
        })
        mov_counter += 1

# Purchase Requests & Deliveries
def sup_name(sid):
    return next((s["name"] for s in SUPPLIERS if s["supplierId"] == sid), sid)

def med_name(mid):
    return next((m["name"] for m in MEDICINES if m["medicineId"] == mid), mid)

def hosp_name(hid):
    return next((h["name"] for h in HOSPITALS if h["hospitalId"] == hid), hid)

purchase_requests = [
    {
        "requestId": "PR-2026-001",
        "hospitalId": "HOSP-001",
        "hospitalName": hosp_name("HOSP-001"),
        "medicineId": "MED-001",
        "medicineName": med_name("MED-001"),
        "supplierId": "SUP-002",
        "supplierName": sup_name("SUP-002"),
        "quantityOrdered": 3000,
        "unitCost": 1.2,
        "estimatedCost": 3600,
        "priority": "Critical",
        "status": "Dispatched",
        "requestedBy": "Suresh Kumar R",
        "requestedDate": (TODAY - timedelta(days=5)).isoformat(),
        "approvedDate": (TODAY - timedelta(days=4)).isoformat(),
        "expectedDeliveryDate": (TODAY + timedelta(days=12)).isoformat(),  # Arrives 7 days AFTER ~5d stockout!
        "actualDeliveryDate": None,
        "delayDays": 4,
        "notes": "Transit delayed at regional depot; expected arrival in 12 days.",
    },
    {
        "requestId": "PR-2026-002",
        "hospitalId": "HOSP-001",
        "hospitalName": hosp_name("HOSP-001"),
        "medicineId": "MED-003",
        "medicineName": med_name("MED-003"),
        "supplierId": "SUP-003",
        "supplierName": sup_name("SUP-003"),
        "quantityOrdered": 1200,
        "unitCost": 28.0,
        "estimatedCost": 33600,
        "priority": "Critical",
        "status": "Delayed",
        "requestedBy": "Dr. Rajesh Menon",
        "requestedDate": (TODAY - timedelta(days=9)).isoformat(),
        "approvedDate": (TODAY - timedelta(days=8)).isoformat(),
        "expectedDeliveryDate": (TODAY + timedelta(days=11)).isoformat(),
        "actualDeliveryDate": None,
        "delayDays": 6,
        "notes": "Manufacturer cold-dock congestion delaying dispatch.",
    },
    {
        "requestId": "PR-2026-003",
        "hospitalId": "HOSP-001",
        "hospitalName": hosp_name("HOSP-001"),
        "medicineId": "MED-004",
        "medicineName": med_name("MED-004"),
        "supplierId": "SUP-003",
        "supplierName": sup_name("SUP-003"),
        "quantityOrdered": 450,
        "unitCost": 145.0,
        "estimatedCost": 65250,
        "priority": "Critical",
        "status": "Approved",
        "requestedBy": "Suresh Kumar R",
        "requestedDate": (TODAY - timedelta(days=3)).isoformat(),
        "approvedDate": (TODAY - timedelta(days=1)).isoformat(),
        "expectedDeliveryDate": (TODAY + timedelta(days=10)).isoformat(),
        "actualDeliveryDate": None,
        "delayDays": 0,
        "notes": "Cold-chain vehicle scheduled for dispatch.",
    },
    {
        "requestId": "PR-2026-004",
        "hospitalId": "HOSP-003",
        "hospitalName": hosp_name("HOSP-003"),
        "medicineId": "MED-002",
        "medicineName": med_name("MED-002"),
        "supplierId": "SUP-002",
        "supplierName": sup_name("SUP-002"),
        "quantityOrdered": 800,
        "unitCost": 4.5,
        "estimatedCost": 3600,
        "priority": "Critical",
        "status": "Pending Approval",
        "requestedBy": "Taluk Pharmacist",
        "requestedDate": (TODAY - timedelta(days=1)).isoformat(),
        "approvedDate": None,
        "expectedDeliveryDate": (TODAY + timedelta(days=13)).isoformat(),
        "actualDeliveryDate": None,
        "delayDays": 0,
        "notes": "Awaiting District Procurement Officer approval.",
    },
    {
        "requestId": "PR-2026-005",
        "hospitalId": "HOSP-002",
        "hospitalName": hosp_name("HOSP-002"),
        "medicineId": "MED-012",
        "medicineName": med_name("MED-012"),
        "supplierId": "SUP-004",
        "supplierName": sup_name("SUP-004"),
        "quantityOrdered": 600,
        "unitCost": 38.0,
        "estimatedCost": 22800,
        "priority": "Critical",
        "status": "Approved",
        "requestedBy": "Dr. Meenakshi Iyer",
        "requestedDate": (TODAY - timedelta(days=2)).isoformat(),
        "approvedDate": (TODAY - timedelta(days=1)).isoformat(),
        "expectedDeliveryDate": (TODAY + timedelta(days=9)).isoformat(),
        "actualDeliveryDate": None,
        "delayDays": 2,
        "notes": "Urgent antibiotic replenishment for surgical ward.",
    },
    {
        "requestId": "PR-2026-006",
        "hospitalId": "HOSP-004",
        "hospitalName": hosp_name("HOSP-004"),
        "medicineId": "MED-011",
        "medicineName": med_name("MED-011"),
        "supplierId": "SUP-005",
        "supplierName": sup_name("SUP-005"),
        "quantityOrdered": 250,
        "unitCost": 42.0,
        "estimatedCost": 10500,
        "priority": "Critical",
        "status": "Pending Approval",
        "requestedBy": "CHC Store Officer",
        "requestedDate": TODAY.isoformat(),
        "approvedDate": None,
        "expectedDeliveryDate": (TODAY + timedelta(days=14)).isoformat(),
        "actualDeliveryDate": None,
        "delayDays": 0,
        "notes": "Seasonal vector-borne buffer order.",
    },
    {
        "requestId": "PR-2026-007",
        "hospitalId": "HOSP-001",
        "hospitalName": hosp_name("HOSP-001"),
        "medicineId": "MED-007",
        "medicineName": med_name("MED-007"),
        "supplierId": "SUP-001",
        "supplierName": sup_name("SUP-001"),
        "quantityOrdered": 2400,
        "unitCost": 1.8,
        "estimatedCost": 4320,
        "priority": "Essential",
        "status": "Delivered",
        "requestedBy": "Suresh Kumar R",
        "requestedDate": (TODAY - timedelta(days=15)).isoformat(),
        "approvedDate": (TODAY - timedelta(days=14)).isoformat(),
        "expectedDeliveryDate": (TODAY - timedelta(days=6)).isoformat(),
        "actualDeliveryDate": (TODAY - timedelta(days=5)).isoformat(),
        "delayDays": 1,
        "notes": "Received and stocked in Ambient Rack A2.",
    },
]

# Inter-Hospital Stock Transfers
transfers = [
    {
        "transferId": "TRF-2026-001",
        "medicineId": "MED-001",
        "medicineName": med_name("MED-001"),
        "sourceHospitalId": "HOSP-002",
        "sourceHospitalName": hosp_name("HOSP-002"),
        "targetHospitalId": "HOSP-001",
        "targetHospitalName": hosp_name("HOSP-001"),
        "quantity": 900,
        "status": "Pending Approval",
        "reason": "Predicted stock-out in ~5 days at DGH Central while delivery PR-2026-001 is 12 days away; CCH North holds surplus.",
        "requestedBy": "MediForecast AI Recommendation",
        "requestedDate": TODAY.isoformat(),
        "approvedBy": None,
        "approvedDate": None,
        "completedDate": None,
    },
    {
        "transferId": "TRF-2026-002",
        "medicineId": "MED-005",
        "medicineName": med_name("MED-005"),
        "sourceHospitalId": "HOSP-002",
        "sourceHospitalName": hosp_name("HOSP-002"),
        "targetHospitalId": "HOSP-003",
        "targetHospitalName": hosp_name("HOSP-003"),
        "quantity": 400,
        "status": "Approved",
        "reason": "Seasonal ORS shortfall at Taluk Hospital East.",
        "requestedBy": "Dr. Kavitha Nair",
        "requestedDate": (TODAY - timedelta(days=2)).isoformat(),
        "approvedBy": "Dr. Kavitha Nair",
        "approvedDate": (TODAY - timedelta(days=1)).isoformat(),
        "completedDate": None,
    },
]

# Audit logs
audit_logs = [
    {
        "logId": "AUD-001",
        "timestamp": (datetime.now(timezone.utc) - timedelta(hours=3)).isoformat(),
        "userId": "USR-001",
        "userName": "Dr. Kavitha Nair",
        "role": "district_admin",
        "hospitalId": "ALL",
        "action": "TRANSFER_APPROVED",
        "entity": "TRF-2026-002",
        "details": "Approved transfer of 400 ORS Packets from City Civil Hospital North to Taluk Government Hospital East.",
    },
    {
        "logId": "AUD-002",
        "timestamp": (datetime.now(timezone.utc) - timedelta(hours=6)).isoformat(),
        "userId": "USR-004",
        "userName": "Anitha Sharma",
        "role": "procurement_officer",
        "hospitalId": "HOSP-001",
        "action": "DELIVERY_DELAY_FLAGGED",
        "entity": "PR-2026-002",
        "details": "Flagged 6-day transit delay for 1,200 bottles of Normal Saline 0.9% (PR-2026-002).",
    },
    {
        "logId": "AUD-003",
        "timestamp": (datetime.now(timezone.utc) - timedelta(hours=12)).isoformat(),
        "userId": "USR-003",
        "userName": "Suresh Kumar R",
        "role": "pharmacist",
        "hospitalId": "HOSP-001",
        "action": "CONSUMPTION_LOGGED",
        "entity": "MED-001",
        "details": "Recorded daily Paracetamol 500mg consumption at District General Hospital Central.",
    },
]

SCENARIO_PRESETS = [
    {
        "id": "normal",
        "name": "Baseline Operations",
        "demandMultiplier": 1.0,
        "extraDelayDays": 0,
        "description": "Current consumption trend and active supplier schedules.",
    },
    {
        "id": "monsoon_dengue",
        "name": "Monsoon / Dengue Surge (+35%)",
        "demandMultiplier": 1.35,
        "extraDelayDays": 3,
        "affectedCategories": ["Analgesics & Antipyretics", "IV Fluids & Emergency", "Rehydration & GI", "Outbreak & Vector-Borne"],
        "description": "Illustrative manual assumption for seasonal vector-borne and fever outbreak demand spike.",
    },
    {
        "id": "respiratory_wave",
        "name": "Respiratory / Winter Wave (+30%)",
        "demandMultiplier": 1.30,
        "extraDelayDays": 2,
        "affectedCategories": ["Antibiotics", "Respiratory"],
        "description": "Illustrative manual assumption for elevated respiratory OPD/IPD volume.",
    },
    {
        "id": "supply_disruption",
        "name": "Regional Supply Delay (+10 days)",
        "demandMultiplier": 1.10,
        "extraDelayDays": 10,
        "description": "Illustrative disruption scenario adding 10 days to pending supplier lead times.",
    },
]

seed_payload = {
    "metadata": {
        "system": "MediForecast AI",
        "title": "AI-Based Medicine Stock-Out Prediction System for Government Hospitals",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "referenceDate": REF_DATE_STR,
        "historyDays": DAYS_HISTORY,
        "isSyntheticDemoData": True,
        "note": "All hospital, inventory, consumption, and supply records are synthetic demonstration data.",
    },
    "district": DISTRICT,
    "hospitals": HOSPITALS,
    "users": USERS,
    "suppliers": SUPPLIERS,
    "medicines": MEDICINES,
    "inventory": inventory,
    "batches": batches,
    "dailyConsumption": daily_consumption,
    "stockMovements": stock_movements,
    "purchaseRequests": purchase_requests,
    "transfers": transfers,
    "auditLogs": audit_logs,
    "scenarioPresets": SCENARIO_PRESETS,
}

seed_path = os.path.join(DATA_DIR, "mediforecast_seed.json")
with open(seed_path, "w", encoding="utf-8") as f:
    json.dump(seed_payload, f, indent=2)

# Write clean CSV exports for documentation / ML training
def write_csv(filename, rows):
    if not rows:
        return
    keys = list(rows[0].keys())
    with open(os.path.join(CSV_DIR, filename), "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=keys)
        writer.writeheader()
        writer.writerows(rows)

write_csv("hospitals.csv", HOSPITALS)
write_csv("medicines.csv", MEDICINES)
write_csv("inventory.csv", inventory)
write_csv("batches.csv", batches)
write_csv("daily_consumption.csv", daily_consumption)
write_csv("suppliers.csv", SUPPLIERS)
write_csv("purchase_requests.csv", purchase_requests)
write_csv("transfers.csv", transfers)
write_csv("stock_movements.csv", stock_movements)

print(f"Generated synthetic dataset at {seed_path}")
print(f"  Hospitals: {len(HOSPITALS)}")
print(f"  Users: {len(USERS)}")
print(f"  Medicines: {len(MEDICINES)}")
print(f"  Inventory rows: {len(inventory)}")
print(f"  Batches: {len(batches)}")
print(f"  Daily consumption rows: {len(daily_consumption)}")
print(f"  Suppliers: {len(SUPPLIERS)}")
print(f"  Purchase requests: {len(purchase_requests)}")
print(f"  Transfers: {len(transfers)}")
