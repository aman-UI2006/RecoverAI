# RecoverAI — Model Card

## 1. Model Overview

RecoverAI packages two offline-trained XGBoost models inside an **advisory-only** decision layer (`backend/app/ml/`):

1. **Action-Conditional Recovery Model** (`backend/app/ml/models/action_conditional_xgb.joblib`) — calibrated `XGBClassifier` (`CalibratedClassifierCV`, isotonic calibration) estimating $P(\text{recovery} \mid X, a_i)$ across 6 candidate actions (`PAYMENT_LINK`, `RECOVERY_MESSAGE`, `WHATSAPP_REMINDER`, `RETRY`, `MANUAL_OUTREACH`, `NO_ACTION`) using 15 decision-time features (9 base + 6 one-hot action indicators).
2. **Multi-Class Failure Diagnosis Classifier** (`backend/app/ml/models/diagnosis_xgb.joblib`) — `XGBClassifier` (`multi:softprob`, 6 failure categories) serving as Level 2 fallback behind deterministic Razorpay error-code rules (`STATIC_DIAGNOSIS_LOOKUP`) and ahead of optional Groq LLM and Human Review fallbacks.

---

## 2. Intended Scope & Operational Boundary (`SIMULATION`-Only)

> [!WARNING]
> **SIMULATION-ONLY SCOPE:** Both models were trained and evaluated exclusively on **50,000 synthetic transactions** (`data/synthetic_50k.parquet`). They do **not** represent calibrated probabilities on live merchant traffic and must **never** bypass `CapabilityResolver`, `PolicyEngine`, or `ActionExecutor`.

- **Advisory boundary:** Model scores rank candidates by Expected Net Recovery Value (`ENRVCalculator`), while `CapabilityResolver` enforces `REAL_TEST` (`PAYMENT_LINK` and internal actions only) vs. `SIMULATION` eligibility, and `PolicyEngine` enforces hard caps (`max_recovery_attempts`, `max_auto_action_amount`, `min_recovery_probability`, `cooldown_hours`).
- **Level 2 diagnosis threshold (`DX-01`):** `DiagnosisEngine` (`backend/app/services/diagnosis_engine.py`) accepts Level 2 ML predictions at `conf >= 0.20` (above the 6-class uniform random baseline $1/6 \approx 0.167$; `test_9_level_2_xgboost_model_artifact_invocation` outputs `0.42` for `AMBIGUOUS_DECLINE_CODE_X`, while heuristic text rules return `0.85` and Level 3 LLM responses below `0.60` require human review).

---

## 3. Dataset & Split Methodology

- **Dataset Size:** `50,000` synthetic transactions generated deterministically with **`random_seed = 42`** (`scripts/generate_synthetic_dataset.py` & `scripts/split_dataset.py`).
- **Partitioning Strategy (`DEC-007`):** Customer-group partitioning with internal temporal/ID ordering (`created_at ASC, transaction_id ASC`):
  - **Train (`data/train.parquet`):** `35,110` rows (`70.22%`), `3,500` unique customers
  - **Validation (`data/val.parquet`):** `7,355` rows (`14.71%`), `750` unique customers
  - **Test (`data/test.parquet`):** `7,535` rows (`15.07%`), `750` unique customers
- **Leakage Controls:** **0** customer overlap across splits; post-decision outcome columns (`recovered`, `recovered_amount`, `recovery_source`, `attribution_type`) excluded from feature vectors (`FeatureExtractor`).

---

## 4. Offline Evaluation Metrics (`data/test.parquet`, N = 7,535)

Measured by `backend/tests/ml/test_ml_evaluation.py` and recorded in `docs/ML_EVALUATION_REPORT.md`:

| Model | Metric | Measured Result | Target / Notes |
|---|---|---:|---|
| **Action-Conditional XGBoost** | **ROC-AUC** | **`0.7934`** | Target $\ge 0.7500$ (**PASS**) |
| **Action-Conditional XGBoost** | **PR-AUC (Avg Precision)** | **`0.8351`** | Held-out test split |
| **Action-Conditional XGBoost** | **Brier Score** | **`0.1595`** | Target $\le 0.2000$ (**PASS**) |
| **Action-Conditional XGBoost** | **Log-Loss** | **`0.5037`** | Target $< 0.6500$ (**PASS**) |
| **Action-Conditional XGBoost** | Accuracy / Precision / Recall / F1 | `0.7858` / `0.7746` / `0.9410` / `0.8498` | Threshold `0.50` |
| **Diagnosis XGBoost (Level 2)** | Accuracy / Macro F1 | `0.21` / `0.15` | Ambiguous-code fallback only (behind 100%-accurate Level 1 static lookup) |

---

## 5. Limitations & Ethical / Financial Safeguards

1. Synthetic label generation introduces controlled Bernoulli noise (`DEC-008`, `ERR-004`), so `SIMULATION` lift metrics cannot be cited as real-world causal revenue lift.
2. Live deployment requires retraining and calibration on real, merchant-consented historical decline logs, plus ongoing drift and calibration monitoring.
3. No PII (`email`, `phone`, `card_number`, `cvv`, `secret`, `token`) enters either model's 15-dimensional numeric vector or LLM fallback prompts (`DiagnosisEngine.sanitize_payload_for_llm`).
