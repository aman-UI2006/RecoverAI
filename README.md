# RecoverAI — AI-Assisted Payment Recovery

[![CI](https://github.com/aman-UI2006/RecoverAI/actions/workflows/ci.yml/badge.svg)](https://github.com/aman-UI2006/RecoverAI/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB.svg)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-API-009688.svg)](https://fastapi.tiangolo.com/)

RecoverAI is a prototype revenue-recovery platform for payment failures. It combines deterministic diagnosis and policy checks with machine-learning estimates and optional LLM recommendations to select and coordinate recovery actions.

> **Scope:** This repository includes a simulation/evaluation workflow and Razorpay test-mode integration. The reported cohort metrics are from synthetic offline simulation, not production merchant results or a guarantee of future recovery.

## What it does

1. **Ingest events** from Razorpay webhooks and application/simulator events.
2. **Diagnose failures** using deterministic rules, an ML classifier, optional Groq LLM fallback, and human-review fallback.
3. **Rank candidate actions** using Expected Net Recovery Value (ENRV).
4. **Apply controls** through merchant capability checks, retry limits, cooldowns, and policy rules.
5. **Execute and verify** permitted actions through the Razorpay adapter and subsequent webhook events.
6. **Measure and audit** outcomes with cohort analytics and a SHA-256-linked audit trail.

AI-generated recommendations are advisory; deterministic policy and capability checks govern execution.

## Architecture

```text
Razorpay / App Events
        |
        v
 Event ingestion + signature validation
        |
        v
 Diagnosis (rules -> ML -> optional LLM -> human review)
        |
        v
 ENRV action ranking
        |
        v
 Capability resolver + deterministic policy engine
        |
        v
 Recovery action executor -> Razorpay test-mode adapter
        |
        v
 Webhook verification -> attribution -> analytics -> audit trail
```

## Technology

| Area | Stack |
|---|---|
| API | Python, FastAPI, Pydantic |
| Data | PostgreSQL, SQLAlchemy 2, Alembic |
| Cache / task processing | Redis, Celery |
| ML | XGBoost, scikit-learn, pandas |
| AI assistance | Groq API (optional) |
| Web dashboard | React 18, TypeScript, Vite, Tailwind CSS |
| Testing / delivery | Pytest, Vitest, Playwright, GitHub Actions, Docker |

## Repository layout

- `backend/app/api/` — versioned API routes and webhook endpoints
- `backend/app/services/` — ingestion, diagnosis, ENRV, execution, attribution, and audit services
- `backend/app/policies/` — deterministic policy engine and rules
- `backend/app/ml/` — feature extraction, classifiers, and model artifacts
- `frontend/` — React dashboard
- `alembic/` — database migrations
- `docs/` — architecture, security, evaluation, and project notes

## Local setup

### Prerequisites
- Python 3.11+
- Node.js 20+
- PostgreSQL 16+
- Redis 7+

### Backend

```bash
git clone https://github.com/aman-UI2006/RecoverAI.git
cd RecoverAI

python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate

python -m pip install --upgrade pip
pip install -r requirements.txt
cp .env.example .env
```

Configure the local database, Redis, and any optional provider credentials in `.env`. Apply migrations and start the API:

```bash
alembic upgrade head
uvicorn backend.app.main:app --reload --port 8000
```

API documentation: http://localhost:8000/docs

### Frontend

In a second terminal:

```bash
cd RecoverAI/frontend
npm install
npm run dev
```

Vite normally serves the dashboard at http://localhost:5173.

### Docker

A Docker Compose definition is included for local multi-service development. Review and override all credentials and exposed ports before using it; its sample defaults are not production secrets or a production deployment configuration.

## Validation

```bash
# Backend tests
python -m pytest backend/tests/

# Frontend tests and production build
cd frontend
npm test
npm run build
```

See [CI runs](https://github.com/aman-UI2006/RecoverAI/actions) for the latest automated workflow result. The [evaluation report](docs/EVALUATION.md) documents the synthetic dataset, cohort methodology, and offline metrics; read its simulation caveats before interpreting any figures.

## Security notes

- Use Razorpay **test-mode** credentials for development.
- Never commit real API keys, webhook secrets, database passwords, or personal data.
- Keep webhook signature verification enabled.
- Review CORS origins, authentication, rate limits, and deployment secrets before exposing an instance publicly.
- Do not treat the prototype as a production payment system without an independent security, reliability, and compliance review.

## Further reading

- [Architecture](docs/ARCHITECTURE.md)
- [Security and safety](docs/SECURITY.md)
- [Failure analysis](docs/FAILURE_ANALYSIS.md)
- [Evaluation methodology](docs/EVALUATION.md)
- [Project status](docs/PROJECT_STATUS.md)

## License

MIT — see [LICENSE](LICENSE).
