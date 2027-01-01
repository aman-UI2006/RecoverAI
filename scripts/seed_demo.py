"""
RecoverAI - Deterministic Demo & E2E Seeding Utility

1. Applies Alembic database migrations (`alembic upgrade head`).
2. Seeds isolated SIMULATION and REAL_TEST fixtures using the frozen
   RecoverAI services (never bypassing StateTransitionService or PolicyEngine).
3. Demonstrates:
   - End-to-end E2E fixture (`pay_e2e_closed_loop_101`) ready in EXECUTING state
   - Recovered SIMULATION fixture (`tx_demo_sim_recovered`) with DIRECT_REFERENCE attribution
   - Duplicate `X-Razorpay-Event-Id` webhook replay protection (`DUPLICATE_SKIPPED`)
   - Ambiguous/timeout `UNKNOWN` reconciliation fixture (`tx_demo_sim_unknown`)
   - Escalated high-value human review fixture (`tx_demo_sim_escalated`)
   - Isolated REAL_TEST sandbox fixture (`tx_demo_real_executing`) under `m_real_2f9b3a`

Usage:
  python scripts/seed_demo.py              # Migrate + seed full demo suite
  python scripts/seed_demo.py --e2e-only   # Seed deterministic E2E transaction only
"""

import argparse
import asyncio
import hashlib
import hmac
import json
import logging
import sys
import time
from decimal import Decimal
from pathlib import Path
from typing import Dict, Any, Optional

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.pool import NullPool

from backend.app.core.config import settings
from backend.app.models.domain import (
    AuditEvent,
    Customer,
    DecisionContext,
    Diagnosis,
    Event,
    HumanReview,
    Merchant,
    Policy,
    RecoveryActionScore,
    RecoveryAttempt,
    RecoveryAttribution,
    Transaction,
)
from backend.app.schemas.diagnosis import DiagnosisRequest
from backend.app.schemas.enrv import CandidateActionInput, ENRVCalculationRequest
from backend.app.schemas.executor import ActionExecutionRequest
from backend.app.services.action_executor import ActionExecutor
from backend.app.services.attribution_engine import AttributionEngine
from backend.app.services.capability_resolver import CapabilityResolver
from backend.app.services.diagnosis_engine import DiagnosisEngine
from backend.app.services.enrv_calculator import ENRVCalculator
from backend.app.services.event_ingestion import EventIngestionService
from backend.app.services.human_review_service import HumanReviewService
from backend.app.services.result_processor import ResultProcessor
from backend.app.services.revenue_risk_engine import RevenueRiskEngine
from backend.app.services.state_transition_service import StateTransitionService
from backend.app.policies.policy_engine import PolicyEngine

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("seed_demo")

# Ensure AttributionEngine hook is registered with ResultProcessor
ResultProcessor.register_attribution_hook(AttributionEngine.result_processor_hook_handler)


class _DeterministicLinkDelegate:
    """Deterministic adapter delegate producing sandbox/demo payment link metadata without network calls."""

    def __init__(self, payment_link_id: str, reference_id: str, short_url: str):
        self.payment_link_id = payment_link_id
        self.reference_id = reference_id
        self.short_url = short_url

    async def execute_action(self, transaction: Transaction, request: ActionExecutionRequest) -> Dict[str, Any]:
        return {
            "success": True,
            "execution_status": "SUCCESS",
            "external_resource_id": self.payment_link_id,
            "razorpay_payment_link_id": self.payment_link_id,
            "razorpay_reference_id": self.reference_id,
            "short_url": self.short_url,
        }


class _TimeoutDelegate:
    """Simulates an external gateway timeout so ActionExecutor persists UNKNOWN execution_status."""

    async def execute_action(self, transaction: Transaction, request: ActionExecutionRequest) -> Dict[str, Any]:
        raise TimeoutError("Simulated Razorpay gateway read timeout during payment link creation")


def run_alembic_migrations() -> None:
    """Apply Alembic migrations up to head."""
    from alembic.config import Config
    from alembic import command

    logger.info("Running Alembic migrations (`alembic upgrade head`)...")
    alembic_cfg = Config("alembic.ini")
    sync_url = settings.DATABASE_URL.replace("postgresql+asyncpg://", "postgresql://")
    alembic_cfg.set_main_option("sqlalchemy.url", sync_url)
    command.upgrade(alembic_cfg, "head")
    logger.info("Alembic migrations up to date.")


async def _ensure_base_entities(session: AsyncSession) -> None:
    """Ensure simulation & real-test merchants, customers, and default policy exist."""
    merchants = [
        ("m_alpha_123", "Alpha E-Commerce Merchant", "alpha@recoverai.demo", "E-commerce"),
        ("m_real_2f9b3a", "RecoverAI Sandbox Merchant (REAL_TEST)", "sandbox@recoverai.demo", "SaaS"),
    ]
    for m_id, name, email, industry in merchants:
        existing = (await session.execute(select(Merchant).where(Merchant.id == m_id))).scalar_one_or_none()
        if not existing:
            session.add(Merchant(id=m_id, name=name, email=email, industry=industry))

    customers = [
        ("cust_e2e_101", "m_alpha_123", "e2e_customer@example.com", "E2E Demo Customer"),
        ("cust_demo_sim_01", "m_alpha_123", "sim_customer@example.com", "Simulation Customer"),
        ("cust_demo_real_01", "m_real_2f9b3a", "sandbox_customer@example.com", "Sandbox Test Customer"),
    ]
    for c_id, m_id, email, name in customers:
        existing = (await session.execute(select(Customer).where(Customer.id == c_id))).scalar_one_or_none()
        if not existing:
            session.add(Customer(id=c_id, merchant_id=m_id, email=email, name=name))

    pol = (
        await session.execute(
            select(Policy).where(Policy.policy_version == "v1.0", Policy.merchant_id.is_(None))
        )
    ).scalar_one_or_none()
    if not pol:
        session.add(
            Policy(
                id="pol_default_v1",
                merchant_id=None,
                policy_version="v1.0",
                max_recovery_attempts=3,
                max_auto_action_amount=Decimal("50000.00"),
                min_recovery_probability=0.15,
                cooldown_hours=24,
                is_active=True,
            )
        )
    await session.commit()


async def _cleanup_transactions(session: AsyncSession, tx_ids: list[str], event_ids: Optional[list[str]] = None) -> None:
    """Delete prior seeded rows for given transaction IDs in FK-safe order."""
    if not tx_ids:
        return
    await session.execute(delete(AuditEvent).where(AuditEvent.transaction_id.in_(tx_ids)))
    await session.execute(delete(RecoveryAttribution).where(RecoveryAttribution.transaction_id.in_(tx_ids)))
    await session.execute(delete(RecoveryAttempt).where(RecoveryAttempt.transaction_id.in_(tx_ids)))
    await session.execute(delete(RecoveryActionScore).where(RecoveryActionScore.transaction_id.in_(tx_ids)))
    await session.execute(delete(DecisionContext).where(DecisionContext.transaction_id.in_(tx_ids)))
    await session.execute(delete(Diagnosis).where(Diagnosis.transaction_id.in_(tx_ids)))
    await session.execute(delete(HumanReview).where(HumanReview.transaction_id.in_(tx_ids)))
    await session.execute(delete(Event).where(Event.transaction_id.in_(tx_ids)))
    if event_ids:
        await session.execute(delete(Event).where(Event.razorpay_event_id.in_(event_ids)))
    await session.execute(delete(Transaction).where(Transaction.id.in_(tx_ids)))
    await session.commit()


async def _advance_to_approved(
    session: AsyncSession,
    *,
    tx_id: str,
    merchant_id: str,
    customer_id: str,
    amount_rupees: Decimal,
    scenario_type: str,
    mode: str,
    failure_code: str,
) -> tuple[Transaction, DecisionContext, Any]:
    """Create a transaction and walk it cleanly through CREATED -> AT_RISK -> DIAGNOSED -> DECIDE -> POLICY."""
    amount_paise = int(amount_rupees * 100)
    tx = Transaction(
        id=tx_id,
        merchant_id=merchant_id,
        customer_id=customer_id,
        amount=amount_rupees,
        currency="INR",
        status="CREATED",
        scenario_type=scenario_type,
        mode=mode,
    )
    session.add(tx)
    await session.commit()

    await RevenueRiskEngine.assess_and_transition(
        session=session,
        transaction_id=tx_id,
        scenario_type=scenario_type,
        amount_in_paise=amount_paise,
        currency="INR",
        merchant_id=merchant_id,
    )

    await DiagnosisEngine.diagnose_and_transition(
        session=session,
        request=DiagnosisRequest(
            transaction_id=tx_id,
            merchant_id=merchant_id,
            failure_code=failure_code,
        ),
    )

    enrv_resp = ENRVCalculator.calculate_enrv(
        ENRVCalculationRequest(
            transaction_id=tx_id,
            merchant_id=merchant_id,
            amount_in_paise=amount_paise,
            candidate_actions=[
                CandidateActionInput(action_type="PAYMENT_LINK", predicted_recovery_probability=0.78),
                CandidateActionInput(action_type="RECOVERY_MESSAGE", predicted_recovery_probability=0.52),
                CandidateActionInput(action_type="NO_ACTION", predicted_recovery_probability=0.12),
            ],
        )
    )
    decision_ctx = await ENRVCalculator.persist_enrv_scores(
        session=session,
        transaction_id=tx_id,
        enrv_response=enrv_resp,
        merchant_id=merchant_id,
    )

    await StateTransitionService.transition(
        session=session,
        transaction_id=tx_id,
        target_state="INTERVENTION_SELECTED",
        actor="AI_RECOMMENDER",
        reason="Selected highest-ENRV candidate action PAYMENT_LINK",
        details={
            "recommended_action": "PAYMENT_LINK",
            "rationale_text": "PAYMENT_LINK maximizes expected net recovery value while remaining executable.",
            "confidence_score": 0.88,
        },
    )

    cap_res = CapabilityResolver().resolve_action_capability("PAYMENT_LINK", mode=mode)
    policy_res, tx_after_policy = await PolicyEngine().evaluate_and_transition(
        session=session,
        transaction_id=tx_id,
        capability_result=cap_res,
        merchant_id=merchant_id,
        candidate_probability=0.78,
    )
    return tx_after_policy, decision_ctx, policy_res


async def seed_e2e_fixture(session: AsyncSession) -> None:
    """Seed deterministic transaction `pay_e2e_closed_loop_101` in EXECUTING state for Playwright E2E."""
    tx_id = "pay_e2e_closed_loop_101"
    plink_id = "plink_e2e_closed_loop_101"
    await _cleanup_transactions(session, [tx_id])

    _, decision_ctx, _ = await _advance_to_approved(
        session,
        tx_id=tx_id,
        merchant_id="m_alpha_123",
        customer_id="cust_e2e_101",
        amount_rupees=Decimal("1500.00"),
        scenario_type="PAYMENT_FAILURE",
        mode="SIMULATION",
        failure_code="BAD_REQUEST_PAYMENT_INSUFFICIENT_FUNDS",
    )

    await ActionExecutor.execute(
        session=session,
        request=ActionExecutionRequest(
            transaction_id=tx_id,
            merchant_id="m_alpha_123",
            action_type="PAYMENT_LINK",
            decision_context_id=decision_ctx.id,
        ),
        adapter_delegate=_DeterministicLinkDelegate(
            payment_link_id=plink_id,
            reference_id="RAI-e2e101-1",
            short_url="https://rzp.io/i/e2e_demo_101",
        ),
    )
    logger.info(f"[SEEDED E2E] {tx_id} -> EXECUTING (link={plink_id})")


async def seed_full_demo_fixtures(session: AsyncSession) -> None:
    """Seed isolated SIMULATION & REAL_TEST fixtures, duplicate replay example, and UNKNOWN timeout example."""
    demo_ids = [
        "tx_demo_sim_recovered",
        "tx_demo_sim_unknown",
        "tx_demo_sim_escalated",
        "tx_demo_real_executing",
    ]
    demo_events = ["evt_demo_replay_001"]
    await _cleanup_transactions(session, demo_ids, event_ids=demo_events)

    # 1. SIMULATION Recovered + Duplicate Webhook Replay Example
    _, ctx_rec, _ = await _advance_to_approved(
        session,
        tx_id="tx_demo_sim_recovered",
        merchant_id="m_alpha_123",
        customer_id="cust_demo_sim_01",
        amount_rupees=Decimal("2400.00"),
        scenario_type="PAYMENT_FAILURE",
        mode="SIMULATION",
        failure_code="BAD_REQUEST_PAYMENT_OTP_VALIDATION_FAILED",
    )
    await ActionExecutor.execute(
        session=session,
        request=ActionExecutionRequest(
            transaction_id="tx_demo_sim_recovered",
            merchant_id="m_alpha_123",
            action_type="PAYMENT_LINK",
            decision_context_id=ctx_rec.id,
        ),
        adapter_delegate=_DeterministicLinkDelegate(
            payment_link_id="plink_demo_sim_rec_01",
            reference_id="RAI-demosim1-1",
            short_url="https://rzp.io/i/demo_sim_rec_01",
        ),
    )

    paid_payload = {
        "entity": "event",
        "account_id": "m_alpha_123",
        "event": "payment_link.paid",
        "payload": {
            "payment_link": {
                "entity": {
                    "id": "plink_demo_sim_rec_01",
                    "reference_id": "RAI-demosim1-1",
                    "status": "paid",
                    "amount_paid": 240000,
                    "notes": {"merchant_id": "m_alpha_123"},
                }
            },
            "payment": {
                "entity": {
                    "id": "pay_demo_sim_captured_01",
                    "amount": 240000,
                    "currency": "INR",
                    "status": "captured",
                    "notes": {"merchant_id": "m_alpha_123"},
                }
            },
        },
        "created_at": int(time.time()),
    }
    raw_bytes = json.dumps(paid_payload).encode("utf-8")
    sig = hmac.new(settings.RAZORPAY_WEBHOOK_SECRET.encode("utf-8"), raw_bytes, hashlib.sha256).hexdigest()

    evt1, dup1 = await EventIngestionService.ingest_razorpay_webhook(
        session=session,
        raw_body=raw_bytes,
        signature_header=sig,
        razorpay_event_id="evt_demo_replay_001",
    )
    if not dup1:
        await ResultProcessor.process_event(session=session, event=evt1)

    _, dup2 = await EventIngestionService.ingest_razorpay_webhook(
        session=session,
        raw_body=raw_bytes,
        signature_header=sig,
        razorpay_event_id="evt_demo_replay_001",
    )
    logger.info(
        f"[SEEDED SIM RECOVERED] tx_demo_sim_recovered -> RECOVERED | "
        f"Webhook replay check: first_dup={dup1}, second_dup={dup2} (DUPLICATE_SKIPPED)"
    )

    # 2. SIMULATION Ambiguous / Timeout UNKNOWN Reconciliation Example
    _, ctx_unk, _ = await _advance_to_approved(
        session,
        tx_id="tx_demo_sim_unknown",
        merchant_id="m_alpha_123",
        customer_id="cust_demo_sim_01",
        amount_rupees=Decimal("3200.00"),
        scenario_type="CHECKOUT_ABANDONMENT",
        mode="SIMULATION",
        failure_code="BAD_REQUEST_PAYMENT_TIMED_OUT",
    )
    # Use mode_override='REAL_TEST' with timeout delegate OR execute and confirm UNKNOWN attempt
    exec_unk = await ActionExecutor.execute(
        session=session,
        request=ActionExecutionRequest(
            transaction_id="tx_demo_sim_unknown",
            merchant_id="m_alpha_123",
            action_type="PAYMENT_LINK",
            decision_context_id=ctx_unk.id,
            mode_override="REAL_TEST",
        ),
        adapter_delegate=_TimeoutDelegate(),
    )
    logger.info(
        f"[SEEDED UNKNOWN] tx_demo_sim_unknown -> attempt execution_status={exec_unk.execution_status} "
        "(Reconciliation queue ready)"
    )

    # 3. SIMULATION Escalated High-Value Human Review Example (amount > 50,000 cap)
    _, _, policy_esc = await _advance_to_approved(
        session,
        tx_id="tx_demo_sim_escalated",
        merchant_id="m_alpha_123",
        customer_id="cust_demo_sim_01",
        amount_rupees=Decimal("75000.00"),
        scenario_type="OVERDUE_RECEIVABLE",
        mode="SIMULATION",
        failure_code="BAD_REQUEST_PAYMENT_DECLINED_BY_BANK",
    )
    await HumanReviewService.escalate_transaction(
        session=session,
        transaction_id="tx_demo_sim_escalated",
        reason=policy_esc.rejection_reason or "HIGH_VALUE_AMOUNT_CAP_EXCEEDED",
        merchant_id="m_alpha_123",
    )
    logger.info("[SEEDED ESCALATED] tx_demo_sim_escalated -> ESCALATED (Human Review Queue ready)")

    # 4. Isolated REAL_TEST Sandbox Fixture (m_real_2f9b3a)
    _, ctx_real, _ = await _advance_to_approved(
        session,
        tx_id="tx_demo_real_executing",
        merchant_id="m_real_2f9b3a",
        customer_id="cust_demo_real_01",
        amount_rupees=Decimal("100.00"),
        scenario_type="PAYMENT_FAILURE",
        mode="REAL_TEST",
        failure_code="BAD_REQUEST_PAYMENT_TIMED_OUT",
    )
    await ActionExecutor.execute(
        session=session,
        request=ActionExecutionRequest(
            transaction_id="tx_demo_real_executing",
            merchant_id="m_real_2f9b3a",
            action_type="PAYMENT_LINK",
            decision_context_id=ctx_real.id,
        ),
        adapter_delegate=_DeterministicLinkDelegate(
            payment_link_id="plink_demo_real_001",
            reference_id="RAI-demoreal1-1",
            short_url="https://rzp.io/i/demo_real_001",
        ),
    )
    logger.info("[SEEDED REAL_TEST] tx_demo_real_executing -> EXECUTING (merchant=m_real_2f9b3a)")


async def async_main(e2e_only: bool) -> None:
    engine = create_async_engine(settings.DATABASE_URL, poolclass=NullPool)
    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    try:
        async with session_factory() as session:
            await _ensure_base_entities(session)
            await seed_e2e_fixture(session)
            if not e2e_only:
                await seed_full_demo_fixtures(session)
    finally:
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed deterministic RecoverAI E2E and local demo fixtures.")
    parser.add_argument("--e2e-only", action="store_true", help="Seed only the Playwright E2E transaction.")
    parser.add_argument("--skip-migrations", action="store_true", help="Skip alembic upgrade head.")
    args = parser.parse_args()

    if not args.e2e_only and not args.skip_migrations:
        run_alembic_migrations()

    asyncio.run(async_main(e2e_only=args.e2e_only))

    if not args.e2e_only:
        print("\n=== RecoverAI Local Demo Ready ===")
        print("1. Start Backend:  uvicorn backend.app.main:app --reload --port 8000")
        print("2. Start Frontend: cd frontend && npm run dev")
        print("3. Open Dashboard: http://localhost:3000")


if __name__ == "__main__":
    main()
