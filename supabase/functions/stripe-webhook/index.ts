// Stripe webhook handler: verifies Stripe-Signature (HMAC-SHA256),
// records cleared payments in invoice_payments (idempotently), and recomputes invoice status.

const SIGNATURE_TOLERANCE_SECONDS = 300; // 5 minutes

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function verifyStripeSignature(
  payload: string,
  sigHeader: string,
  secret: string,
): Promise<boolean> {
  if (!sigHeader || !secret) return false;
  const parts = sigHeader.split(",").map((s) => s.trim());
  let timestamp = "";
  const signatures: string[] = [];

  for (const part of parts) {
    const [k, v] = part.split("=", 2);
    if (k === "t" && v) timestamp = v;
    if (k === "v1" && v) signatures.push(v);
  }

  if (!timestamp || signatures.length === 0) return false;
  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum)) return false;

  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > SIGNATURE_TOLERANCE_SECONDS) {
    return false;
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signedPayload = `${timestamp}.${payload}`;
  const macBuf = await crypto.subtle.sign("HMAC", key, encoder.encode(signedPayload));
  const expectedHex = Array.from(new Uint8Array(macBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return signatures.some((sig) => timingSafeEqual(sig, expectedHex));
}

function todayUtcDate(unixSeconds?: number): string {
  const d = unixSeconds ? new Date(unixSeconds * 1000) : new Date();
  return d.toISOString().slice(0, 10);
}

function detectPaymentMethod(session: Record<string, unknown>, eventType: string): string {
  if (eventType === "checkout.session.async_payment_succeeded") {
    return "Stripe ACH";
  }
  const types = Array.isArray(session.payment_method_types)
    ? (session.payment_method_types as string[])
    : [];
  if (types.length === 1 && types[0] === "us_bank_account") {
    return "Stripe ACH";
  }
  const mode = (session.metadata as Record<string, string> | undefined)?.payment_mode;
  if (mode === "ach_only") return "Stripe ACH";
  return "Stripe Card";
}

async function recordClearedPayment(
  supabaseUrl: string,
  serviceRoleKey: string,
  session: Record<string, unknown>,
  eventType: string,
) {
  const metadata = (session.metadata ?? {}) as Record<string, string>;
  const invoiceId = (metadata.invoice_id || String(session.client_reference_id ?? "")).trim();
  if (!invoiceId) {
    return { skipped: true, reason: "no_invoice_id" };
  }

  const amountTotal = Number(session.amount_total ?? 0);
  const amount = Math.round(amountTotal) / 100;
  if (!(amount > 0)) {
    return { skipped: true, reason: "zero_amount" };
  }

  const reference = String(session.payment_intent || session.id || "").trim();
  const method = detectPaymentMethod(session, eventType);
  const paidOn = todayUtcDate(
    typeof session.created === "number" ? session.created : undefined,
  );

  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  // 1. Fetch invoice to get user_id, total, deposit_applied
  const invResp = await fetch(
    `${supabaseUrl}/rest/v1/invoices?id=eq.${encodeURIComponent(invoiceId)}&select=id,user_id,total,deposit_applied`,
    { headers },
  );
  if (!invResp.ok) {
    throw new Error(`Failed to fetch invoice ${invoiceId}: HTTP ${invResp.status}`);
  }
  const invRows = await invResp.json();
  const inv = Array.isArray(invRows) ? invRows[0] : null;
  if (!inv) {
    return { skipped: true, reason: "invoice_not_found" };
  }

  // 2. Idempotency check: skip if this Stripe payment reference is already recorded
  if (reference) {
    const existingResp = await fetch(
      `${supabaseUrl}/rest/v1/invoice_payments?invoice_id=eq.${encodeURIComponent(invoiceId)}&reference=eq.${encodeURIComponent(reference)}&select=id`,
      { headers },
    );
    if (existingResp.ok) {
      const existing = await existingResp.json();
      if (Array.isArray(existing) && existing.length > 0) {
        return { skipped: true, reason: "already_recorded" };
      }
    }
  }

  // 3. Insert payment row into invoice_payments
  const insertResp = await fetch(`${supabaseUrl}/rest/v1/invoice_payments`, {
    method: "POST",
    headers: { ...headers, Prefer: "return=minimal" },
    body: JSON.stringify({
      invoice_id: invoiceId,
      user_id: inv.user_id,
      amount,
      paid_on: paidOn,
      method,
      reference: reference || null,
      note: `Auto-recorded via Stripe (${eventType})`,
    }),
  });
  if (!insertResp.ok) {
    const errText = await insertResp.text().catch(() => "");
    throw new Error(`Failed to insert payment: HTTP ${insertResp.status} ${errText}`);
  }

  // 4. Recompute invoice totals & status from full payment ledger (mirrors ledgerSummary)
  const paysResp = await fetch(
    `${supabaseUrl}/rest/v1/invoice_payments?invoice_id=eq.${encodeURIComponent(invoiceId)}&select=amount,paid_on`,
    { headers },
  );
  if (!paysResp.ok) {
    throw new Error(`Failed to read payment ledger: HTTP ${paysResp.status}`);
  }
  const pays = (await paysResp.json()) as { amount: number | null; paid_on: string | null }[];
  const amountPaid =
    Math.round(pays.reduce((s, p) => s + Number(p.amount || 0), 0) * 100) / 100;
  const balance =
    Math.round(
      (Number(inv.total || 0) - Number(inv.deposit_applied || 0) - amountPaid) * 100,
    ) / 100;
  const status = balance <= 0 ? "paid" : amountPaid > 0 ? "partial" : "sent";
  const paid = status === "paid";
  const lastPaidOn =
    pays
      .map((p) => p.paid_on || "")
      .filter(Boolean)
      .sort()
      .pop() || null;

  const patchResp = await fetch(
    `${supabaseUrl}/rest/v1/invoices?id=eq.${encodeURIComponent(invoiceId)}`,
    {
      method: "PATCH",
      headers: { ...headers, Prefer: "return=minimal" },
      body: JSON.stringify({
        amount_paid: amountPaid,
        status,
        paid,
        paid_date: paid ? lastPaidOn : null,
      }),
    },
  );
  if (!patchResp.ok) {
    throw new Error(`Failed to update invoice status: HTTP ${patchResp.status}`);
  }

  return { recorded: true, invoiceId, amount, method, status };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return json(405, { error: "Method not allowed" });
  }

  const webhookSecret = (Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "").trim();
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

  if (!webhookSecret) {
    return json(500, { error: "STRIPE_WEBHOOK_SECRET is not configured" });
  }
  if (!supabaseUrl || !serviceRoleKey) {
    return json(500, { error: "Supabase service credentials unavailable" });
  }

  const rawBody = await req.text();
  const sigHeader = req.headers.get("stripe-signature") ?? "";

  const valid = await verifyStripeSignature(rawBody, sigHeader, webhookSecret);
  if (!valid) {
    return json(400, { error: "Invalid Stripe signature" });
  }

  let event: { type?: string; data?: { object?: Record<string, unknown> } };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return json(400, { error: "Invalid JSON payload" });
  }

  const eventType = String(event.type ?? "");
  const session = event.data?.object ?? {};

  try {
    if (eventType === "checkout.session.completed") {
      // Card / Apple Pay is immediately "paid". ACH bank transfer starts as "unpaid"
      // and clears later via checkout.session.async_payment_succeeded.
      if (session.payment_status === "paid") {
        const result = await recordClearedPayment(
          supabaseUrl,
          serviceRoleKey,
          session,
          eventType,
        );
        return json(200, { received: true, ...result });
      }
      return json(200, {
        received: true,
        pending: true,
        payment_status: session.payment_status ?? "unpaid",
      });
    }

    if (eventType === "checkout.session.async_payment_succeeded") {
      const result = await recordClearedPayment(
        supabaseUrl,
        serviceRoleKey,
        session,
        eventType,
      );
      return json(200, { received: true, ...result });
    }

    if (eventType === "checkout.session.async_payment_failed") {
      return json(200, { received: true, failed: true });
    }

    return json(200, { received: true, ignored: eventType });
  } catch (err) {
    console.error("stripe-webhook error:", err);
    return json(500, { error: err instanceof Error ? err.message : "Webhook processing failed" });
  }
});
