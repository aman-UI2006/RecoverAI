# RecoverAI — One-Page Portfolio Summary & Demo Runbook

**Project:** RecoverAI (Razorpay AI Buildathon — Track 03: AI Revenue Recovery)  
**Architecture:** Modular monolith (`DETECT → DIAGNOSE → DECIDE → EXECUTE → VERIFY → ATTRIBUTE → MEASURE → AUDIT`)  
**Verified Baseline:** `428` backend Pytest passing • `62` frontend Vitest passing • `1` Playwright E2E passing • `vite build` clean

---

## 1. Quick Start (`make demo-up`)

```bash
python scripts/seed_demo.py          # Runs `alembic upgrade head` + idempotent demo seeds
uvicorn backend.app.main:app --reload --port 8000
cd frontend && npm run dev           # Open http://localhost:3000
```

---

## 2. Mode Boundaries (`REAL_TEST` vs. `SIMULATION`)

| Dimension | `SIMULATION` | `REAL_TEST` |
|---|---|---|
| **Purpose** | Offline strategy evaluation & synthetic experiments | Controlled end-to-end Razorpay Test Mode verification |
| **Executable Actions** | Full simulation catalog (`PAYMENT_LINK`, `RECOVERY_MESSAGE`, `RETRY`, etc.) | **`PAYMENT_LINK` only** (`POST /v1/payment_links`) + internal `STOP` / `ESCALATE` / `HUMAN_REVIEW` |
| **Money Movement** | None (synthetic dataset) | **Zero real money** (Razorpay Test Mode sandbox only) |
| **Settled Revenue Rule** | Simulated outcome + attribution | Creating a Payment Link enters `EXECUTING`; revenue counts as `RECOVERED` only after verified `payment_link.paid` webhook + attribution |
| **Seeded Demo IDs** | `tx_demo_sim_recovered`, `tx_demo_sim_unknown`, `tx_demo_sim_escalated` (`m_alpha_123`) | `tx_demo_real_executing` (`m_real_2f9b3a`, `plink_demo_real_001`) |

---

## 3. 3-Minute Demo Flow

1. **0:00–0:35 — Overview (`/`)**: Show `LIVE API CONNECTED` (`DataSourceBanner`), active `SIMULATION` vs. `REAL_TEST` switch, and Treatment vs. Control KPIs.
2. **0:35–1:25 — Diagnosis & Advisory AI (`/revenue-risk` → `/ai-decision`)**: Inspect a flagged failure, walk the **Decision Waterfall** (`Diagnose → Rank ENRV → Check Capability → Check Policy`), and note the **AI Air-Gap** (50k synthetic offline model: seed `42`, ROC-AUC `0.7934`, PR-AUC `0.8351`, Brier `0.1595`).
3. **1:25–2:15 — Closed Loop, Timeouts & Human Review (`/transactions/tx_demo_sim_recovered`, `/recovery-queue`, `/human-review`)**: Show the 4-beat flow (**Caught → Planned → In Motion → Settled**), expand the **10-Stage Timeline** and **Technical Internals Drawer** (`logical_operation_key`), filter `UNKNOWN` timeouts in **Recovery Queue**, and show high-value escalation (`₹75,000 > ₹50,000` cap) in **Human Review**.
4. **2:15–3:00 — Cryptographic Audit & Governance (`/audit`, `/policies`, `/settings`)**: Verify `tx_demo_sim_recovered` in `ChainVerifierWidget` (`CHAIN VALID`, anchored at `sha256("RECOVERAI-AUDIT-GENESIS-V1")`), show `/api/v1/policies` guardrails and `/settings` live session health.

---

## 4. Authoritative Backend Core Pointers (Frozen)

| Component | Exact File Path | Core Responsibility |
|---|---|---|
| **`StateTransitionService`** | `backend/app/services/state_transition_service.py` | Single authoritative lifecycle mutator (`SELECT ... FOR UPDATE` + transition matrix + audit hook) |
| **`CapabilityResolver`** | `backend/app/services/capability_resolver.py` | Enforces `REAL_TEST` vs. `SIMULATION` executability matrix before policy checks |
| **`PolicyEngine`** | `backend/app/policies/policy_engine.py` | Deterministic guardrails (max attempts `3`, auto-cap `₹50,000`, min probability `0.15`, cooldown `24h`) |
| **`ActionExecutor`** | `backend/app/services/action_executor.py` | `APPROVED` gate, `logical_operation_key` idempotency, `UNKNOWN` timeout safety |
| **`ResultProcessor`** | `backend/app/services/result_processor.py` | Matches `payment_link.paid` / outcome events to `RecoveryAttempt` and updates state |
| **`AttributionEngine`** | `backend/app/services/attribution_engine.py` | 4-tier attribution (`DIRECT_REFERENCE` → `WINDOW_MATCH` → `NATURAL_RECOVERY` → `UNATTRIBUTED`) |
| **`AuditTrailService`** | `backend/app/services/audit_trail_service.py` | Row-locked canonical JSON `SHA-256` hash chaining anchored at `sha256("RECOVERAI-AUDIT-GENESIS-V1")` |

---

## 5. Interview Quick-Defense Notes

- **Password hashing (`BUG-002`):** `backend/app/core/security.py` uses `pbkdf2_sha256` (not `bcrypt`); `auth.py` validates against `verify_password()`.
- **Level 2 diagnosis threshold (`DX-01`):** `DiagnosisEngine` accepts 6-class XGBoost predictions at `conf >= 0.20` (above $1/6 \approx 0.167$ uniform baseline; `test_9` yields `0.42`), while text heuristics return `0.85` and Level 3 LLM flags human review below `0.60`.
- **No float money:** Authoritative money uses `Decimal` / `Numeric(12,2)` / integer paise (`enrv_calculator.py`, `razorpay_adapter.py`, `measurement_engine.py`).
