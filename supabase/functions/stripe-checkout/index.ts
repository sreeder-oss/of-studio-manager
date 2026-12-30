const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const STRIPE_API = "https://api.stripe.com/v1";

type PaymentMode = "ach_only" | "ach_and_card";

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function normalizeOrigin(raw?: string): string {
  const fallback = (Deno.env.get("APP_ORIGIN") ?? "https://app.organicfinishesllc.org").replace(/\/+$/, "");
  if (!raw || typeof raw !== "string") return fallback;
  try {
    const u = new URL(raw);
    if (u.protocol === "https:" || u.protocol === "http:") {
      return `${u.protocol}//${u.host}`;
    }
  } catch {
    // ignore invalid origin
  }
  return fallback;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json(405, { error: "Method not allowed" });
  }

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const ANON_KEY =
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
    Deno.env.get("SUPABASE_ANON_KEY")!;
  const authHeader = req.headers.get("Authorization") ?? "";

  // 1. Verify authenticated user (+ owner gate if OWNER_EMAIL is set)
  const userResp = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { Authorization: authHeader, apikey: ANON_KEY },
  });
  if (!userResp.ok) return json(401, { error: "Unauthorized" });

  const user = await userResp.json().catch(() => null);
  const userId = String(user?.id ?? "");
  const userEmail = String(user?.email ?? "").trim().toLowerCase();
  const ownerEmail = (Deno.env.get("OWNER_EMAIL") ?? "").trim().toLowerCase();
  if (!userId) return json(401, { error: "Unauthorized" });
  if (ownerEmail && userEmail !== ownerEmail) {
    return json(403, { error: "This app is private." });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) ?? {};
  } catch {
    body = {};
  }

  const stripeKey = (Deno.env.get("STRIPE_SECRET_KEY") ?? "").trim();
  const webhookConfigured = !!(Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "").trim();
  const action = String(body.action ?? "create_session");

  // 2. Status check for Settings UI (never exposes keys)
  if (action === "status") {
    const isLive = stripeKey.startsWith("sk_live_") || stripeKey.startsWith("rk_live_");
    const isTest = stripeKey.startsWith("sk_test_") || stripeKey.startsWith("rk_test_");
    const configured = isLive || isTest;
    const mode = isLive ? "live" : isTest ? "test" : "unconfigured";
    return json(200, {
      configured,
      mode,
      webhookConfigured,
    });
  }

  if (!stripeKey) {
    return json(503, {
      code: "STRIPE_NOT_CONFIGURED",
      error:
        "Stripe is not configured yet. Add STRIPE_SECRET_KEY in Supabase Edge Function Secrets.",
    });
  }

  // 3. Validate request payload
  const invoiceId = String(body.invoiceId ?? "").trim();
  if (!invoiceId) {
    return json(400, { error: "invoiceId is required" });
  }

  const paymentMode: PaymentMode =
    body.paymentMode === "ach_and_card" ? "ach_and_card" : "ach_only";

  // 4. Load invoice scoped to the signed-in user via PostgREST + user JWT (RLS-enforced)
  const invResp = await fetch(
    `${SUPABASE_URL}/rest/v1/invoices?id=eq.${encodeURIComponent(invoiceId)}&select=id,invoice_number,total,balance_due,deposit_applied,amount_paid,contact_id,user_id`,
    {
      headers: {
        Authorization: authHeader,
        apikey: ANON_KEY,
        Accept: "application/json",
      },
    },
  );
  if (!invResp.ok) {
    return json(500, { error: "Failed to load invoice" });
  }
  const invRows = await invResp.json().catch(() => []);
  const invoice = Array.isArray(invRows) ? invRows[0] : null;
  if (!invoice || invoice.user_id !== userId) {
    return json(404, { error: "Invoice not found" });
  }

  const defaultAmount = Number(invoice.balance_due ?? invoice.total ?? 0);
  const requestedAmount =
    body.amount !== undefined && body.amount !== null && body.amount !== ""
      ? Number(body.amount)
      : defaultAmount;

  if (!Number.isFinite(requestedAmount) || requestedAmount < 0.5) {
    return json(400, { error: "Payment amount must be at least $0.50" });
  }
  if (requestedAmount > 999_999.99) {
    return json(400, { error: "Payment amount exceeds Stripe single-checkout limit" });
  }

  const amountCents = Math.round(requestedAmount * 100);

  // 5. Optional: look up client contact email/name to prefill Stripe Checkout
  let customerEmail: string | null = null;
  let clientName: string | null = null;
  if (invoice.contact_id) {
    const cResp = await fetch(
      `${SUPABASE_URL}/rest/v1/contacts?id=eq.${encodeURIComponent(String(invoice.contact_id))}&select=name,email`,
      {
        headers: {
          Authorization: authHeader,
          apikey: ANON_KEY,
          Accept: "application/json",
        },
      },
    );
    if (cResp.ok) {
      const cRows = await cResp.json().catch(() => []);
      if (Array.isArray(cRows) && cRows[0]) {
        clientName = cRows[0].name ? String(cRows[0].name) : null;
        customerEmail = cRows[0].email ? String(cRows[0].email).trim() : null;
      }
    }
  }

  const invLabel = invoice.invoice_number
    ? `Invoice ${invoice.invoice_number}`
    : "Project Invoice";
  const productName = clientName
    ? `Organic Finishes LLC — ${invLabel} (${clientName})`
    : `Organic Finishes LLC — ${invLabel}`;
  const description =
    paymentMode === "ach_only"
      ? "US Bank Account (ACH) payment for architectural finish work"
      : "US Bank Account (ACH) or Card payment for architectural finish work";

  const origin = normalizeOrigin(
    typeof body.origin === "string"
      ? body.origin
      : req.headers.get("origin") ?? undefined,
  );
  const invQuery = encodeURIComponent(String(invoice.invoice_number ?? ""));
  const successUrl = `${origin}/payment-complete?status=success&inv=${invQuery}&session_id={CHECKOUT_SESSION_ID}`;
  const cancelUrl = `${origin}/payment-complete?status=cancelled&inv=${invQuery}`;

  // 6. Build Stripe Checkout Session form payload
  const params = new URLSearchParams();
  params.set("mode", "payment");
  params.set("success_url", successUrl);
  params.set("cancel_url", cancelUrl);
  params.set("currency", "usd");
  params.set("client_reference_id", invoiceId);

  params.set("allowed_payment_method_types[0]", "us_bank_account");
  if (paymentMode === "ach_and_card") {
    params.set("allowed_payment_method_types[1]", "card");
  }
  // Enable instant bank verification via Stripe Financial Connections
  params.set(
    "payment_method_options[us_bank_account][financial_connections][permissions][0]",
    "payment_method",
  );
  params.set(
    "payment_method_options[us_bank_account][verification_method]",
    "automatic",
  );

  if (customerEmail && customerEmail.includes("@")) {
    params.set("customer_email", customerEmail);
  }

  params.set("line_items[0][quantity]", "1");
  params.set("line_items[0][price_data][currency]", "usd");
  params.set("line_items[0][price_data][unit_amount]", String(amountCents));
  params.set("line_items[0][price_data][product_data][name]", productName);
  params.set("line_items[0][price_data][product_data][description]", description);

  params.set("metadata[invoice_id]", invoiceId);
  params.set("metadata[invoice_number]", String(invoice.invoice_number ?? ""));
  params.set("metadata[user_id]", userId);
  params.set("metadata[payment_mode]", paymentMode);

  params.set("payment_intent_data[metadata][invoice_id]", invoiceId);
  params.set("payment_intent_data[metadata][invoice_number]", String(invoice.invoice_number ?? ""));
  params.set("payment_intent_data[metadata][user_id]", userId);

  const stripeResp = await fetch(`${STRIPE_API}/checkout/sessions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${stripeKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });

  const stripeData = await stripeResp.json().catch(() => ({}));
  if (!stripeResp.ok || !stripeData?.url) {
    const msg =
      stripeData?.error?.message ||
      `Stripe Checkout error (HTTP ${stripeResp.status})`;
    return json(502, { error: msg });
  }

  // 7. Best-effort persist link on invoice row (safe if migration hasn't run yet)
  try {
    await fetch(
      `${SUPABASE_URL}/rest/v1/invoices?id=eq.${encodeURIComponent(invoiceId)}`,
      {
        method: "PATCH",
        headers: {
          Authorization: authHeader,
          apikey: ANON_KEY,
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        },
        body: JSON.stringify({
          stripe_checkout_url: stripeData.url,
          stripe_session_id: stripeData.id,
          stripe_payment_mode: paymentMode,
        }),
      },
    );
  } catch {
    // Non-fatal; client still receives url directly
  }

  return json(200, {
    url: stripeData.url,
    sessionId: stripeData.id,
    amount: Math.round(amountCents) / 100,
    paymentMode,
    livemode: Boolean(stripeData.livemode),
  });
});
