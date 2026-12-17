const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-docusign-signature-1",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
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

async function verifyConnectHmac(rawBody: string, signatureHeader: string, hmacKey: string): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(hmacKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  const bytes = new Uint8Array(mac);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const expectedBase64 = btoa(bin);
  return timingSafeEqual(expectedBase64, signatureHeader.trim());
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const HMAC_KEY = (Deno.env.get("DOCUSIGN_CONNECT_HMAC_KEY") ?? "").trim();

  if (!HMAC_KEY) {
    return json(503, { error: "DOCUSIGN_CONNECT_HMAC_KEY is not configured" });
  }

  const rawBody = await req.text();
  const sigHeader = req.headers.get("x-docusign-signature-1") ?? "";
  if (!sigHeader || !(await verifyConnectHmac(rawBody, sigHeader, HMAC_KEY))) {
    return json(401, { error: "Invalid DocuSign Connect HMAC signature" });
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json(400, { error: "Invalid JSON payload" });
  }

  const data = (payload.data ?? {}) as Record<string, unknown>;
  const summary = (data.envelopeSummary ?? {}) as Record<string, unknown>;
  const envelopeId = String(data.envelopeId ?? summary.envelopeId ?? "").trim();
  const status = String(summary.status ?? "").trim().toLowerCase();
  const completedAt = typeof summary.completedDateTime === "string" ? summary.completedDateTime : null;

  if (!envelopeId || !status) {
    return json(200, { received: true, ignored: true });
  }

  const patch: Record<string, unknown> = { docusign_status: status };
  if (completedAt) patch.docusign_completed_at = completedAt;
  if (status === "completed") {
    patch.status = "Approved";
    if (!completedAt) patch.docusign_completed_at = new Date().toISOString();
  }

  const serviceHeaders = {
    Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    apikey: SERVICE_ROLE_KEY,
    "Content-Type": "application/json",
    Prefer: "return=representation",
  };

  const [estRes, coRes] = await Promise.all([
    fetch(`${SUPABASE_URL}/rest/v1/estimates?docusign_envelope_id=eq.${encodeURIComponent(envelopeId)}`, {
      method: "PATCH",
      headers: serviceHeaders,
      body: JSON.stringify(patch),
    }).then((r) => r.json().catch(() => [])),
    fetch(`${SUPABASE_URL}/rest/v1/change_orders?docusign_envelope_id=eq.${encodeURIComponent(envelopeId)}`, {
      method: "PATCH",
      headers: serviceHeaders,
      body: JSON.stringify(patch),
    }).then((r) => r.json().catch(() => [])),
  ]);

  return json(200, {
    received: true,
    envelopeId,
    status,
    estimatesUpdated: Array.isArray(estRes) ? estRes.length : 0,
    changeOrdersUpdated: Array.isArray(coRes) ? coRes.length : 0,
  });
});
