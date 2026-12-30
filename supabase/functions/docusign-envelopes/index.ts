const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

type DocuSignEnv = "demo" | "prod";

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getAuthHost(env: DocuSignEnv): string {
  return env === "prod" ? "account.docusign.com" : "account-d.docusign.com";
}

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const cleaned = pem
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN [A-Z ]+-----/g, "")
    .replace(/-----END [A-Z ]+-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(cleaned);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function getAccessToken(env: DocuSignEnv): Promise<{ token: string; authMethod: "jwt" | "access_token" }> {
  const directToken = (Deno.env.get("DOCUSIGN_ACCESS_TOKEN") ?? "").trim();
  if (directToken) {
    return { token: directToken, authMethod: "access_token" };
  }

  const integrationKey = (Deno.env.get("DOCUSIGN_INTEGRATION_KEY") ?? "").trim();
  const userId = (Deno.env.get("DOCUSIGN_USER_ID") ?? "").trim();
  const rsaKeyPem = (Deno.env.get("DOCUSIGN_RSA_PRIVATE_KEY") ?? "").trim();

  if (!integrationKey || !userId || !rsaKeyPem) {
    throw new Error(
      "DocuSign is not configured. Add DOCUSIGN_INTEGRATION_KEY, DOCUSIGN_USER_ID, and DOCUSIGN_RSA_PRIVATE_KEY (or DOCUSIGN_ACCESS_TOKEN) in Supabase Edge Function Secrets.",
    );
  }

  const authHost = getAuthHost(env);
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ typ: "JWT", alg: "RS256" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: integrationKey,
      sub: userId,
      aud: authHost,
      iat: now,
      exp: now + 3600,
      scope: "signature impersonation",
    }),
  );
  const signingInput = `${header}.${payload}`;

  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(rsaKeyPem),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    new TextEncoder().encode(signingInput),
  );
  const assertion = `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`;

  const tokenResp = await fetch(`https://${authHost}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  const tokenData = await tokenResp.json().catch(() => ({}));
  if (!tokenResp.ok || !tokenData?.access_token) {
    const errCode = String(tokenData?.error ?? "");
    if (errCode === "consent_required") {
      const appOrigin = (Deno.env.get("APP_ORIGIN") ?? "https://app.organicfinishesllc.org").replace(/\/+$/, "");
      const consentUrl = `https://${authHost}/oauth/auth?response_type=code&scope=signature%20impersonation&client_id=${encodeURIComponent(integrationKey)}&redirect_uri=${encodeURIComponent(`${appOrigin}/settings`)}`;
      throw new Error(`DocuSign individual consent required before JWT signing. Grant consent once at: ${consentUrl}`);
    }
    throw new Error(
      String(tokenData?.error_description ?? tokenData?.error ?? `DocuSign OAuth failed (${tokenResp.status})`),
    );
  }

  return { token: String(tokenData.access_token), authMethod: "jwt" };
}

interface ResolvedAccount {
  accountId: string;
  accountName: string;
  baseUri: string;
}

/** Resolve account_id and base_uri dynamically from /oauth/userinfo (never hardcode shards). */
async function resolveAccountInfo(env: DocuSignEnv, accessToken: string): Promise<ResolvedAccount> {
  const authHost = getAuthHost(env);
  const resp = await fetch(`https://${authHost}/oauth/userinfo`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !Array.isArray(data.accounts) || data.accounts.length === 0) {
    throw new Error(`Could not resolve DocuSign account info via /oauth/userinfo (${resp.status})`);
  }

  const preferredAccountId = (Deno.env.get("DOCUSIGN_ACCOUNT_ID") ?? "").trim();
  const accounts = data.accounts as Array<{
    account_id?: string;
    account_name?: string;
    base_uri?: string;
    is_default?: boolean;
  }>;

  const matched =
    (preferredAccountId ? accounts.find((a) => a.account_id === preferredAccountId) : undefined) ??
    accounts.find((a) => a.is_default === true) ??
    accounts[0];

  if (!matched?.account_id || !matched?.base_uri) {
    throw new Error("DocuSign /oauth/userinfo returned an account without account_id or base_uri.");
  }

  return {
    accountId: matched.account_id,
    accountName: matched.account_name ?? "DocuSign Account",
    baseUri: matched.base_uri.replace(/\/+$/, ""),
  };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatMoney(n: number): string {
  return `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function buildProposalHtml(params: {
  companyName: string;
  companyAddress: string;
  clientName: string;
  projectName: string;
  projectAddress: string;
  items: Array<{ description?: string; name?: string; quantity?: number; unit?: string; total?: number; amount?: number }>;
  subtotal: number;
  tax: number;
  total: number;
  depositPct: number;
  validUntil: string;
  termsText: string;
}): string {
  const deposit = Math.round(params.total * params.depositPct * 100) / 100;
  const rowsHtml = params.items.length
    ? params.items
        .map((item) => {
          const desc = escapeHtml(String(item.description || item.name || "Architectural Finish Scope"));
          const qty = item.quantity != null ? `${item.quantity}${item.unit ? ` ${escapeHtml(String(item.unit))}` : ""}` : "—";
          const amt = formatMoney(Number(item.total ?? item.amount ?? 0));
          return `<tr><td style="padding:8px;border-bottom:1px solid #d6d0c4;">${desc}</td><td style="padding:8px;border-bottom:1px solid #d6d0c4;text-align:right;">${qty}</td><td style="padding:8px;border-bottom:1px solid #d6d0c4;text-align:right;font-weight:600;">${amt}</td></tr>`;
        })
        .join("")
    : `<tr><td colspan="3" style="padding:8px;border-bottom:1px solid #d6d0c4;">Architectural mineral finish scope per attached specification.</td></tr>`;

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /><title>Proposal — ${escapeHtml(params.companyName)}</title></head>
<body style="font-family:Helvetica,Arial,sans-serif;color:#1a2332;margin:36px;line-height:1.5;font-size:12px;">
  <div style="border-bottom:3px solid #49a33d;padding-bottom:12px;margin-bottom:20px;">
    <h1 style="margin:0;font-size:22px;color:#1a2332;">${escapeHtml(params.companyName)}</h1>
    <p style="margin:4px 0 0;color:#5a5a36;font-size:11px;">${escapeHtml(params.companyAddress || "Sand Springs / Tulsa, OK · (405) 816-0750 · contact@organicfinishesllc.org")}</p>
  </div>
  <h2 style="font-size:15px;margin:0 0 8px;">PROJECT PROPOSAL &amp; AUTHORIZATION</h2>
  <p style="margin:0 0 14px;">
    <strong>Client:</strong> ${escapeHtml(params.clientName)}<br/>
    ${params.projectName ? `<strong>Project:</strong> ${escapeHtml(params.projectName)}<br/>` : ""}
    ${params.projectAddress ? `<strong>Jobsite:</strong> ${escapeHtml(params.projectAddress)}<br/>` : ""}
    ${params.validUntil ? `<strong>Valid Through:</strong> ${escapeHtml(params.validUntil)}` : ""}
  </p>
  <table style="width:100%;border-collapse:collapse;margin:16px 0;">
    <thead>
      <tr style="background:#f4f1ea;text-align:left;">
        <th style="padding:8px;border-bottom:2px solid #1a2332;">Scope Description</th>
        <th style="padding:8px;border-bottom:2px solid #1a2332;text-align:right;">Qty</th>
        <th style="padding:8px;border-bottom:2px solid #1a2332;text-align:right;">Amount</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div style="margin-left:auto;width:280px;margin-top:12px;">
    <p style="margin:4px 0;display:flex;justify-content:space-between;"><span>Subtotal:</span> <strong>${formatMoney(params.subtotal)}</strong></p>
    ${params.tax > 0 ? `<p style="margin:4px 0;display:flex;justify-content:space-between;"><span>Sales Tax:</span> <strong>${formatMoney(params.tax)}</strong></p>` : ""}
    <p style="margin:8px 0;font-size:15px;border-top:2px solid #1a2332;padding-top:6px;"><span>Total Contract Price:</span> <strong>${formatMoney(params.total)}</strong></p>
    <p style="margin:4px 0;color:#46794e;"><span>Deposit to Schedule (${Math.round(params.depositPct * 100)}%):</span> <strong>${formatMoney(deposit)}</strong></p>
  </div>
  <div style="margin-top:24px;padding:12px;background:#f4f1ea;border-left:3px solid #49a33d;font-size:11px;white-space:pre-line;">
    <strong>Terms &amp; Conditions</strong>
    ${escapeHtml(params.termsText || "50% deposit secures scheduling and initiates custom color sample board fabrication. Signed physical mineral sample board approval overrides paper paint chips.")}
  </div>
  <div style="margin-top:36px;padding-top:16px;border-top:1px solid #d6d0c4;">
    <p style="margin:0 0 28px;">By signing below, Client authorizes ${escapeHtml(params.companyName)} to proceed with the scope and terms above.</p>
    <p style="margin:0 0 18px;"><strong>Client Signature:</strong> <span style="color:#ffffff;">/sn1/</span></p>
    <p style="margin:0;"><strong>Date Signed:</strong> <span style="color:#ffffff;">/ds1/</span></p>
  </div>
</body>
</html>`;
}

function buildChangeOrderHtml(params: {
  companyName: string;
  clientName: string;
  projectName: string;
  description: string;
  amount: number;
  agreedOn: string;
  notes: string;
}): string {
  const amtText = `${params.amount < 0 ? "-" : "+"}${formatMoney(Math.abs(params.amount))}`;
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /><title>Change Order — ${escapeHtml(params.companyName)}</title></head>
<body style="font-family:Helvetica,Arial,sans-serif;color:#1a2332;margin:36px;line-height:1.5;font-size:12px;">
  <div style="border-bottom:3px solid #49a33d;padding-bottom:12px;margin-bottom:20px;">
    <h1 style="margin:0;font-size:22px;color:#1a2332;">${escapeHtml(params.companyName)}</h1>
    <p style="margin:4px 0 0;color:#5a5a36;font-size:11px;">CHANGE ORDER AUTHORIZATION</p>
  </div>
  <p>
    <strong>Client:</strong> ${escapeHtml(params.clientName)}<br/>
    <strong>Project:</strong> ${escapeHtml(params.projectName)}<br/>
    ${params.agreedOn ? `<strong>Date:</strong> ${escapeHtml(params.agreedOn)}<br/>` : ""}
  </p>
  <div style="padding:14px;background:#f4f1ea;border-left:3px solid #1a2332;margin:16px 0;">
    <p style="margin:0 0 6px;"><strong>Scope Modification:</strong> ${escapeHtml(params.description)}</p>
    ${params.notes ? `<p style="margin:0 0 6px;color:#444;">${escapeHtml(params.notes)}</p>` : ""}
    <p style="margin:8px 0 0;font-size:15px;"><strong>Contract Adjustment: ${amtText}</strong></p>
  </div>
  <div style="margin-top:36px;padding-top:16px;border-top:1px solid #d6d0c4;">
    <p style="margin:0 0 28px;">Client authorizes this change order adjustment to the original project agreement.</p>
    <p style="margin:0 0 18px;"><strong>Client Signature:</strong> <span style="color:#ffffff;">/sn1/</span></p>
    <p style="margin:0;"><strong>Date Signed:</strong> <span style="color:#ffffff;">/ds1/</span></p>
  </div>
</body>
</html>`;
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

  // 1. Verify authenticated owner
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

  const rawEnv = (Deno.env.get("DOCUSIGN_ENV") ?? "demo").trim().toLowerCase();
  const dsEnv: DocuSignEnv = rawEnv === "prod" || rawEnv === "production" ? "prod" : "demo";
  const hasDirectToken = !!(Deno.env.get("DOCUSIGN_ACCESS_TOKEN") ?? "").trim();
  const hasJwtConfig =
    !!(Deno.env.get("DOCUSIGN_INTEGRATION_KEY") ?? "").trim() &&
    !!(Deno.env.get("DOCUSIGN_USER_ID") ?? "").trim() &&
    !!(Deno.env.get("DOCUSIGN_RSA_PRIVATE_KEY") ?? "").trim();
  const webhookConfigured = !!(Deno.env.get("DOCUSIGN_CONNECT_HMAC_KEY") ?? "").trim();
  const action = String(body.action ?? "status");

  // 2. Status check for Settings UI
  if (action === "status") {
    const configured = hasDirectToken || hasJwtConfig;
    if (!configured) {
      return json(200, {
        configured: false,
        environment: "unconfigured",
        authMethod: "none",
        webhookConfigured,
      });
    }
    try {
      const { token, authMethod } = await getAccessToken(dsEnv);
      const acct = await resolveAccountInfo(dsEnv, token);
      return json(200, {
        configured: true,
        environment: dsEnv,
        authMethod,
        accountName: acct.accountName,
        baseUri: acct.baseUri,
        webhookConfigured,
      });
    } catch (err) {
      return json(200, {
        configured: false,
        environment: dsEnv,
        authMethod: hasDirectToken ? "access_token" : "jwt",
        webhookConfigured,
        error: err instanceof Error ? err.message : "DocuSign authentication check failed",
      });
    }
  }

  const restHeaders = {
    Authorization: authHeader,
    apikey: ANON_KEY,
    Accept: "application/json",
    "Content-Type": "application/json",
  };

  try {
    const { token } = await getAccessToken(dsEnv);
    const acct = await resolveAccountInfo(dsEnv, token);
    const apiBase = `${acct.baseUri}/restapi/v2.1/accounts/${acct.accountId}`;

    // 3. Send Estimate / Proposal for e-signature
    if (action === "send_estimate") {
      const estimateId = String(body.estimateId ?? "").trim();
      const signerEmail = String(body.signerEmail ?? "").trim();
      const signerName = String(body.signerName ?? "").trim() || "Client";
      if (!estimateId) return json(400, { error: "estimateId is required" });
      if (!signerEmail || !signerEmail.includes("@")) {
        return json(400, { error: "A valid signerEmail is required" });
      }

      const estResp = await fetch(
        `${SUPABASE_URL}/rest/v1/estimates?id=eq.${encodeURIComponent(estimateId)}&select=*`,
        { headers: restHeaders },
      );
      const estRows = await estResp.json().catch(() => []);
      const est = Array.isArray(estRows) ? estRows[0] : null;
      if (!est || est.user_id !== userId) return json(404, { error: "Estimate not found" });

      // Duplicate prevention: return active existing envelope
      if (
        est.docusign_envelope_id &&
        est.docusign_status &&
        !["voided", "declined"].includes(String(est.docusign_status).toLowerCase())
      ) {
        return json(200, {
          envelopeId: est.docusign_envelope_id,
          status: est.docusign_status,
          signerEmail: est.docusign_signer_email ?? signerEmail,
          alreadyExisted: true,
        });
      }

      // Persist unique transactionId BEFORE POST to prevent duplicate sends on network interruption
      const transactionId = crypto.randomUUID();
      await fetch(`${SUPABASE_URL}/rest/v1/estimates?id=eq.${encodeURIComponent(estimateId)}`, {
        method: "PATCH",
        headers: restHeaders,
        body: JSON.stringify({
          docusign_transaction_id: transactionId,
          docusign_signer_email: signerEmail,
        }),
      });

      const [settingsRows, projectRows] = await Promise.all([
        fetch(`${SUPABASE_URL}/rest/v1/settings?user_id=eq.${encodeURIComponent(userId)}&limit=1`, {
          headers: restHeaders,
        }).then((r) => r.json().catch(() => [])),
        est.project_id
          ? fetch(`${SUPABASE_URL}/rest/v1/projects?id=eq.${encodeURIComponent(est.project_id)}&limit=1`, {
              headers: restHeaders,
            }).then((r) => r.json().catch(() => []))
          : Promise.resolve([]),
      ]);
      const settings = Array.isArray(settingsRows) ? settingsRows[0] : null;
      const project = Array.isArray(projectRows) ? projectRows[0] : null;

      const companyName = String(settings?.company_name || "Organic Finishes LLC");
      const html = buildProposalHtml({
        companyName,
        companyAddress: String(settings?.company_address || ""),
        clientName: signerName,
        projectName: String(project?.name || ""),
        projectAddress: String(project?.address || ""),
        items: Array.isArray(est.line_items) ? est.line_items : [],
        subtotal: Number(est.subtotal || 0),
        tax: Number(est.tax_amount || 0),
        total: Number(est.total || 0),
        depositPct: Number(settings?.default_deposit_pct ?? 0.5),
        validUntil: String(est.valid_until || ""),
        termsText: String(settings?.terms_text || ""),
      });

      const envelopePayload = {
        emailSubject: `Proposal for Signature — ${project?.name || signerName} (${companyName})`,
        emailBlurb: `Please review and sign your architectural finish proposal from ${companyName}.`,
        status: "sent",
        transactionId,
        documents: [
          {
            documentBase64: utf8ToBase64(html),
            name: `Organic_Finishes_Proposal_${estimateId.slice(0, 8)}.html`,
            fileExtension: "html",
            documentId: "1",
          },
        ],
        recipients: {
          signers: [
            {
              email: signerEmail,
              name: signerName,
              recipientId: "1",
              routingOrder: "1",
              tabs: {
                signHereTabs: [
                  {
                    anchorString: "/sn1/",
                    anchorUnits: "pixels",
                    anchorXOffset: "0",
                    anchorYOffset: "4",
                  },
                ],
                dateSignedTabs: [
                  {
                    anchorString: "/ds1/",
                    anchorUnits: "pixels",
                    anchorXOffset: "0",
                    anchorYOffset: "4",
                  },
                ],
              },
            },
          ],
        },
      };

      const dsResp = await fetch(`${apiBase}/envelopes`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(envelopePayload),
      });
      const dsData = await dsResp.json().catch(() => ({}));
      if (!dsResp.ok || !dsData?.envelopeId) {
        return json(dsResp.status || 502, {
          error: String(dsData?.message || dsData?.errorCode || "DocuSign envelope creation failed"),
          transactionId,
        });
      }

      const sentAt = new Date().toISOString();
      await fetch(`${SUPABASE_URL}/rest/v1/estimates?id=eq.${encodeURIComponent(estimateId)}`, {
        method: "PATCH",
        headers: restHeaders,
        body: JSON.stringify({
          docusign_envelope_id: dsData.envelopeId,
          docusign_status: dsData.status || "sent",
          docusign_signer_email: signerEmail,
          docusign_sent_at: sentAt,
        }),
      });

      return json(200, {
        envelopeId: dsData.envelopeId,
        status: dsData.status || "sent",
        signerEmail,
        sentAt,
        environment: dsEnv,
      });
    }

    // 4. Send Change Order for e-signature
    if (action === "send_change_order") {
      const changeOrderId = String(body.changeOrderId ?? "").trim();
      const signerEmail = String(body.signerEmail ?? "").trim();
      const signerName = String(body.signerName ?? "").trim() || "Client";
      if (!changeOrderId) return json(400, { error: "changeOrderId is required" });
      if (!signerEmail || !signerEmail.includes("@")) {
        return json(400, { error: "A valid signerEmail is required" });
      }

      const coResp = await fetch(
        `${SUPABASE_URL}/rest/v1/change_orders?id=eq.${encodeURIComponent(changeOrderId)}&select=*`,
        { headers: restHeaders },
      );
      const coRows = await coResp.json().catch(() => []);
      const co = Array.isArray(coRows) ? coRows[0] : null;
      if (!co || co.user_id !== userId) return json(404, { error: "Change order not found" });

      if (
        co.docusign_envelope_id &&
        co.docusign_status &&
        !["voided", "declined"].includes(String(co.docusign_status).toLowerCase())
      ) {
        return json(200, {
          envelopeId: co.docusign_envelope_id,
          status: co.docusign_status,
          signerEmail: co.docusign_signer_email ?? signerEmail,
          alreadyExisted: true,
        });
      }

      const transactionId = crypto.randomUUID();
      await fetch(`${SUPABASE_URL}/rest/v1/change_orders?id=eq.${encodeURIComponent(changeOrderId)}`, {
        method: "PATCH",
        headers: restHeaders,
        body: JSON.stringify({
          docusign_transaction_id: transactionId,
          docusign_signer_email: signerEmail,
        }),
      });

      const [settingsRows, projectRows] = await Promise.all([
        fetch(`${SUPABASE_URL}/rest/v1/settings?user_id=eq.${encodeURIComponent(userId)}&limit=1`, {
          headers: restHeaders,
        }).then((r) => r.json().catch(() => [])),
        fetch(`${SUPABASE_URL}/rest/v1/projects?id=eq.${encodeURIComponent(co.project_id)}&limit=1`, {
          headers: restHeaders,
        }).then((r) => r.json().catch(() => [])),
      ]);
      const settings = Array.isArray(settingsRows) ? settingsRows[0] : null;
      const project = Array.isArray(projectRows) ? projectRows[0] : null;
      const companyName = String(settings?.company_name || "Organic Finishes LLC");

      const html = buildChangeOrderHtml({
        companyName,
        clientName: signerName,
        projectName: String(project?.name || "Project"),
        description: String(co.description || "Scope Change"),
        amount: Number(co.amount || 0),
        agreedOn: String(co.agreed_on || ""),
        notes: String(co.notes || ""),
      });

      const envelopePayload = {
        emailSubject: `Change Order for Signature — ${project?.name || signerName} (${companyName})`,
        emailBlurb: `Please review and sign this change order authorization from ${companyName}.`,
        status: "sent",
        transactionId,
        documents: [
          {
            documentBase64: utf8ToBase64(html),
            name: `Organic_Finishes_ChangeOrder_${changeOrderId.slice(0, 8)}.html`,
            fileExtension: "html",
            documentId: "1",
          },
        ],
        recipients: {
          signers: [
            {
              email: signerEmail,
              name: signerName,
              recipientId: "1",
              routingOrder: "1",
              tabs: {
                signHereTabs: [{ anchorString: "/sn1/", anchorUnits: "pixels", anchorXOffset: "0", anchorYOffset: "4" }],
                dateSignedTabs: [{ anchorString: "/ds1/", anchorUnits: "pixels", anchorXOffset: "0", anchorYOffset: "4" }],
              },
            },
          ],
        },
      };

      const dsResp = await fetch(`${apiBase}/envelopes`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(envelopePayload),
      });
      const dsData = await dsResp.json().catch(() => ({}));
      if (!dsResp.ok || !dsData?.envelopeId) {
        return json(dsResp.status || 502, {
          error: String(dsData?.message || dsData?.errorCode || "DocuSign envelope creation failed"),
          transactionId,
        });
      }

      const sentAt = new Date().toISOString();
      await fetch(`${SUPABASE_URL}/rest/v1/change_orders?id=eq.${encodeURIComponent(changeOrderId)}`, {
        method: "PATCH",
        headers: restHeaders,
        body: JSON.stringify({
          docusign_envelope_id: dsData.envelopeId,
          docusign_status: dsData.status || "sent",
          docusign_signer_email: signerEmail,
          docusign_sent_at: sentAt,
        }),
      });

      return json(200, {
        envelopeId: dsData.envelopeId,
        status: dsData.status || "sent",
        signerEmail,
        sentAt,
        environment: dsEnv,
      });
    }

    // 5. Refresh envelope status (with transaction_ids reconciliation if envelopeId was lost)
    if (action === "refresh_status") {
      const recordType = body.recordType === "change_order" ? "change_orders" : "estimates";
      const recordId = String(body.recordId ?? "").trim();
      if (!recordId) return json(400, { error: "recordId is required" });

      const recResp = await fetch(
        `${SUPABASE_URL}/rest/v1/${recordType}?id=eq.${encodeURIComponent(recordId)}&select=*`,
        { headers: restHeaders },
      );
      const rows = await recResp.json().catch(() => []);
      const rec = Array.isArray(rows) ? rows[0] : null;
      if (!rec || rec.user_id !== userId) return json(404, { error: "Record not found" });

      let envelopeId = String(rec.docusign_envelope_id ?? "").trim();
      let latestStatus = String(rec.docusign_status ?? "");
      let completedAt: string | null = rec.docusign_completed_at ?? null;

      if (!envelopeId && rec.docusign_transaction_id) {
        // Reconcile via documented transaction_ids lookup (valid for 7 days in DocuSign)
        const listResp = await fetch(
          `${apiBase}/envelopes?transaction_ids=${encodeURIComponent(rec.docusign_transaction_id)}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        const listData = await listResp.json().catch(() => ({}));
        const found = Array.isArray(listData?.envelopes) ? listData.envelopes[0] : null;
        if (!found?.envelopeId) {
          return json(404, {
            error:
              "No envelope found for the saved transaction_id (DocuSign lookup window is 7 days). Check your DocuSign Sent folder manually before retrying.",
          });
        }
        envelopeId = String(found.envelopeId);
        latestStatus = String(found.status ?? "sent");
        completedAt = found.completedDateTime ?? null;
      } else if (envelopeId) {
        const envResp = await fetch(`${apiBase}/envelopes/${encodeURIComponent(envelopeId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const envData = await envResp.json().catch(() => ({}));
        if (!envResp.ok) {
          return json(envResp.status || 502, {
            error: String(envData?.message || "Failed to fetch DocuSign envelope status"),
          });
        }
        latestStatus = String(envData.status ?? latestStatus);
        completedAt = envData.completedDateTime ?? completedAt;
      } else {
        return json(400, { error: "No DocuSign envelope or transaction ID on this record yet." });
      }

      const patch: Record<string, unknown> = {
        docusign_envelope_id: envelopeId,
        docusign_status: latestStatus,
      };
      if (completedAt) patch.docusign_completed_at = completedAt;
      if (latestStatus.toLowerCase() === "completed") {
        patch.status = "Approved";
      }

      await fetch(`${SUPABASE_URL}/rest/v1/${recordType}?id=eq.${encodeURIComponent(recordId)}`, {
        method: "PATCH",
        headers: restHeaders,
        body: JSON.stringify(patch),
      });

      return json(200, {
        envelopeId,
        status: latestStatus,
        completedAt,
        autoApproved: latestStatus.toLowerCase() === "completed",
      });
    }

    return json(400, { error: `Unknown action: ${action}` });
  } catch (err) {
    return json(500, {
      error: err instanceof Error ? err.message : "DocuSign request failed",
    });
  }
});
