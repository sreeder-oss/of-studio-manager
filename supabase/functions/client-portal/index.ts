// Public Client Portal edge function for branded Estimate (/proposal/:token)
// and Invoice (/pay/:token) viewing, 1-click Estimate approval, and on-demand Stripe Checkout.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const STRIPE_API = "https://api.stripe.com/v1";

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
    // ignore
  }
  return fallback;
}

function isValidToken(token: string): boolean {
  return /^[a-f0-9]{16,64}$/i.test(token);
}

async function fetchCompanyBranding(
  supabaseUrl: string,
  headers: Record<string, string>,
  userId: string,
) {
  const fallback = {
    company_name: "Organic Finishes LLC",
    company_address: "Sand Springs / Tulsa, OK",
    license_number: null as string | null,
    payee_name: "Shawn Reeder",
    zelle_contact: "(405) 816-0750" as string | null,
    default_deposit_pct: 0.5,
    terms_text: null as string | null,
  };

  try {
    const resp = await fetch(
      `${supabaseUrl}/rest/v1/user_settings?user_id=eq.${encodeURIComponent(userId)}&select=company_name,company_address,license_number,payee_name,zelle_contact,default_deposit_pct,terms_text&limit=1`,
      { headers },
    );
    if (!resp.ok) return fallback;
    const rows = await resp.json();
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return fallback;
    return {
      company_name: row.company_name || fallback.company_name,
      company_address: row.company_address || fallback.company_address,
      license_number: row.license_number || null,
      payee_name: row.payee_name || fallback.payee_name,
      zelle_contact: row.zelle_contact || null,
      default_deposit_pct: Number(row.default_deposit_pct ?? 0.5),
      terms_text: row.terms_text || null,
    };
  } catch {
    return fallback;
  }
}

async function fetchContactSafe(
  supabaseUrl: string,
  headers: Record<string, string>,
  contactId: string | null,
) {
  if (!contactId) return null;
  try {
    const resp = await fetch(
      `${supabaseUrl}/rest/v1/contacts?id=eq.${encodeURIComponent(contactId)}&select=name,email,phone,address&limit=1`,
      { headers },
    );
    if (!resp.ok) return null;
    const rows = await resp.json();
    return Array.isArray(rows) && rows[0] ? rows[0] : null;
  } catch {
    return null;
  }
}

async function fetchProjectName(
  supabaseUrl: string,
  headers: Record<string, string>,
  projectId: string | null,
): Promise<string | null> {
  if (!projectId) return null;
  try {
    const resp = await fetch(
      `${supabaseUrl}/rest/v1/projects?id=eq.${encodeURIComponent(projectId)}&select=name&limit=1`,
      { headers },
    );
    if (!resp.ok) return null;
    const rows = await resp.json();
    return Array.isArray(rows) && rows[0]?.name ? String(rows[0].name) : null;
  } catch {
    return null;
  }
}

/** Strip internal cost/margin fields from estimate line items before returning to client. */
function sanitizeEstimateLines(raw: unknown): unknown {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((item) => {
      if (!item || typeof item !== "object") return item;
      const obj = item as Record<string, unknown>;
      return {
        id: obj.id,
        description: obj.description || obj.scope || obj.title || obj.area || "Architectural Finish",
        qty: obj.qty ?? obj.area_sf ?? obj.sqft ?? null,
        unit: obj.unit ?? null,
        amount: obj.amount ?? obj.total ?? obj.line_total ?? 0,
      };
    });
  }
  return raw;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) {
    return json(500, { error: "Portal service unavailable" });
  }

  const dbHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  // --- GET: Fetch public Estimate or Invoice by token ---
  if (req.method === "GET") {
    const url = new URL(req.url);
    const docType = (url.searchParams.get("type") ?? "").trim().toLowerCase();
    const token = (url.searchParams.get("token") ?? "").trim();

    if (!isValidToken(token)) {
      return json(404, { error: "Document not found" });
    }

    if (docType === "invoice") {
      const invResp = await fetch(
        `${supabaseUrl}/rest/v1/invoices?public_token=eq.${encodeURIComponent(token)}&select=id,user_id,contact_id,project_id,invoice_number,status,created_at,invoice_date,due_date,subtotal,tax_rate,tax_applied,total,deposit_applied,amount_paid,balance_due,paid,paid_date,line_items,notes,terms,stripe_payment_mode&limit=1`,
        { headers: dbHeaders },
      );
      if (!invResp.ok) return json(500, { error: "Failed to load invoice" });
      const rows = await invResp.json();
      const inv = Array.isArray(rows) ? rows[0] : null;
      if (!inv) return json(404, { error: "Invoice not found" });

      const [company, client, projectName, paysResp] = await Promise.all([
        fetchCompanyBranding(supabaseUrl, dbHeaders, inv.user_id),
        fetchContactSafe(supabaseUrl, dbHeaders, inv.contact_id),
        fetchProjectName(supabaseUrl, dbHeaders, inv.project_id),
        fetch(
          `${supabaseUrl}/rest/v1/invoice_payments?invoice_id=eq.${encodeURIComponent(inv.id)}&select=id,amount,paid_on,method,reference&order=paid_on.asc`,
          { headers: dbHeaders },
        ),
      ]);
      const payments = paysResp.ok ? await paysResp.json() : [];
      const stripeEnabled = !!(Deno.env.get("STRIPE_SECRET_KEY") ?? "").trim();

      return json(200, {
        type: "invoice",
        company,
        client: client ? { name: client.name, address: client.address } : null,
        projectName,
        stripeEnabled,
        invoice: {
          invoice_number: inv.invoice_number,
          status: inv.status,
          created_at: inv.created_at,
          invoice_date: inv.invoice_date,
          due_date: inv.due_date,
          subtotal: Number(inv.subtotal || 0),
          tax_rate: Number(inv.tax_rate || 0),
          tax_applied: Number(inv.tax_applied || 0),
          total: Number(inv.total || 0),
          deposit_applied: Number(inv.deposit_applied || 0),
          amount_paid: Number(inv.amount_paid || 0),
          balance_due: Number(inv.balance_due ?? inv.total ?? 0),
          paid: Boolean(inv.paid),
          paid_date: inv.paid_date,
          line_items: inv.line_items ?? [],
          notes: inv.notes,
          terms: inv.terms,
          payment_mode: inv.stripe_payment_mode === "ach_and_card" ? "ach_and_card" : "ach_only",
        },
        payments: Array.isArray(payments) ? payments : [],
      });
    }

    if (docType === "estimate") {
      const estResp = await fetch(
        `${supabaseUrl}/rest/v1/estimates?public_token=eq.${encodeURIComponent(token)}&select=id,user_id,contact_id,project_id,estimate_number,status,created_at,valid_until,subtotal,tax_rate,tax_amount,total,line_items,notes,terms&limit=1`,
        { headers: dbHeaders },
      );
      if (!estResp.ok) return json(500, { error: "Failed to load estimate" });
      const rows = await estResp.json();
      const est = Array.isArray(rows) ? rows[0] : null;
      if (!est) return json(404, { error: "Estimate not found" });

      const [company, client, projectName] = await Promise.all([
        fetchCompanyBranding(supabaseUrl, dbHeaders, est.user_id),
        fetchContactSafe(supabaseUrl, dbHeaders, est.contact_id),
        fetchProjectName(supabaseUrl, dbHeaders, est.project_id),
      ]);

      return json(200, {
        type: "estimate",
        company,
        client: client ? { name: client.name, address: client.address } : null,
        projectName,
        estimate: {
          estimate_number: est.estimate_number,
          status: est.status,
          created_at: est.created_at,
          valid_until: est.valid_until,
          subtotal: Number(est.subtotal || 0),
          tax_rate: Number(est.tax_rate || 0),
          tax_amount: Number(est.tax_amount || 0),
          total: Number(est.total || 0),
          line_items: sanitizeEstimateLines(est.line_items),
          notes: est.notes,
          terms: est.terms,
        },
      });
    }

    return json(400, { error: "Invalid document type" });
  }

  // --- POST: Start Stripe payment OR approve estimate ---
  if (req.method === "POST") {
    let body: Record<string, unknown> = {};
    try {
      body = (await req.json()) ?? {};
    } catch {
      return json(400, { error: "Invalid JSON body" });
    }

    const action = String(body.action ?? "").trim();
    const token = String(body.token ?? "").trim();
    if (!isValidToken(token)) {
      return json(404, { error: "Document not found" });
    }

    if (action === "start_payment") {
      const stripeKey = (Deno.env.get("STRIPE_SECRET_KEY") ?? "").trim();
      if (!stripeKey) {
        return json(503, { error: "Online payments are not enabled yet." });
      }

      const invResp = await fetch(
        `${supabaseUrl}/rest/v1/invoices?public_token=eq.${encodeURIComponent(token)}&select=id,user_id,contact_id,invoice_number,total,balance_due,paid,stripe_payment_mode&limit=1`,
        { headers: dbHeaders },
      );
      if (!invResp.ok) return json(500, { error: "Failed to load invoice" });
      const rows = await invResp.json();
      const inv = Array.isArray(rows) ? rows[0] : null;
      if (!inv) return json(404, { error: "Invoice not found" });

      const balance = Number(inv.balance_due ?? inv.total ?? 0);
      if (inv.paid || balance < 0.5) {
        return json(400, { error: "This invoice is already paid in full." });
      }

      const paymentMode =
        inv.stripe_payment_mode === "ach_and_card" ? "ach_and_card" : "ach_only";
      const client = await fetchContactSafe(supabaseUrl, dbHeaders, inv.contact_id);
      const amountCents = Math.round(balance * 100);

      const invLabel = inv.invoice_number ? `Invoice ${inv.invoice_number}` : "Project Invoice";
      const productName = client?.name
        ? `Organic Finishes LLC — ${invLabel} (${client.name})`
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
      const invQuery = encodeURIComponent(String(inv.invoice_number ?? ""));
      const successUrl = `${origin}/payment-complete?status=success&inv=${invQuery}&session_id={CHECKOUT_SESSION_ID}`;
      const cancelUrl = `${origin}/pay/${encodeURIComponent(token)}`;

      const params = new URLSearchParams();
      params.set("mode", "payment");
      params.set("success_url", successUrl);
      params.set("cancel_url", cancelUrl);
      params.set("currency", "usd");
      params.set("client_reference_id", inv.id);

      params.set("allowed_payment_method_types[0]", "us_bank_account");
      if (paymentMode === "ach_and_card") {
        params.set("allowed_payment_method_types[1]", "card");
      }
      params.set(
        "payment_method_options[us_bank_account][financial_connections][permissions][0]",
        "payment_method",
      );
      params.set(
        "payment_method_options[us_bank_account][verification_method]",
        "automatic",
      );

      if (client?.email && String(client.email).includes("@")) {
        params.set("customer_email", String(client.email).trim());
      }

      params.set("line_items[0][quantity]", "1");
      params.set("line_items[0][price_data][currency]", "usd");
      params.set("line_items[0][price_data][unit_amount]", String(amountCents));
      params.set("line_items[0][price_data][product_data][name]", productName);
      params.set("line_items[0][price_data][product_data][description]", description);

      params.set("metadata[invoice_id]", inv.id);
      params.set("metadata[invoice_number]", String(inv.invoice_number ?? ""));
      params.set("metadata[user_id]", inv.user_id);
      params.set("metadata[payment_mode]", paymentMode);

      params.set("payment_intent_data[metadata][invoice_id]", inv.id);
      params.set("payment_intent_data[metadata][invoice_number]", String(inv.invoice_number ?? ""));
      params.set("payment_intent_data[metadata][user_id]", inv.user_id);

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
        return json(502, {
          error: stripeData?.error?.message || "Failed to start Stripe Checkout",
        });
      }

      return json(200, { url: stripeData.url });
    }

    if (action === "approve_estimate") {
      const estResp = await fetch(
        `${supabaseUrl}/rest/v1/estimates?public_token=eq.${encodeURIComponent(token)}&select=id,status,notes&limit=1`,
        { headers: dbHeaders },
      );
      if (!estResp.ok) return json(500, { error: "Failed to load estimate" });
      const rows = await estResp.json();
      const est = Array.isArray(rows) ? rows[0] : null;
      if (!est) return json(404, { error: "Estimate not found" });

      if (est.status === "Approved" || est.status === "Invoiced") {
        return json(200, { ok: true, status: est.status });
      }

      const signer = String(body.signerName ?? "").trim().slice(0, 80);
      const stamp = new Date().toISOString().slice(0, 10);
      const approvalLine = signer
        ? `Client approved online by ${signer} on ${stamp}.`
        : `Client approved online on ${stamp}.`;
      const nextNotes = est.notes ? `${est.notes}\n\n${approvalLine}` : approvalLine;

      const patchResp = await fetch(
        `${supabaseUrl}/rest/v1/estimates?id=eq.${encodeURIComponent(est.id)}`,
        {
          method: "PATCH",
          headers: { ...dbHeaders, Prefer: "return=minimal" },
          body: JSON.stringify({
            status: "Approved",
            notes: nextNotes,
          }),
        },
      );
      if (!patchResp.ok) {
        return json(500, { error: "Could not record approval" });
      }
      return json(200, { ok: true, status: "Approved" });
    }

    return json(400, { error: "Unknown action" });
  }

  return json(405, { error: "Method not allowed" });
});
