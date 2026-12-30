export interface PortalCompany {
  company_name: string;
  company_address: string | null;
  license_number: string | null;
  payee_name: string;
  zelle_contact: string | null;
  default_deposit_pct: number;
  terms_text: string | null;
}

export interface PortalClient {
  name: string;
  address: string | null;
}

export interface PortalInvoicePayment {
  id: string;
  amount: number;
  paid_on: string;
  method: string | null;
  reference: string | null;
}

export interface PortalInvoiceResponse {
  type: 'invoice';
  company: PortalCompany;
  client: PortalClient | null;
  projectName: string | null;
  stripeEnabled: boolean;
  invoice: {
    invoice_number: string | null;
    status: string;
    created_at: string | null;
    invoice_date: string | null;
    due_date: string | null;
    subtotal: number;
    tax_rate: number;
    tax_applied: number;
    total: number;
    deposit_applied: number;
    amount_paid: number;
    balance_due: number;
    paid: boolean;
    paid_date: string | null;
    line_items: unknown;
    notes: string | null;
    terms: string | null;
    payment_mode: 'ach_only' | 'ach_and_card';
  };
  payments: PortalInvoicePayment[];
}

export interface PortalEstimateResponse {
  type: 'estimate';
  company: PortalCompany;
  client: PortalClient | null;
  projectName: string | null;
  estimate: {
    estimate_number: string | null;
    status: string;
    created_at: string | null;
    valid_until: string | null;
    subtotal: number;
    tax_rate: number;
    tax_amount: number;
    total: number;
    line_items: unknown;
    notes: string | null;
    terms: string | null;
  };
}

function getPortalEndpoint(): string {
  const base = String(import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  return `${base}/functions/v1/client-portal`;
}

/** Build the public branded Client Invoice link (/pay/:token). */
export function buildClientInvoiceUrl(publicToken: string, origin?: string): string {
  const base = (
    origin ||
    (typeof window !== 'undefined' ? window.location.origin : (import.meta.env.VITE_APP_URL || 'https://app.organicfinishesllc.org'))
  ).replace(/\/+$/, '');
  return `${base}/pay/${encodeURIComponent(publicToken)}`;
}

/** Build the public branded Client Proposal/Estimate link (/proposal/:token). */
export function buildClientEstimateUrl(publicToken: string, origin?: string): string {
  const base = (
    origin ||
    (typeof window !== 'undefined' ? window.location.origin : (import.meta.env.VITE_APP_URL || 'https://app.organicfinishesllc.org'))
  ).replace(/\/+$/, '');
  return `${base}/proposal/${encodeURIComponent(publicToken)}`;
}

/** Extract flat client-facing line items from either an array or structured EstimateDoc/InvoiceDoc object. */
export function extractPortalLineItems(
  raw: unknown,
): { description: string; detail?: string; amount: number }[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .filter((item) => item && typeof item === 'object')
      .map((item) => {
        const obj = item as Record<string, unknown>;
        const desc = String(obj.description || obj.scope || obj.title || obj.area || 'Architectural Finish');
        const qty = Number(obj.qty ?? 0);
        const unit = typeof obj.unit === 'string' && obj.unit ? obj.unit : '';
        const detail = qty > 0 && unit ? `${qty.toLocaleString()} ${unit}` : undefined;
        return {
          description: desc,
          detail,
          amount: Number(obj.amount ?? obj.total ?? obj.line_total ?? 0),
        };
      });
  }
  if (typeof raw === 'object' && Array.isArray((raw as { sections?: unknown[] }).sections)) {
    const sections = (raw as { sections: { label?: string; lines?: Record<string, unknown>[]; subtotal?: number }[] }).sections;
    const out: { description: string; detail?: string; amount: number }[] = [];
    for (const sec of sections) {
      if (Array.isArray(sec.lines) && sec.lines.length > 0) {
        for (const ln of sec.lines) {
          const desc = String(ln.description || ln.item || sec.label || 'Architectural Finish');
          const qty = Number(ln.qty ?? 0);
          const unit = typeof ln.unit === 'string' && ln.unit ? ln.unit : '';
          out.push({
            description: sec.label && desc !== sec.label ? `${sec.label} — ${desc}` : desc,
            detail: qty > 0 && unit ? `${qty.toLocaleString()} ${unit}` : undefined,
            amount: Number(ln.total ?? ln.amount ?? 0),
          });
        }
      } else if (sec.label) {
        out.push({ description: sec.label, amount: Number(sec.subtotal ?? 0) });
      }
    }
    return out;
  }
  return [];
}

export async function fetchPortalInvoice(token: string): Promise<PortalInvoiceResponse> {
  const resp = await fetch(
    `${getPortalEndpoint()}?type=invoice&token=${encodeURIComponent(token)}`,
    { headers: { Accept: 'application/json' } },
  );
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data?.error || 'Invoice not found');
  return data as PortalInvoiceResponse;
}

export async function fetchPortalEstimate(token: string): Promise<PortalEstimateResponse> {
  const resp = await fetch(
    `${getPortalEndpoint()}?type=estimate&token=${encodeURIComponent(token)}`,
    { headers: { Accept: 'application/json' } },
  );
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data?.error || 'Estimate not found');
  return data as PortalEstimateResponse;
}

export async function startPortalInvoicePayment(token: string): Promise<string> {
  const origin =
    typeof window !== 'undefined' ? window.location.origin : (import.meta.env.VITE_APP_URL || 'https://app.organicfinishesllc.org');
  const resp = await fetch(getPortalEndpoint(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ action: 'start_payment', token, origin }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.url) {
    throw new Error(data?.error || 'Unable to start online payment');
  }
  return String(data.url);
}

export async function approvePortalEstimate(
  token: string,
  signerName?: string,
): Promise<{ status: string }> {
  const resp = await fetch(getPortalEndpoint(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ action: 'approve_estimate', token, signerName }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || 'Could not approve estimate');
  }
  return { status: String(data.status || 'Approved') };
}
