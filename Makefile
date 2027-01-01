PYTHON ?= python

.PHONY: demo-up demo-seed test test-backend test-frontend e2e

demo-seed:
	$(PYTHON) scripts/seed_demo.py

demo-up: demo-seed
	@echo "Backend:  uvicorn backend.app.main:app --reload --port 8000"
	@echo "Frontend: cd frontend && npm run dev"

test-backend:
	$(PYTHON) -m pytest backend/tests/ -q

test-frontend:
	cd frontend && npx vitest run && npm run build

test: test-backend test-frontend

e2e:
	.\node_modules\.bin\playwright.cmd test --reporter=list
