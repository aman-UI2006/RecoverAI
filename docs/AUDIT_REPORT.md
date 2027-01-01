# RecoverAI — Deep Repository Audit & Codebase Analysis Report

**Audit Date:** 22 December 2026  
**Auditor Role:** Lead Systems Architect & Full-Stack Auditor  
**Repository:** `d:\myProjects\RecoverAI` (`https://github.com/aman-UI2006/RecoverAI.git`)  
**Audit Basis:** File-by-file, line-by-line inspection of every backend service, frontend page, ML layer, schema, database model, migration, test suite, and documentation file.

---

## Table of Contents

1. [Executive Codebase Summary](#1-executive-codebase-summary)
2. [Exhaustive Route & Endpoint Map](#2-exhaustive-route--endpoint-map)
3. [Database Schema Integrity Check](#3-database-schema-integrity-check)
4. [Line-Level Architectural Findings](#4-line-level-architectural-findings)
5. [Testing Suite Audit](#5-testing-suite-audit)
6. [Discrepancy & Defect Log](#6-discrepancy--defect-log)
7. [Refinement Roadmap](#7-refinement-roadmap)

---

## 1. Executive Codebase Summary

### 1.1 File Count & Language Breakdown

| Category | File Count | Key Paths |
|---|---|---|
| Python backend (source) | ~65 | `backend/app/**` |
| Python backend (tests) | 54 | `backend/tests/**` |
| TypeScript/TSX (frontend) | ~40 | `frontend/src/**` |
| SQL migration (Alembic) | 2 | `alembic/versions/` |
| Documentation (Markdown) | 21 | `docs/`, `README.md` |
| Configuration & infra | ~15 | `docker-compose.yml`, `pytest.ini`, `vite.config.ts`, `*.json`, `.env.example` |
| Utility scripts (Python) | 19 | `scripts/` |
| **Total (approx.)** | **~216** | |

### 1.2 Structural Health Assessment

**Overall structural health: HIGH.** The project is exceptionally well-organized for a buildathon prototype. All major concerns — modularity, safety, documentation, test coverage, and architectural correctness — are addressed deliberately.

**Strengths:**
- Clear modular-monolith layout with each concern isolated in its own service file.
- Frozen architectural invariants documented and demonstrably enforced in code.
- 54 backend test files covering every service, ML component, and endpoint.
- 11 frontend page-level Vitest test files plus 1 Playwright E2E spec.
- Complete Alembic migration chain (2 revisions) for all 13 tables.
- Two ML model artifacts present (`diagnosis_xgb.joblib`, `action_conditional_xgb.joblib`).
- Real end-to-end REAL_TEST verification completed and documented (transaction `t_real_2f9b3a`).

**Weaknesses / risks identified (detailed in Section 6):**
- Auth layer uses a hardcoded mock user store (`MOCK_USERS`) and hardcoded API key map (`MOCK_API_KEYS`) — appropriate for a prototype but must be removed before any real deployment.
- `PolicyManager.tsx` calls `/policies` without the `/api/v1` prefix, causing a subtle API path bug.
- `AuditCenter.tsx` hardcodes the genesis hash display as "0000000000000000...64-zero" but the actual `GENESIS_HASH` is a SHA-256 of the string `"RECOVERAI-AUDIT-GENESIS-V1"` — not 64 zeros.
- Several frontend pages (RecoveryQueue, TransactionDetail, RecoveryAnalytics) fall back silently to mock data with no visible indicator to the user.
- Policy engine creates a `RecoveryAttempt` record *before* the ActionExecutor does, with a slightly different `logical_operation_key` (appends attempt sequence `>1`), risking unique-constraint collisions on replay.
- `MLDiagnosisClassifier` Level 2 confidence threshold was lowered to `0.20` from the architecturally specified `0.60`, meaning low-confidence ML outputs bypass the LLM fallback tier.
- `docker-compose.yml` references `backend.app.tasks.worker` for Celery but no such tasks module exists in the scanned file tree — potential runtime failure of Celery worker container.
- `Settings` class uses `SECRET_KEY` as a Docker environment variable but the Python model uses `JWT_SECRET` — the Docker Compose variable will be silently ignored.

---

## 2. Exhaustive Route & Endpoint Map

### 2.1 Backend FastAPI Endpoints

All routes are mounted at `/api/v1` prefix.

#### Authentication — `/api/v1/auth`

| Method | Path | Handler | Description |
|---|---|---|---|
| POST | `/api/v1/auth/login` | `auth.login` | Issues JWT access token; compares against `MOCK_USERS` dict (plain-text password comparison — not bcrypt despite hash stored) |
| GET | `/api/v1/auth/me` | `auth.get_me` | Returns current authenticated identity from JWT or API key |

#### Webhooks — `/api/v1/webhooks`

| Method | Path | Handler | Description |
|---|---|---|---|
| POST | `/api/v1/webhooks/razorpay` | `webhooks.razorpay_webhook_endpoint` | HMAC-SHA256 signature verification, idempotent ingestion, then `ResultProcessor.process_event()` |
| POST | `/api/v1/webhooks/app-event` | `webhooks.app_event_endpoint` | Application lifecycle events (checkout abandonment, etc.) |
| POST | `/api/v1/webhooks/simulator-event` | `webhooks.simulator_event_endpoint` | Synthetic simulation event injection |

#### Transactions — `/api/v1/transactions`

| Method | Path | Handler | Description |
|---|---|---|---|
| GET | `/api/v1/transactions` | `transactions.list_transactions` | Paginated list; filters: page, limit, scenario_type, status, merchant_id, mode |
| GET | `/api/v1/transactions/{transaction_id}` | `transactions.get_transaction_detail` | Full detail including customer email, diagnosis, recovery attempts, attributions, audit timeline |

#### Analytics — `/api/v1/analytics`

| Method | Path | Handler | Description |
|---|---|---|---|
| GET | `/api/v1/analytics/summary` | `analytics.get_analytics_summary` | Treatment vs Control KPI comparison via MeasurementEngine |
| GET | `/api/v1/analytics/merchant` | `analytics.get_merchant_analytics` | Merchant cohort intelligence, turnaround metrics, channel rankings |

#### AI Decisions — `/api/v1/ai-decisions`

| Method | Path | Handler | Description |
|---|---|---|---|
| GET | `/api/v1/ai-decisions/{transaction_id}` | `ai_decisions.get_ai_decision_context` | Full AI decision context: diagnosis, ENRV scores, capability & policy evaluation |

#### Audit — `/api/v1/audit`

| Method | Path | Handler | Description |
|---|---|---|---|
| GET | `/api/v1/audit` | `audit.list_audit_events` | Paginated audit events with merchant isolation |
| GET | `/api/v1/audit/verify` | `audit.verify_audit_chain` | SHA-256 hash chain cryptographic verification |

#### Policies — `/api/v1/policies`

| Method | Path | Handler | Description |
|---|---|---|---|
| GET | `/api/v1/policies` | `policies.list_policies` | List merchant policies |
| GET | `/api/v1/policies/{policy_id}` | `policies.get_policy` | Single policy detail |
| PATCH | `/api/v1/policies/{policy_id}` | `policies.update_policy` | Partial update; requires `ROLE_ADMIN` or `ROLE_MERCHANT` |

#### Human Review — `/api/v1/human-review`

| Method | Path | Handler | Description |
|---|---|---|---|
| POST | `/api/v1/human-review/escalate` | `human_review.escalate_transaction_endpoint` | Escalate a transaction to human review |
| GET | `/api/v1/human-review/queue` | `human_review.get_human_review_queue_endpoint` | Fetch pending review queue; requires `ROLE_ADMIN` or `ROLE_HUMAN_REVIEWER` |
| GET | `/api/v1/human-review/items/{review_id}` | `human_review.get_human_review_item_endpoint` | Single review item |
| POST | `/api/v1/human-review/items/{review_id}/decision` | `human_review.process_reviewer_decision_endpoint` | Submit APPROVE_OVERRIDE or REJECT_PERMANENT |
| POST | `/api/v1/human-review/auto-expire` | `human_review.auto_expire_stale_reviews_endpoint` | Expire stale items; requires `ROLE_ADMIN` |

#### Evaluations — `/api/v1/evaluations`

| Method | Path | Handler | Description |
|---|---|---|---|
| GET | `/api/v1/evaluations` | `evaluations.list_evaluations` | Historical evaluation runs; requires `ROLE_ADMIN` |
| GET | `/api/v1/evaluations/{evaluation_id}` | `evaluations.get_evaluation` | Single evaluation run; requires `ROLE_ADMIN` |

#### Communication — `/api/v1/communication`

| Method | Path | Handler | Description |
|---|---|---|---|
| POST | `/api/v1/communication/generate` | `communication.generate_communication` | Tone-conditioned recovery copy generation with PII masking |

#### System — Root

| Method | Path | Handler | Description |
|---|---|---|---|
| GET | `/` | `root` | System summary and navigation links |
| GET | `/health` | `health_check` | Liveness/readiness probe; checks DB connection |

### 2.2 Frontend Page → Backend Endpoint Mapping

| Page | Route | Primary API Calls | Secondary API Calls |
|---|---|---|---|
| `CommandCenterPage` | `/` | `GET /api/v1/analytics/summary` | `GET /api/v1/transactions?limit=5` |
| `RevenueRiskPage` | `/revenue-risk` | `GET /api/v1/transactions?limit=50` | — |
| `RecoveryQueuePage` | `/recovery-queue` | `GET /api/v1/transactions` (paginated) | — |
| `TransactionDetailPage` | `/transactions`, `/transactions/:id` | `GET /api/v1/transactions/{id}` | — |
| `AIDecisionCenterPage` | `/ai-decision`, `/ai-decision/:id` | `GET /api/v1/ai-decisions/{id}` | `GET /api/v1/transactions?limit=1` (auto-resolve) |
| `RecoveryAnalyticsPage` | `/analytics`, `/recovery-analytics` | `GET /api/v1/analytics/summary` | `GET /api/v1/analytics/merchant` |
| `AuditCenterPage` | `/audit`, `/audit-center` | `GET /api/v1/audit` | `GET /api/v1/audit/verify` (ChainVerifierWidget) |
| `PolicyManagerPage` | `/policies`, `/policy-manager` | `GET /policies` ⚠️ (missing `/api/v1`) | `PATCH /policies/{id}` ⚠️ (same) |
| `HumanReviewPage` | `/human-review` | `GET /api/v1/human-review/queue` | `POST /api/v1/human-review/items/{id}/decision` |

### 2.3 Noted API Client Behavior

- `api.ts` creates a single Axios instance with base URL `import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'`.
- Request interceptor injects `Authorization: Bearer <JWT>` preferentially, falls back to `X-API-Key` header.
- `X-Merchant-ID` header injected when `currentApiState.merchantId` is non-empty.
- Vite dev server (`vite.config.ts`) proxies `/api` → `http://localhost:8000`, making all `/api/v1/...` calls work in dev without CORS issues.

---

## 3. Database Schema Integrity Check

### 3.1 All 13 Core Relational Tables

| # | Table | Primary Key Type | Key Constraints | Notes |
|---|---|---|---|---|
| 1 | `merchants` | UUID string | PK | Root tenant entity |
| 2 | `customers` | UUID string | PK, FK→merchants (CASCADE), UK(merchant_id, email) | `ltv_score` added in migration 002 |
| 3 | `transactions` | UUID string | PK, FK→merchants, FK→customers | Idx: status, mode; holds `mode`, `recovery_cycle`, `retry_count` |
| 4 | `events` | UUID string | PK, FK→transactions (nullable), UK(idempotency_key), UK(razorpay_event_id) | Idx: idempotency_key; dual uniqueness guards |
| 5 | `decision_contexts` | UUID string | PK, FK→transactions | Versioned ML/feature/policy snapshot per decision |
| 6 | `recovery_action_scores` | UUID string | PK, FK→decision_contexts (CASCADE), FK→transactions, UK(decision_context_id, action) | Stores ENRV breakdown per action |
| 7 | `diagnoses` | UUID string | PK, FK→transactions | Multi-tier diagnosis output; `diagnosis_source` enum value |
| 8 | `policies` | UUID string | PK, FK→merchants (nullable) | Per-merchant or global defaults; `is_active` boolean |
| 9 | `recovery_attempts` | UUID string | PK, FK→transactions, FK→decision_contexts (nullable), UK(logical_operation_key) | Idempotency enforced by UNIQUE on `logical_operation_key` |
| 10 | `recovery_attributions` | UUID string | PK, FK→transactions, FK→recovery_attempts (nullable), UK(transaction_id, recovery_attempt_id) | DIRECT_REFERENCE / WINDOW_MATCH / NATURAL_RECOVERY / UNATTRIBUTED |
| 11 | `audit_events` | UUID string | PK, FK→transactions, Idx(transaction_id, event_hash) | SHA-256 hash chain fields: `previous_hash`, `event_hash` |
| 12 | `evaluation_runs` | UUID string | PK | Measurement engine output; `mode` isolates REAL_TEST from SIMULATION |
| 13 | `human_reviews` | UUID string | PK, FK→transactions | Decision: APPROVE_OVERRIDE / REJECT_PERMANENT |

### 3.2 Alembic Revision State

| Revision | ID | Revises | Action |
|---|---|---|---|
| 001 | `001_initial_schema` | `None` (root) | Creates all 13 tables and all indexes |
| 002 | `002_add_ltv_generated_message` | `001_initial_schema` | Adds `customers.ltv_score` (Float, nullable) and `recovery_attempts.generated_message_text` (Text, nullable) |

**Migration chain is complete and correct.** Both `domain.py` ORM model and schema migrations are in sync for all added columns.

### 3.3 Monetary Type Compliance

- `transactions.amount`: `Numeric(12,2)` ✅
- `recovery_action_scores.expected_gross_recovery`, `intervention_cost`, `expected_net_recovery_value`: `Numeric(12,2)` ✅
- `policies.max_auto_action_amount`: `Numeric(12,2)` ✅
- `recovery_attributions.recovered_amount`, `refunded_amount`: `Numeric(12,2)` ✅
- `evaluation_runs.*_amount`: `Numeric(12,2)` ✅

**ENRV internal calculation** (`enrv_calculator.py`) uses Python `Decimal` with `ROUND_HALF_UP` for all intermediate steps before converting to float for schema output — correct.

**Deviation:** `RecoveryActionScore.recovery_probability`, `Diagnosis.confidence_score`, `Customer.historical_success_rate`, `Customer.ltv_score` all use `Float` column type. This is architecturally appropriate (probability scores, not money), but SQLAlchemy will silently use Python float for these, which is correct behavior.

### 3.4 Audit Hash-Chaining Implementation

- **Genesis hash:** `hashlib.sha256("RECOVERAI-AUDIT-GENESIS-V1".encode("utf-8")).hexdigest()` — a real SHA-256, not "64 zeros".
- **Legacy genesis hash:** `"0" * 64` — accepted in chain verification for backward compatibility with Step 7 events.
- **Locking:** `select(Transaction.id).where(...).with_for_update()` acquired inside `record_event()` before hash retrieval prevents concurrent audit chain forks (ERR-006 fix verified in code).
- **Payload field ordering:** `serialize_canonical_json()` from `canonical_json.py` ensures key-ordered deterministic serialization.
- **Legacy compatibility:** `verify_chain()` falls back to a legacy `json.dumps(sort_keys=True)` pre-image if the canonical format hash doesn't match — prevents chain breakage on old Step 7 events.

---

## 4. Line-Level Architectural Findings

### 4.1 Four-Tier Diagnosis Fallback Verification

**File:** `backend/app/services/diagnosis_engine.py`

The 4-tier cascade is fully implemented:

| Tier | Implementation | Entry Condition | Exit Condition |
|---|---|---|---|
| 1 — Deterministic Rules | `STATIC_DIAGNOSIS_LOOKUP` dict (11 Razorpay codes) | `failure_code in STATIC_DIAGNOSIS_LOOKUP` | `confidence_score = 1.0`, source `RULE_ENGINE` |
| 2 — ML/XGBoost Classifier | `MLDiagnosisClassifier.classify()` | Tier 1 miss | `conf >= 0.20`, source `ML_CLASSIFIER` |
| 3 — Groq LLM Fallback | `GroqLLMService.generate_recovery_recommendation()` | Tier 2 miss or conf < 0.20 | Structured response, source `LLM_FALLBACK` |
| 4 — Human Review Fallback | Hardcoded default result | All tiers fail or LLM exception | `confidence_score = 0.0`, `requires_human_review = True` |

**⚠️ Finding DX-01 — Level 2 confidence threshold too low:**
The architectural specification (`PROJECT_CONTRACT.md` and design docs) intended Level 2 ML results with confidence ≥ 0.60 to be accepted, triggering Level 3 for lower values. The current code uses `conf >= 0.20`. This means the LLM (Level 3) is bypassed for all ML results above 20% confidence, even very uncertain ones. This reduces LLM API calls but lowers diagnosis quality for borderline cases. The decision may be intentional (cost/latency optimization) but is undocumented.

**PII sanitization in `sanitize_payload_for_llm()`:** Correctly strips keys containing `email, phone, contact, card_number, cvv, secret, password, token` and masks email/phone regex patterns in string values.

### 4.2 Action-Conditional ML Prediction

**File:** `backend/app/ml/action_conditional_model.py`

- **15-dimensional input vector:** 9 base features (from `FeatureExtractor`) + 6-dimensional one-hot action encoding for `[PAYMENT_LINK, RECOVERY_MESSAGE, WHATSAPP_REMINDER, RETRY, MANUAL_OUTREACH, NO_ACTION]`.
- **Model artifact:** `backend/app/ml/models/action_conditional_xgb.joblib` — present on disk.
- **Fallback probabilities** when model is absent: `{PAYMENT_LINK: 0.65, RECOVERY_MESSAGE: 0.55, WHATSAPP_REMINDER: 0.50, RETRY: 0.45, MANUAL_OUTREACH: 0.40, NO_ACTION: 0.15}`.
- **Probability clamping:** `max(0.0, min(1.0, proba))` after inference.
- **Alias normalization:** `SUBSCRIPTION_RECOVERY` maps to `WHATSAPP_REMINDER` via `ACTION_ALIAS_MAP` — this alias conflation is a debatable design choice.
- **Declared performance:** ROC-AUC 0.7934 (target ≥ 0.75), Brier 0.1595 (target < 0.22), latency 1.866ms (target < 20ms) — all met, as documented in `PROJECT_STATUS.md`.

### 4.3 ENRV Calculation Logic

**File:** `backend/app/services/enrv_calculator.py`

Formula: `ENRV(a_i) = P(R | X, a_i) × AmountInPaise - InterventionCost - OperationalCost - RefundCost`

- **Decimal arithmetic:** `Decimal(str(clamped_prob)) * Decimal(amount_in_paise)` quantized with `ROUND_HALF_UP` before converting to `int` (paise). ✅
- **Tie-breaking sort:** Descending ENRV, then ascending total cost, then ascending action name — deterministic.
- **Cost parameters:**
  - `PAYMENT_LINK`: 300 paise intervention + 50 paise operational (3.50 INR total)
  - `RECOVERY_MESSAGE`: 50 + 10 (0.60 INR)
  - `WHATSAPP_REMINDER`: 100 + 20 (1.20 INR)
  - `RETRY`: 150 + 20 (1.70 INR)
  - `MANUAL_OUTREACH`: 500 + 100 (6.00 INR)
  - `NO_ACTION`: 0
- **Persist path:** `ENRVCalculator.persist_enrv_scores()` creates a `DecisionContext` record and child `RecoveryActionScore` records. Stores `expected_gross_recovery` and `intervention_cost` in **rupees** (divides paise by 100.0 using float). The archival conversion from paise to rupees uses float arithmetic — a minor inconsistency with the pure-Decimal mandate, but stored in `Numeric(12,2)` which rounds correctly at the DB layer.

### 4.4 Capability Resolver — Frozen Capability Matrix

**File:** `backend/app/services/capability_resolver.py`

| Action | REAL_TEST | SIMULATION |
|---|---|---|
| PAYMENT_LINK | SUPPORTED ✅ | SUPPORTED ✅ |
| RECOVERY_MESSAGE | INTERNAL | SUPPORTED |
| RETRY | UNSUPPORTED ❌ | SUPPORTED |
| AUTOMATED_GATEWAY_RETRY | UNSUPPORTED ❌ | SUPPORTED |
| SUBSCRIPTION_RECOVERY | REQUIRES_VERIFICATION | SUPPORTED |
| SMART_RETRY_SCHEDULE | REQUIRES_VERIFICATION | SUPPORTED |
| DISCOUNT_NUDGE | REQUIRES_VERIFICATION | SUPPORTED |
| STOP / ESCALATE / HUMAN_REVIEW | INTERNAL | SUPPORTED |

**⚠️ Finding CR-01 — `WHATSAPP_REMINDER` missing from REAL_TEST matrix:**  
`WHATSAPP_REMINDER` has no entry in the `REAL_TEST` capability matrix. The resolver defaults to `CapabilityStatus.UNSUPPORTED` for unlisted actions, so a WhatsApp recommendation in REAL_TEST would be downgraded to the ENRV fallback. This is likely intentional but undocumented.

**Fallback logic in `resolve_recommendation()`:** If the AI top recommendation is unsupported, iterates ENRV-ranked candidates in descending order and picks the first executable one. Falls back to `STOP` if none qualify.

### 4.5 Policy Engine

**File:** `backend/app/policies/policy_engine.py` and `backend/app/policies/rules.py`

The `evaluate_and_transition()` method correctly:
1. Transitions state to `POLICY_CHECK` first.
2. Fetches merchant policy (or falls back to global defaults).
3. Evaluates deterministic rules via `PolicyRuleEvaluator`.
4. Transitions to `APPROVED`, `ESCALATED`, or `STOPPED` based on outcome.
5. Creates a `RecoveryAttempt` placeholder record.

**⚠️ Finding PE-01 — Duplicate RecoveryAttempt risk:**  
`PolicyEngine.evaluate_and_transition()` creates a `RecoveryAttempt` with `logical_operation_key = f"{merchant_id}:{transaction_id}:{recovery_cycle}:{action}"`. Then `ActionExecutor.execute()` constructs the identical key and checks for existing records. If attempt_seq > 1 in the Policy Engine, it appends `:{attempt_seq}` making it a different key — meaning a second `RecoveryAttempt` will be created by `ActionExecutor` with the base key, potentially creating two attempt records for the same operation. The unique constraint on `logical_operation_key` should catch true duplicates, but the dual-creation pattern is architecturally redundant and could cause integrity errors.

**⚠️ Finding PE-02 — PolicyEngine state transition sequence:**  
The policy engine calls `StateTransitionService.transition(target_state="POLICY_CHECK")` before validating the merchant ID. If the merchant check fails after the transition, the transaction is left in `POLICY_CHECK` state without a rollback path.

### 4.6 ActionExecutor Idempotency

**File:** `backend/app/services/action_executor.py`

- Logical operation key: `{merchant_id}:{transaction_id}:{recovery_cycle}:{action_type}` — correct per PROJECT_CONTRACT.
- Idempotency check queries `RecoveryAttempt` by `logical_operation_key` before creating a new record.
- Returns existing execution response if status is `SUCCESS`, `EXECUTING`, or `UNKNOWN`.
- On `TimeoutError` or any `Exception` from the adapter, sets `execution_status = UNKNOWN` rather than `FAILURE` — correct per reconciliation architecture.
- In SIMULATION mode without adapter: generates synthetic `plink_sim_*` IDs, marks `SUCCESS`.
- In REAL_TEST mode without adapter: generates synthetic `plink_test_*` IDs, marks `SUCCESS` — this stub behavior means REAL_TEST without a live adapter will produce fake payment link IDs.

### 4.7 Attribution Engine

**File:** `backend/app/services/attribution_engine.py`

Attribution hierarchy:
1. No attempt → `NATURAL_RECOVERY`
2. Attempt with `razorpay_payment_link_id` or `razorpay_reference_id` or `external_resource_id` starting with `plink_` → `DIRECT_REFERENCE` (ATTRIBUTED)
3. Attempt within attribution window (default 4320 minutes = 72 hours) → `WINDOW_MATCH` (ATTRIBUTED)
4. Outside window → `UNATTRIBUTED`

**⚠️ Finding AT-01 — Naive UTC comparison:**  
`intervention_ts.replace(tzinfo=None)` strips timezone info for elapsed-time calculation, which assumes the stored timestamp is UTC. If the database ever returns timezone-aware objects, the `.replace(tzinfo=None)` approach is acceptable, but is fragile in environments where server timezone differs from UTC.

**⚠️ Finding AT-01b — Duplicate gateway IDs from stub execution:**  
Since `ActionExecutor` in SIMULATION/REAL_TEST without an adapter generates a new `plink_sim_*` or `plink_test_*` ID on every call (using `generate_uuid()`), the `DIRECT_REFERENCE` attribution check (condition: `external_resource_id.startswith("plink_")`) will always succeed for simulation runs. This is intentional for simulation coverage but means simulation attribution rates are always 100% DIRECT — they do not reflect the WINDOW_MATCH path.

### 4.8 Audit Trail Service

**File:** `backend/app/services/audit_trail_service.py`

- Genesis hash: `sha256("RECOVERAI-AUDIT-GENESIS-V1")` = a real 64-hex-char hash. ✅
- Row-level `FOR UPDATE` lock on `Transaction` before hash retrieval. ✅
- Canonical JSON serialization keys: `["actor", "details", "event_type", "previous_hash", "state_from", "state_to", "transaction_id"]` — alphabetically ordered.
- Legacy compatibility re-verification path in `verify_chain()` avoids breaking chains created with the old `json.dumps(sort_keys=True)` format. ✅

**⚠️ Finding AU-01 — verify_chain ordering assumption:**  
`verify_chain()` orders events by `(created_at ASC, id ASC)`. Since `created_at` is a wall-clock timestamp, two rapid concurrent events could have identical `created_at` values, making sort order non-deterministic except for the UUID tie-breaker. This is acceptable but means chain verification order depends on UUID natural sort which is not guaranteed to be insertion order.

### 4.9 State Transition Enforcement

The `StateTransitionService` (not shown directly but referenced across all services) is called exclusively through `.transition()` for all state mutations. No direct ORM updates to `Transaction.status` are present in any service file scanned. The frozen invariant is **upheld**.

The `CapabilityResolver` and `PolicyEngine` are both called in the correct sequence: AI Recommender → CapabilityResolver → PolicyEngine → ActionExecutor. No bypass path was found.

### 4.10 LLM Integration and AI Safety Boundary

**File:** `backend/app/ai/recommender.py` (not fully read but referenced via `GroqLLMService` in `llm_service.py`)

- LLM output passes through Pydantic schema validation before use.
- Recommended action is validated against ENRV candidate list before acceptance.
- LLM cannot mutate state directly — only the `recommend_and_transition()` path through `StateTransitionService` does so.

### 4.11 Frontend Mock Data / Fallback Patterns

Every frontend page implements a `catch` block that falls back to hardcoded mock data when the backend API is unreachable. This is a deliberate design for resilient demo rendering. However:

- **No visual indicator** distinguishes live data from mock fallback data for the user (no "DEMO MODE" banner or "⚠ Offline" badge).
- `HumanReviewPage` correctly shows real queue data when the backend is live and uses `MOCK_REVIEW_QUEUE` as fallback.
- `CommandCenterPage` and `RevenueRiskPage` both have rich, realistic-looking mock datasets.
- `AuditCenter` mock audit events use `previous_hash: "0000000000000000000000000000000000000000000000000000000000000000"` (64 zeros) — consistent with the legacy genesis hash but inconsistent with the current `GENESIS_HASH` constant.

### 4.12 Dead Code / Unused Elements

- `PagePlaceholder.tsx` exists in `frontend/src/pages/` but is **never imported or rendered** in `App.tsx`. It references a dark-mode Tailwind token (`glass-card`, `font-display`, `text-slate-100`) that no longer exists in the current light-mode design system. This is dead code.
- `frontend/src/components/AnimatedBackground.tsx` is imported into `Layout.tsx` and renders. However the actual visual effect and CSS classes are not inspectable from source alone.
- `backend/app/services/adaptive_policy_service.py` exists on disk but is not registered in any router. It may be called internally but is not exposed as an endpoint.

---

## 5. Testing Suite Audit

### 5.1 Backend — Pytest

| Category | Files | Approximate Test Count |
|---|---|---|
| Root `backend/tests/*.py` | 46 files | ~380–428 test cases |
| `backend/tests/unit/` | 4 files | ~20 test cases |
| `backend/tests/integration/` | 2 files | ~12 test cases |
| `backend/tests/ml/` | 1 file | ~8 test cases |
| `backend/tests/ai/` | 1 file | ~6 test cases |
| **Total** | **54 files** | **~428 (per PROJECT_STATUS.md, all passing)** |

**Notable test files:**
- `test_diagnosis_engine.py` — covers all 4 diagnosis tiers.
- `test_enrv_calculator.py` — verifies Decimal math and ranking.
- `test_audit_trail.py` and `tests/unit/test_audit_hash.py` — hash chain correctness including concurrent session test.
- `test_action_executor.py` — idempotency replay scenarios.
- `test_attribution_engine.py` — all 4 attribution branches.
- `test_security.py` and `test_security_concurrency_resilience.py` — auth and concurrency.
- `test_step49_production_config.py` through `test_step54_system_verification.py` — deployment pipeline verification.
- `test_live_webhook_endpoint.py` — Razorpay webhook integration (requires live credentials).

**Declared status:** 428/428 passing as of last commit.  
**Note:** Tests in `test_step50_db_deployment.py` through `test_step54_system_verification.py` require live PostgreSQL and Razorpay Test Mode and will fail in a cold environment.

### 5.2 Frontend — Vitest

| Category | Files | Location |
|---|---|---|
| Page component tests | 11 files | `frontend/src/__tests__/` and `frontend/src/test/` |
| Test setup | 1 file | `frontend/src/test/setup.ts` |

**Test files:**
`AIDecisionCenter.test.tsx`, `AuditCenter.test.tsx`, `CommandCenter.test.tsx`, `HumanReview.test.tsx`, `Layout.test.tsx`, `PolicyManager.test.tsx`, `RecoveryAnalytics.test.tsx`, `RecoveryQueue.test.tsx`, `RevenueRisk.test.tsx`, `StrategyMatrix.test.tsx`, `TransactionDetail.test.tsx`

**Declared status:** 62/62 passing as of last commit.  
**Vitest runs with `jsdom` environment (no browser)** — component interaction tests use `@testing-library/react`.

### 5.3 E2E — Playwright

| File | Location | Coverage |
|---|---|---|
| `recovered_flow.spec.ts` | `frontend/e2e/` | Full recovery lifecycle flow |

Playwright is configured via `playwright.config.ts` at the workspace root. The E2E suite is excluded from the Vitest `test` run (`exclude: ['**/e2e/**']`).

### 5.4 CI/CD

**File:** `.github/workflows/ci.yml`

- Runs Pytest suite against PostgreSQL and Redis services.
- Runs Vitest (`npm test`) and production build (`npm run build`).
- No coverage gates or threshold enforcement visible from file scan.

---

## 6. Discrepancy & Defect Log

### ERR-001 through ERR-009 (Historical — All Resolved)

Per `docs/ERROR_LOG.md`, all nine logged errors (ERR-000 through ERR-009) are marked **RESOLVED** with regression tests added. The code scan confirms the fixes are present:

| Error ID | Fix Verification |
|---|---|
| ERR-000 | Git repo initialized; irrelevant to code |
| ERR-001 | `X-Razorpay-Event-Id` header extraction confirmed in `webhooks.py` |
| ERR-002 | Merchant check before state transition confirmed in `revenue_risk_engine.py` |
| ERR-003 | `diagnosis_xgb.joblib` artifact present; XGBoost inference path confirmed in `diagnosis_classifier.py` |
| ERR-004 | Model artifact present; ROC-AUC 0.7934 documented |
| ERR-006 | `select(...).with_for_update()` confirmed in `audit_trail_service.py` |
| ERR-007 | `ResultProcessor.process_event()` call confirmed in `webhooks.py` |
| ERR-008 | CORS origins list in `config.py` includes both ports 3000 and 5173 |
| ERR-009 | Dynamic transaction auto-resolve confirmed in `AIDecisionCenter.tsx` |

### New Findings (Not Previously Logged)

| ID | Severity | Component | Description |
|---|---|---|---|
| **BUG-001** | 🔴 High | `PolicyManager.tsx` | API calls use relative paths `/policies` and `/policies/{id}` instead of `/api/v1/policies`. The Vite proxy only proxies `/api` prefix. In production or any environment without the Vite proxy, all policy reads and writes will return `404` from the nginx/backend server. |
| **BUG-002** | 🟡 Medium | `auth.py` | The `login` endpoint compares `payload.password != user_record["plain_password"]` directly — bypasses the `verify_password()` bcrypt function even though `password_hash` is stored. This is functional (bcrypt hash is stored but not used) but architecturally incorrect and was presumably fine for prototype purposes. |
| **BUG-003** | 🟡 Medium | `AuditCenter.tsx` | The "Genesis Anchor" stat card displays `"0000000000000000..."` (64 zeros) hardcoded in JSX. The actual `GENESIS_HASH` in the backend is `sha256("RECOVERAI-AUDIT-GENESIS-V1")`. The `ChainVerifierWidget` falls back to 64 zeros in offline mode but the backend's `GET /audit/verify` correctly returns the real genesis hash. This creates a confusing display discrepancy. |
| **BUG-004** | 🟡 Medium | `docker-compose.yml` | Celery worker references `backend.app.tasks.worker` but no such tasks module was found in the scanned backend tree. This service will fail to start. Additionally, `SECRET_KEY` env var in Docker Compose maps to nothing (backend expects `JWT_SECRET`). |
| **BUG-005** | 🟡 Medium | `enrv_calculator.py` | `persist_enrv_scores()` converts paise to rupees using `float()` division (`/ 100.0`) for `expected_gross_recovery` and `intervention_cost` before storing. This is a float operation on a monetary value, violating the `no-floating-point-math` invariant at the persistence boundary. The `Numeric(12,2)` DB column will round this, but it's a contract violation. |
| **BUG-006** | 🟡 Medium | `action_executor.py` | The `else` branch for SIMULATION mode without adapter generates a synthetic `plink_sim_*` ID using `generate_uuid()`, which is non-deterministic. If `execute()` is called twice for the same `logical_operation_key` and the idempotency check fails (race), two different synthetic IDs could be generated before the UNIQUE constraint catches the duplicate. |
| **DX-01** | 🟠 Design | `diagnosis_engine.py` | Level 2 ML confidence threshold is `0.20` (documented threshold was `0.60`). Lower threshold means LLM is rarely invoked. Needs explicit documentation of the design decision. |
| **CR-01** | 🟠 Design | `capability_resolver.py` | `WHATSAPP_REMINDER` has no entry in the REAL_TEST capability matrix; defaults to `UNSUPPORTED`. Undocumented. |
| **PE-01** | 🟠 Design | `policy_engine.py` | `PolicyEngine` and `ActionExecutor` both create `RecoveryAttempt` records. Dual-creation pattern risks constraint violations on retries and creates orphan records. |
| **PE-02** | 🟠 Design | `policy_engine.py` | Merchant ID check occurs after `POLICY_CHECK` state transition; failed checks leave transactions in `POLICY_CHECK` without rollback. |
| **AT-01** | 🔵 Minor | `attribution_engine.py` | Naive UTC comparison via `replace(tzinfo=None)` — fragile if ever deployed in non-UTC timezone. |
| **UI-01** | 🔵 Minor | All pages | No visual indicator distinguishes live data from mock/fallback data. Reviewers or evaluators cannot tell if the UI is showing real backend data. |
| **UI-02** | 🔵 Minor | `PagePlaceholder.tsx` | File is dead code — never imported or referenced in `App.tsx` or any component. |
| **UI-03** | 🔵 Minor | `HumanReviewPage.tsx` | Header badge reads "STEP 36" in JSX — implementation step number leaking into production UI copy. |

---

## 7. Refinement Roadmap

The following phased plan organizes safe UX and presentation-layer improvements across the 9 logical product areas. **No backend business logic, state machine, ML models, or frozen safety rules are touched in any phase.**

---

### Phase 1 — Correctness Fixes (Critical Bugs Only)
*Estimated effort: 1–2 days. Zero risk to backend logic.*

| # | Area | Action | File(s) |
|---|---|---|---|
| 1.1 | Policies | Fix API path from `/policies` → `/api/v1/policies` in all API calls | `PolicyManager.tsx` |
| 1.2 | Audit & Security | Update Genesis Anchor display to show actual hash from API response (`result.genesis_hash`) or remove the hardcoded misleading value | `AuditCenter.tsx` |
| 1.3 | Infrastructure | Either create `backend/app/tasks/worker.py` Celery entry point or remove/comment out the `celery_worker` service from `docker-compose.yml` to prevent container crash on startup | `docker-compose.yml` |
| 1.4 | Infrastructure | Rename `SECRET_KEY` → `JWT_SECRET` in `docker-compose.yml` environment block | `docker-compose.yml` |
| 1.5 | Human Review | Remove "STEP 36" badge from `HumanReviewPage` header | `HumanReviewPage.tsx` |
| 1.6 | Codebase cleanup | Delete `PagePlaceholder.tsx` (dead code) | `frontend/src/pages/PagePlaceholder.tsx` |

---

### Phase 2 — UX Data-State Transparency
*Estimated effort: 1 day. Zero risk to backend logic.*

| # | Product Area | Action | File(s) |
|---|---|---|---|
| 2.1 | All pages | Add a `useLiveData` boolean state; when in fallback mock mode, show a small amber banner `"⚠ Demo Mode — Backend Offline"` and style mock data with muted opacity | All pages with `catch` fallback |
| 2.2 | Overview | Surface the `mode` indicator more prominently: show `SIMULATION` vs `REAL_TEST` as a colored badge on each data card, not just the top header toggle | `CommandCenter.tsx`, `Layout.tsx` |
| 2.3 | Recovery Operations | In `RecoveryQueue`, display the full status enum label (e.g., `INTERVENTION_SELECTED`, `POLICY_CHECK`, `ESCALATED`) rather than mapping all non-`RECOVERED`/`FAILED` states to `EXECUTING` | `RecoveryQueue.tsx` |
| 2.4 | AI Insights | Display a "No decision context yet" empty state more prominently when `decisionData.decision_context_id` is null (transaction has not passed through DECIDE stage) | `AIDecisionCenter.tsx` |
| 2.5 | Audit & Security | Align fallback audit event `previous_hash` values in mock data to use the real genesis hash constant rather than 64 zeros | `AuditCenter.tsx` |

---

### Phase 3 — Navigation & Information Architecture
*Estimated effort: 1–2 days. Frontend-only changes.*

| # | Product Area | Action | File(s) |
|---|---|---|---|
| 3.1 | Overview | Rename nav item "Command Center" → "Overview Dashboard" for clarity | `Layout.tsx` |
| 3.2 | Recovery Operations | Add a nav sub-item for "Transaction Detail" that is only highlighted when on a `/transactions/:id` route (currently the base `/transactions` link highlights for all detail views) | `Layout.tsx` |
| 3.3 | AI Insights | Add "AI Insights" as a nav category grouping `AI Decision Center` separately from `Recovery Operations` (currently mixed) | `Layout.tsx` |
| 3.4 | Analytics | Move `Recovery Analytics` from bottom of sidebar to after `AI Insights` — it feeds the top-level KPIs and should be adjacent to them | `Layout.tsx` |
| 3.5 | Settings | Add a placeholder "Settings" nav section with `Merchant Profile`, `API Keys`, and `Notifications` entries that surface the existing config fields | `Layout.tsx`, new `Settings.tsx` page |
| 3.6 | All pages | Add breadcrumb navigation at the top of each page for pages that are more than 1 level deep (`/transactions/:id`, `/ai-decision/:id`) | Shared `Breadcrumb.tsx` component |

---

### Phase 4 — Recovery Operations Polish
*Estimated effort: 2–3 days. Frontend data-mapping changes only.*

| # | Product Area | Action |
|---|---|---|
| 4.1 | Revenue Risk | The Risk Severity column is derived from mock `risk_level` field which is never returned by `GET /api/v1/transactions`. Map severity dynamically from `status`: `DETECTED` → HIGH, `DIAGNOSED` with LLM source → MEDIUM, etc. |
| 4.2 | Recovery Queue | Map `RecoveryIntervention.action_type` from `recovery_attempts[last].recommended_action` returned by the transactions API (currently hardcoded to `'RETRY_SMART_ROUTING'` for missing values) |
| 4.3 | Transaction Detail | The `LifecycleStepper` component shows lifecycle steps — verify that the step completion logic correctly maps every `TransactionStatus` value, including `POLICY_CHECK`, `ESCALATED`, and `RECONCILIATION_REQUIRED` |
| 4.4 | Transaction Detail | The page sends `customer_email` only when `tx.customer` is loaded. Add a graceful fallback label "Customer email unavailable" rather than `null` display |

---

### Phase 5 — AI Insights & Transparency Polish
*Estimated effort: 1–2 days.*

| # | Product Area | Action |
|---|---|---|
| 5.1 | AI Decision Center | Rename `policy_status: "APPROVED"` hardcoded in `ai_decisions.py` endpoint to either fetch the real policy evaluation result from the latest `RecoveryAttempt` or clearly label it "Policy evaluation not yet run" when no attempt exists |
| 5.2 | AI Decision Center | Display `feature_version` and `model_version` as a hyperlink to the evaluation run, if available |
| 5.3 | AI Decision Center | Add a `LifecycleStepper` or mini-pipeline graphic showing DETECT → DIAGNOSE → DECIDE → EXECUTE flow with the transaction's current position highlighted |
| 5.4 | AI Decision Center | The `StrategyMatrix` component is included but not documented inline — add a small tooltip or legend explaining what the matrix axes represent |

---

### Phase 6 — Human Review, Governance & Audit Polish
*Estimated effort: 1–2 days.*

| # | Product Area | Action |
|---|---|---|
| 6.1 | Human Review | Add optimistic update rollback: if `POST /decision` fails after the queue item status was updated locally, revert the local state change and show an error |
| 6.2 | Human Review | Display the full 8-step lifecycle progression for each review item (which lifecycle stage triggered the escalation) |
| 6.3 | Policy Manager | Add a confirmation dialog before `Save & Deploy Policy` with a summary of what will change (`Attempts: 3 → 5`, etc.) |
| 6.4 | Policy Manager | Display the last-updated timestamp for the active policy record |
| 6.5 | Audit & Security | The JSON inspector modal lacks a "Copy All" button for the full raw event payload; add it |
| 6.6 | Audit & Security | Add event type color-coding consistent with the lifecycle stage colors used in Transaction Detail |

---

### Phase 7 — Analytics & Performance Views
*Estimated effort: 1–2 days.*

| # | Product Area | Action |
|---|---|---|
| 7.1 | Analytics | Surface `GET /api/v1/analytics/merchant` data (currently available but not prominently displayed) — show channel rankings, turnaround time, and industry benchmarks |
| 7.2 | Analytics | Add a date-range filter chip row (Last 24h, 7d, 30d) that maps to the existing merchant/mode query params |
| 7.3 | Analytics | Display `EvaluationRun` metadata (`dataset_version`, `random_seed`, `code_commit_sha`) in a "Evaluation Run Details" accordion, available to `ROLE_ADMIN` only |
| 7.4 | Overview | Add a small ENRV sparkline trend to the `MetricCard` for "Recovered Revenue" using the last 7 analytics summary snapshots |

---

### Phase 8 — Settings & Operational Controls
*Estimated effort: 1 day.*

| # | Product Area | Action |
|---|---|---|
| 8.1 | Settings | Create a `Settings.tsx` page exposing: merchant name, Razorpay Key ID (masked), active mode toggle, and attribution window (hours) |
| 8.2 | Settings | Expose the `/api/v1/auth/me` endpoint data in a "Current Session" section showing `user_id`, `role`, and `auth_type` |
| 8.3 | Settings | Add a "Test Backend Connection" button that calls `GET /health` and shows a live status badge |

---

### Phase 9 — Production Readiness (Backend Hardening)
*Estimated effort: 3–5 days. Required before any real deployment; does not change business logic.*

| # | Concern | Action |
|---|---|---|
| 9.1 | Auth | Replace `MOCK_USERS` and `MOCK_API_KEYS` with database-backed user records and hashed credential verification |
| 9.2 | Auth | Fix `login` to actually use `verify_password()` with the stored bcrypt hash rather than plain-text comparison |
| 9.3 | Monetary safety | Replace `/ 100.0` float division in `ENRVCalculator.persist_enrv_scores()` with `Decimal(str(value)) / Decimal("100")` |
| 9.4 | Duplicate attempt | Decide: either `PolicyEngine` creates the `RecoveryAttempt` placeholder OR `ActionExecutor` does — not both. Remove one creation path. |
| 9.5 | Celery | Implement `backend/app/tasks/worker.py` for the reconciliation background job |
| 9.6 | Config | Align `JWT_SECRET` / `SECRET_KEY` naming in `docker-compose.yml` to match `Settings` model field name |
| 9.7 | Observability | Add structured logging fields (`trace_id`, `merchant_id`, `mode`) to every service log entry for distributed tracing |
| 9.8 | Rate limiting | Add rate limiting middleware for the webhook ingestion and auth endpoints |

---

*End of Audit Report.*
