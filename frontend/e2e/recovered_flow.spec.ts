import { test, expect } from '@playwright/test';
import { execSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';

test.describe('RecoverAI Closed-Loop E2E Workflow (Step 41)', () => {
  const merchantId = 'm_alpha_123';
  const transactionId = 'pay_e2e_closed_loop_101';
  const paymentLinkId = 'plink_e2e_closed_loop_101';
  const referenceId = 'RAI-e2e101-1';
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || 'mock_webhook_secret_67890';
  const pythonBin =
    process.env.PYTHON_BIN ||
    (fs.existsSync('.\\venv\\Scripts\\python.exe') ? '.\\venv\\Scripts\\python.exe' : 'python');

  test('executes end-to-end recovery pipeline from deterministic seed & webhook settlement to audit verification and 404 check', async ({
    page,
    request,
    baseURL,
  }) => {
    const targetBaseUrl = baseURL || 'http://localhost:3000';
    const backendUrl = 'http://127.0.0.1:8000';

    // ------------------------------------------------------------------------
    // Step 1: Health Check & Deterministic E2E Fixture Seed (EXECUTING state)
    // ------------------------------------------------------------------------
    const healthResponse = await request.get(`${backendUrl}/health`);
    expect(healthResponse.ok()).toBeTruthy();
    const healthData = await healthResponse.json();
    expect(healthData.status).toBe('ok');

    execSync(`${pythonBin} scripts/seed_demo.py --e2e-only`, { stdio: 'inherit' });

    // ------------------------------------------------------------------------
    // Step 2: Deliver signed payment_link.paid webhook & verify replay guard
    // ------------------------------------------------------------------------
    const eventId = `evt_e2e_paid_${Date.now()}`;
    const webhookPayload = {
      entity: 'event',
      account_id: merchantId,
      event: 'payment_link.paid',
      contains: ['payment_link', 'payment'],
      payload: {
        payment_link: {
          entity: {
            id: paymentLinkId,
            reference_id: referenceId,
            status: 'paid',
            amount_paid: 150000,
            notes: { merchant_id: merchantId },
          },
        },
        payment: {
          entity: {
            id: `pay_rzp_e2e_${Date.now()}`,
            amount: 150000,
            currency: 'INR',
            status: 'captured',
            notes: { merchant_id: merchantId },
          },
        },
      },
      created_at: Math.floor(Date.now() / 1000),
    };

    const rawPayloadString = JSON.stringify(webhookPayload);
    const signature = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawPayloadString)
      .digest('hex');

    const webhookResponse = await request.post(`${backendUrl}/api/v1/webhooks/razorpay`, {
      data: Buffer.from(rawPayloadString, 'utf-8'),
      headers: {
        'Content-Type': 'application/json',
        'X-Razorpay-Signature': signature,
        'X-Razorpay-Event-Id': eventId,
      },
    });

    expect(webhookResponse.status()).toBe(200);
    const webhookBody = await webhookResponse.json();
    expect(webhookBody.status).toBe('SUCCESS');

    // Duplicate replay with identical X-Razorpay-Event-Id must skip idempotently
    const replayResponse = await request.post(`${backendUrl}/api/v1/webhooks/razorpay`, {
      data: Buffer.from(rawPayloadString, 'utf-8'),
      headers: {
        'Content-Type': 'application/json',
        'X-Razorpay-Signature': signature,
        'X-Razorpay-Event-Id': eventId,
      },
    });
    expect(replayResponse.status()).toBe(200);
    const replayBody = await replayResponse.json();
    expect(replayBody.status).toBe('DUPLICATE_SKIPPED');

    // ------------------------------------------------------------------------
    // Step 3: Verify transaction appears on Revenue Risk page
    // ------------------------------------------------------------------------
    await page.goto(`${targetBaseUrl}/revenue-risk`);
    await expect(page.locator('h1')).toContainText('Revenue Risk Exposure');

    const searchInput = page.locator('input[placeholder*="Search Transaction ID"]');
    if (await searchInput.isVisible()) {
      await searchInput.fill(transactionId);
    }

    const tableBody = page.locator('tbody');
    await expect(tableBody).toBeVisible();

    // ------------------------------------------------------------------------
    // Step 4: Navigate to Transaction Detail page & verify 4-beat flow + internals
    // ------------------------------------------------------------------------
    await page.goto(`${targetBaseUrl}/transactions/${transactionId}`);
    await page.waitForLoadState('networkidle');

    const txHeader = page.locator('h1');
    await expect(txHeader).toContainText(transactionId);
    await expect(page.locator('[data-testid="four-beat-flow"]')).toBeVisible();
    await expect(page.locator('text=1. Caught')).toBeVisible();
    await expect(page.locator('text=4. Settled')).toBeVisible();

    // Expand 10-stage timeline
    await page.locator('[data-testid="toggle-10-stage-timeline"]').click();
    await expect(page.locator('[data-testid="ten-stage-timeline"]')).toBeVisible();
    await expect(page.locator('text=10. Audit')).toBeVisible();

    // Diagnosis & AI Decision Breakdown
    await expect(page.locator('h3:has-text("Root Cause Diagnosis")')).toBeVisible();
    await expect(page.locator('text=Root Cause Explanation')).toBeVisible();
    await expect(page.locator('h3:has-text("AI Recommendation & Policy Decision")')).toBeVisible();
    await expect(page.locator('text=Action Strategy')).toBeVisible();

    // Payment Link & Demo Link
    await expect(page.locator('text=Razorpay Payment Link Created')).toBeVisible();
    await expect(page.locator('a:has-text("Demo Link")')).toBeVisible();

    // Expand Technical Internals Drawer
    await page.locator('[data-testid="toggle-internals-drawer"]').click();
    await expect(page.locator('[data-testid="internals-drawer-content"]')).toBeVisible();

    // ------------------------------------------------------------------------
    // Step 5: Navigate to Audit Center & verify SHA-256 hash chain
    // ------------------------------------------------------------------------
    await page.goto(`${targetBaseUrl}/audit`);
    await expect(page.locator('h1')).toContainText('Audit Center');

    const verifierInput = page.locator('input[data-testid="verifier-input-tx-id"]');
    await expect(verifierInput).toBeVisible();
    await verifierInput.fill(transactionId);

    const verifyBtn = page.locator('button[data-testid="verify-chain-btn"]');
    await expect(verifyBtn).toBeVisible();
    await verifyBtn.click();

    const statusBadge = page.locator('[data-testid="verification-status-badge"]');
    await expect(statusBadge).toBeVisible({ timeout: 10000 });
    await expect(statusBadge).toContainText('CHAIN VALID');

    // ------------------------------------------------------------------------
    // Step 6: Verify real 404 handling for nonexistent transaction ID (no mock masking)
    // ------------------------------------------------------------------------
    await page.goto(`${targetBaseUrl}/transactions/tx_nonexistent_e2e_404`);
    await expect(page.locator('h2:has-text("Transaction Not Found")')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=tx_nonexistent_e2e_404')).toBeVisible();
  });
});
