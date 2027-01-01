# RecoverAI — Dependency Map

```mermaid
graph TD
    Client[Web Dashboard / Webhook Caller] -->|REST / Webhook| FastAPI[FastAPI Backend]
    FastAPI -->|State Machine & Transactions| DB[(PostgreSQL 13 Tables)]
    FastAPI -->|Async Tasks & Queues| Redis[(Redis / Celery)]
    FastAPI -->|Risk Detection| RiskEngine[RevenueRiskEngine]
    FastAPI -->|Root Cause Diagnosis| DiagnosisEngine[DiagnosisEngine]
    FastAPI -->|ENRV Action Ranking| ActionML[Action-Conditional ML]
    ActionML -->|AI Recommendation| Capability[CapabilityResolver]
    Capability -->|Verified Capabilities| Policy[PolicyEngine]
    Policy -->|Approved Execution| Executor[ActionExecutor]
    Executor -->|POST /v1/payment_links| Razorpay[Razorpay Test Mode API]
    Razorpay -->|payment_link.paid| WebhookHandler[Webhook Ingestion]
    WebhookHandler -->|Verify & Mutate| StateService[StateTransitionService]
    StateService -->|Attribution & Lift| AttributionEngine[Attribution & Measurement]
    FastAPI -->|Append Event| AuditService[AuditTrailService]
    AuditService -->|SHA-256 Hash Chain| DB
```

## Component Interdependencies
1. **Database:** Postgres 16+ serving as single source of truth for 13 relational tables.
2. **State Transition Service:** Centralized gatekeeper for all state mutations using `SELECT ... FOR UPDATE` locking.
3. **AI Air-Gap:** `Diagnosis/ML` outputs recommendation $\rightarrow$ `CapabilityResolver` $\rightarrow$ `PolicyEngine` $\rightarrow$ `ActionExecutor`.
4. **Audit Trail:** Asynchronous & synchronous hash chaining (`GENESIS_HASH = sha256("RECOVERAI-AUDIT-GENESIS-V1")` $\rightarrow$ linked SHA-256 records).
5. **Razorpay Client:** Wrapper for `POST /v1/payment_links` and HMAC SHA-256 webhook validation.
6. **Async Worker:** Celery worker entrypoint at `backend/app/tasks/worker.py` invoking `reconciliation_worker.run_reconciliation_cycle`.
7. **Frontend API Alignment:** Axios client (`frontend/src/services/api.ts`) maps all 9 product areas (including `PolicyManager` → `/api/v1/policies` and `SettingsPage` → `/health` & `/api/v1/auth/me`).
