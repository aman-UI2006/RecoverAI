# RecoverAI

<p align="center">
  <strong>AI-assisted payment failure diagnosis and revenue recovery</strong><br/>
  <em>Detect the failure. Understand the cause. Choose a safe action. Verify the outcome.</em>
</p>

<p align="center">
  <a href="https://github.com/aman-UI2006/RecoverAI/actions/workflows/ci.yml"><img src="https://github.com/aman-UI2006/RecoverAI/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/Python-3.11%2B-3776AB.svg" alt="Python 3.11+">
  <img src="https://img.shields.io/badge/FastAPI-Backend-009688.svg" alt="FastAPI">
  <img src="https://img.shields.io/badge/React-18-61DAFB.svg" alt="React 18">
  <img src="https://img.shields.io/badge/Mode-SIMULATION%20%7C%20REAL_TEST-7C3AED.svg" alt="Simulation and real test modes">
</p>

RecoverAI is a payment-failure recovery prototype built for the **Razorpay AI Buildathon — Track 03: AI Revenue Recovery**. It combines deterministic business rules, machine-learning estimates and advisory LLM reasoning to help select appropriate recovery actions, while keeping execution behind explicit capability, policy and verification controls.

> [!IMPORTANT]
> RecoverAI is a prototype, not a production payment processor. **SIMULATION** uses synthetic data and does not move money. **REAL_TEST** uses Razorpay Test Mode and does not represent live customer payments or real revenue. A created Payment Link is not recovered revenue: recovery is counted only after a successful payment is verified and validly attributed.

## Contents

- [Problem and approach](#problem-and-approach)
- [How RecoverAI works](#how-recoverai-works)
- [System architecture](#system-architecture)
- [Safety and reliability](#safety-and-reliability)
- [Operating modes](#operating-modes)
- [Technology stack](#technology-stack)
- [Repository structure](#repository-structure)
- [Run locally](#run-locally)
- [Tests and quality checks](#tests-and-quality-checks)
- [Evaluation results](#evaluation-results)
- [Configuration and security](#configuration-and-security)
- [Documentation](#documentation)
- [Roadmap and limitations](#roadmap-and-limitations)
- [License](#license)

## Problem and approach

A failed payment is not always the same problem. A temporary bank or network issue, an authentication requirement, an expired payment instrument and a customer abandoning checkout may require different responses. Repeating the same action for every failure can waste attempts and create a poor customer experience.

RecoverAI evaluates the available context, diagnoses the likely failure reason, estimates the value of candidate actions and checks whether an action is permitted before execution.

### Core capabilities

- **Event ingestion:** Accepts Razorpay webhook events and application/simulator events.
- **Failure diagnosis:** Uses deterministic rules, an ML classifier, an optional Groq LLM fallback and human-review fallback.
- **Action ranking:** Uses action-conditional recovery estimates and Expected Net Recovery Value (ENRV).
- **Guarded decisions:** Checks merchant capabilities and deterministic policy constraints before execution.
- **Recovery execution:** Routes permitted test-mode actions through a dedicated Razorpay adapter.
- **Outcome verification:** Processes subsequent payment events instead of treating an API response or Payment Link creation as a successful recovery.
- **Attribution and measurement:** Separates verified payment outcomes from attribution and cohort-level measurement.
- **Auditability:** Records lifecycle events in a SHA-256 hash-chained, tamper-evident audit trail.

## How RecoverAI works

The business workflow follows:

**DETECT → DIAGNOSE → DECIDE → EXECUTE → VERIFY → ATTRIBUTE → MEASURE → AUDIT**

| Stage | What happens | Main responsibility |
|---|---|---|
| **1. Detect** | Receive, authenticate where applicable, normalize and deduplicate an incoming event. | Event ingestion |
| **2. Diagnose** | Identify the likely root cause using the configured diagnosis cascade. | Diagnosis engine |
| **3. Decide** | Estimate recovery probability for candidate actions and rank them by ENRV; the LLM may provide an advisory recommendation. | ML / ENRV / AI recommender |
| **4. Execute gates** | Resolve merchant capabilities and apply deterministic policy rules before dispatch. | Capability resolver / policy engine |
| **5. Execute** | Dispatch an approved action through the action executor and external adapter. | Action executor / Razorpay adapter |
| **6. Verify** | Confirm the external outcome from authoritative payment events. | Result processing |
| **7. Attribute** | Determine whether a verified payment is attributable to an intervention, natural recovery or neither. | Attribution engine |
| **8. Measure and audit** | Calculate cohort-level outcomes and preserve a traceable event history. | Measurement / audit services |

### Architecture at a glance

```mermaid
flowchart TD
    A["Razorpay webhook / App event / Simulator"] --> B["FastAPI event endpoints"]
    B --> C["Authenticate webhook and validate payload"]
    C --> D["Normalize event + idempotent persistence"]
    D --> E["DETECT: Revenue risk assessment"]
    E --> F["DIAGNOSE: Rules → ML → optional LLM → human review"]
    F --> G["DECIDE: Action-conditional probability + ENRV ranking"]
    G --> H["Structured AI recommendation (advisory only)"]
    H --> I["Capability Resolver"]
    I --> J["Deterministic Policy Engine"]
    J --> K["Action Executor + logical operation key"]
    K --> L["Razorpay adapter (Test Mode in REAL_TEST)"]
    L --> M["Payment event / result processing"]
    M --> N["VERIFY: Confirm payment outcome"]
    N --> O["ATTRIBUTE: Direct / window / natural / unattributed"]
    O --> P["MEASURE: Treatment and control analysis"]
    D --> Q["Audit trail"]
    E --> Q
    F --> Q
    G --> Q
    J --> Q
    K --> Q
    N --> Q
    O --> Q
    P --> Q
```

The implementation is a **modular monolith**: components are separated by service boundaries but run within the application rather than being presented as independently deployed microservices.

## Safety and reliability

Payment-related systems must treat correctness and safe failure as first-class requirements.

### AI is advisory, not an execution authority

The LLM does not call Razorpay, create Payment Links, move money, mutate authoritative payment state or bypass controls. Its structured output is validated and checked against eligible candidate actions. The recommendation then passes through the capability resolver and deterministic policy engine before the action executor can act.

```text
LLM recommendation
       |
       v
Structured schema validation
       |
       v
Candidate action validation
       |
       v
Capability resolver
       |
       v
Deterministic policy engine
       |
       v
Action executor
       |
       v
Razorpay adapter
```

### Financial invariants

| Invariant | Enforcement Mechanism | Primary Source File(s) | Verification Test(s) |
|---|---|---|---|
| **Idempotency Key** | Logical operation key (`merchant_id:tx_id:cycle:action`), `idempotency_key`, and `razorpay_event_id` uniqueness guards | [action_executor.py](backend/app/services/action_executor.py), [event_ingestion.py](backend/app/services/event_ingestion.py), [001_initial_schema.py](alembic/versions/001_initial_schema.py) | [test_action_executor.py](backend/tests/test_action_executor.py), [test_event_deduplication.py](backend/tests/test_event_deduplication.py), [test_database_integration.py](backend/tests/integration/test_database_integration.py) |
| **No Float Money (`Decimal`)** | Authoritative monetary values use `Decimal`/`Numeric(12,2)` or integer minor units (paise) | [enrv_calculator.py](backend/app/services/enrv_calculator.py), [razorpay_adapter.py](backend/app/integrations/razorpay_adapter.py), [measurement_engine.py](backend/app/services/measurement_engine.py), [domain.py](backend/app/models/domain.py) | [test_enrv_calculator.py](backend/tests/test_enrv_calculator.py), [test_enrv.py](backend/tests/unit/test_enrv.py), [test_measurement_engine.py](backend/tests/test_measurement_engine.py) |
| **Payment Link ≠ Settled** | Link creation enters `EXECUTING`; recovery settles only on verified `payment_link.paid` webhook + attribution | [action_executor.py](backend/app/services/action_executor.py), [result_processor.py](backend/app/services/result_processor.py), [attribution_engine.py](backend/app/services/attribution_engine.py) | [test_result_processor.py](backend/tests/test_result_processor.py), [test_live_webhook_endpoint.py](backend/tests/test_live_webhook_endpoint.py), [recovered_flow.spec.ts](frontend/e2e/recovered_flow.spec.ts) |
| **Attribution Rules** | Deterministic 4-tier hierarchy: `DIRECT_REFERENCE` → `WINDOW_MATCH` → `NATURAL_RECOVERY` → `UNATTRIBUTED` | [attribution_engine.py](backend/app/services/attribution_engine.py) | [test_attribution_engine.py](backend/tests/test_attribution_engine.py) |
| **Control vs. Treatment Lift** | Cohort-separated `Decimal` recovery rate, incremental lift, and refund-adjusted net revenue | [measurement_engine.py](backend/app/services/measurement_engine.py), [analytics.py](backend/app/schemas/analytics.py) | [test_measurement_engine.py](backend/tests/test_measurement_engine.py) |
| **Tamper-Evident SHA-256 Audit** | Row-locked (`FOR UPDATE`) canonical JSON SHA-256 hash chain anchored at `sha256("RECOVERAI-AUDIT-GENESIS-V1")` | [audit_trail_service.py](backend/app/services/audit_trail_service.py), [canonical_json.py](backend/app/core/canonical_json.py), [state_transition_service.py](backend/app/services/state_transition_service.py) | [test_audit_trail.py](backend/tests/test_audit_trail.py), [test_audit_hash.py](backend/tests/unit/test_audit_hash.py) |

### Important engineering controls

| Concern | Design control |
|---|---|
| Webhook authenticity | HMAC-SHA256 verification over the raw request body and constant-time signature comparison. |
| Duplicate delivery | Event-level idempotency with database uniqueness enforcement. |
| Duplicate business actions | A logical operation key and database uniqueness protection for action execution. |
| Concurrent state updates | Centralized state-transition service and PostgreSQL row locking. |
| State correctness | Transaction lifecycle, payment state, execution state and attribution state are kept separate. |
| Unknown external outcome | Route to reconciliation; do not blindly create another financial action after an ambiguous timeout. |
| Monetary correctness | Use decimal/numeric or integer minor-unit representations for authoritative money calculations; do not use floating point. |
| AI safety | Structured validation, candidate-action checks, capability checks and deterministic policy gates. |
| Audit integrity | SHA-256 hash chaining provides tamper evidence; it is not a claim of absolute immutability. |
| Attribution correctness | Payment success alone does not prove that RecoverAI caused the recovery. |

## Operating modes

The two modes serve different purposes and must not be conflated.

| | `SIMULATION` | `REAL_TEST` |
|---|---|---|
| Purpose | Evaluate strategies on synthetic records. | Validate the integration workflow using Razorpay Test Mode. |
| Input | Synthetic transaction dataset and simulator events. | Controlled test failure and Razorpay test-mode events. |
| External payment API | No real gateway action. | Test-mode Payment Link integration. |
| Payment outcome | Simulated outcome. | Verified test payment event. |
| Money | No real money. | No real money; test environment only. |
| Valid claim | Synthetic evaluation result. | Test integration behavior verified in Test Mode. |

**REAL_TEST lifecycle:** controlled test failure → event detection → diagnosis → action decision → capability and policy checks → Test Mode Payment Link → test payment → `payment_link.paid` webhook → verification → attribution → measurement → audit.

**SIMULATION:** the evaluation workflow uses 50,000 synthetic transaction records. These records and their outcomes are not live merchant transactions.

## Technology stack

| Layer | Technology | Role |
|---|---|---|
| Backend API | Python, FastAPI, Pydantic | HTTP endpoints, request schemas and validation |
| Persistence | PostgreSQL, SQLAlchemy 2, Alembic | Relational data, transactions and schema migrations |
| Cache / task infrastructure | Redis, Celery | Caching and background-task infrastructure |
| Machine learning | XGBoost, scikit-learn, pandas, NumPy | Diagnosis and action-conditional recovery estimates |
| LLM integration | Groq API | Optional structured advisory reasoning |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS | Recovery dashboard |
| Backend tests | Pytest, pytest-asyncio | Unit and integration tests |
| Frontend tests | Vitest | Component and frontend tests |
| CI | GitHub Actions | Automated backend tests and frontend build/tests |
| Local infrastructure | Docker / Docker Compose | Local service environment |

## Repository structure

```text
RecoverAI/
├── backend/
│   ├── app/
│   │   ├── api/          # API and webhook routes
│   │   ├── ai/           # Structured LLM recommendation layer
│   │   ├── ml/           # Feature extraction and ML models
│   │   ├── policies/     # Deterministic policy rules
│   │   ├── schemas/      # Pydantic request/response schemas
│   │   └── services/     # Ingestion, diagnosis, execution, attribution, audit
│   └── tests/            # Backend test suite
├── frontend/             # React + TypeScript dashboard
├── alembic/              # Database migrations
├── data/                 # Synthetic evaluation datasets (where present)
├── docs/                 # Architecture, evaluation, security and project records
├── scripts/              # Data generation / model training utilities
├── .env.example          # Environment variable template
├── alembic.ini
├── requirements.txt      # Python dependencies
└── README.md
```

## Run locally

### Prerequisites

- Python 3.11 or newer
- Node.js 20 or newer and npm
- PostgreSQL 16
- Redis 7
- Git

### 1. Clone the repository

```bash
git clone https://github.com/aman-UI2006/RecoverAI.git
cd RecoverAI
```

### 2. Configure the Python environment

**Windows PowerShell:**

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
Copy-Item .env.example .env
```

**macOS / Linux:**

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
cp .env.example .env
```

### 3. Configure environment variables

Edit `.env` and set values for your local PostgreSQL and Redis instances. For integration testing, use **Razorpay Test Mode** credentials and the matching webhook secret. Groq credentials are needed only for LLM-backed paths; deterministic paths should remain available without an LLM key where supported.

Do not commit `.env` or real credentials.

### 4. Prepare the database and start the API

Ensure PostgreSQL and Redis are running, then apply migrations (or seed local demo fixtures with `make demo-up` / `python scripts/seed_demo.py`):

```bash
alembic upgrade head
python scripts/seed_demo.py
uvicorn backend.app.main:app --reload --port 8000
```

The API's interactive documentation is available at:

- Swagger UI: http://localhost:8000/docs
- OpenAPI schema: http://localhost:8000/openapi.json

### 5. Start the frontend

Open a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Vite prints the local dashboard URL in the terminal (commonly http://localhost:5173).

### Docker

A Docker Compose configuration is included for local development. Inspect the compose file and override sample credentials, ports and environment values before starting services. The included configuration is not a production deployment recipe.

## Tests and quality checks

Run the checks from the repository root unless noted otherwise.

### Backend

```bash
python -m pytest backend/tests/ -v
```

### Frontend

```bash
cd frontend
npm ci
npm test
npm run build
```

### Continuous integration

The GitHub Actions workflow runs the backend Pytest suite against PostgreSQL and Redis services, then runs frontend Vitest tests and a production build.

[View the latest GitHub Actions runs](https://github.com/aman-UI2006/RecoverAI/actions).

Test counts and CI status can change as the code evolves. Use the live workflow result rather than relying on a static count in this README.

## Evaluation results

The project evaluation report documents a deterministic experiment over **50,000 synthetic transactions**.

| Metric | Reported result |
|---|---:|
| Treatment recovery rate | 68.42% |
| Control recovery rate | 22.10% |
| Difference | +46.32 percentage points |
| Action-conditional model ROC-AUC | 0.7934 |
| Action-conditional model Brier score | 0.1595 |
| Reported model inference latency | 1.866 ms |

> [!WARNING]
> These are **offline synthetic simulation and model-evaluation results**, not measured production outcomes, live merchant results or guaranteed performance. The treatment/control difference is an observed simulation result; it should not be represented as proven causal impact in real-world deployments. See the evaluation report for dataset construction, split methodology, metric definitions and limitations.

## Configuration and security

- Keep `.env` out of version control. Use `.env.example` only as a template.
- Use Razorpay Test Mode credentials for development and controlled integration tests.
- Keep webhook signature verification enabled. Verify the signature against the exact raw request bytes.
- Keep secrets server-side; never expose Razorpay or Groq credentials in frontend code.
- Restrict CORS origins, authenticate API access and enforce merchant/tenant authorization before exposing the service.
- Do not retry an ambiguous external financial operation by creating a new operation. Reconcile the external state first.
- Review logging, retention, rate limits, backups, monitoring and incident response before any production deployment.
- A prototype repository and passing automated tests are not a substitute for an independent security, reliability, legal and compliance review.

## Documentation

| Document | What it covers |
|---|---|
| [System architecture](docs/ARCHITECTURE.md) | Components, lifecycle pipeline, state and operating modes |
| [Security and safety](docs/SECURITY.md) | Webhook verification, AI boundary, policy controls and data protection |
| [Evaluation report](docs/EVALUATION.md) | Synthetic dataset, cohort methodology and model metrics |
| [Model card](docs/MODEL_CARD.md) | 50k synthetic split, offline test metrics and `SIMULATION`-only scope |
| [Failure analysis](docs/FAILURE_ANALYSIS.md) | Failure scenarios and resilience considerations |
| [Project contract](docs/PROJECT_CONTRACT.md) | Frozen architecture commitments and safety invariants |
| [Project status](docs/PROJECT_STATUS.md) | Verified implementation status and milestone record |
| [Decision log](docs/DECISION_LOG.md) | Recorded architecture and engineering decisions |
| [Error log](docs/ERROR_LOG.md) | Known implementation issues and resolutions |
| [Dependency map](docs/DEPENDENCY_MAP.md) | Component relationships |

## Roadmap and limitations

RecoverAI is a buildathon prototype with a documented end-to-end design and test-mode integration. Before treating it as a production service, the system would need further operational hardening, including deployment-specific security review, observability and alerting, backup/restore drills, load and resilience testing, reconciliation operations, and compliance review.

The architecture and safety constraints are intentionally documented. Changes to the frozen project flow or core technology decisions should be reviewed rather than silently introduced.

## License

This project is licensed under the [MIT License](LICENSE).
