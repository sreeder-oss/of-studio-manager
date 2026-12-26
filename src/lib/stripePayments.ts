import { supabase } from '@/integrations/supabase/client';

export type StripePaymentMode = 'ach_only' | 'ach_and_card';

export interface StripeStatusResult {
  configured: boolean;
  mode: 'live' | 'test' | 'unconfigured';
  webhookConfigured: boolean;
}

export interface StripeCheckoutResult {
  url: string;
  sessionId: string;
  amount: number;
  paymentMode: StripePaymentMode;
  livemode: boolean;
}

export interface CachedPayLink extends StripeCheckoutResult {
  createdAt: string;
}

const CACHE_PREFIX = 'of_stripe_pay_link_v1_';

/** Pure: estimate Stripe processing fee for display on the invoice card. */
export function estimateStripeFee(amount: number): { achFee: number; cardFee: number } {
  const safe = Number.isFinite(amount) && amount > 0 ? amount : 0;
  const achFee = Math.round(Math.min(safe * 0.008, 5) * 100) / 100;
  const cardFee = safe > 0 ? Math.round((safe * 0.029 + 0.3) * 100) / 100 : 0;
  return { achFee, cardFee };
}

/** Pure: human-readable label for payment mode. */
export function paymentModeLabel(mode: StripePaymentMode): string {
  return mode === 'ach_only'
    ? 'US Bank Transfer (ACH · $5 max fee)'
    : 'US Bank Transfer (ACH) or Card';
}

/** Build the public Stripe webhook endpoint URL for this Supabase project. */
export function getStripeWebhookUrl(): string {
  const base = (import.meta.env.VITE_SUPABASE_URL || 'https://wwjurediefydrhtbwuhf.supabase.co').replace(/\/+$/, '');
  return `${base}/functions/v1/stripe-webhook`;
}

export function getCachedPayLink(invoiceId: string): CachedPayLink | null {
  if (!invoiceId || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${CACHE_PREFIX}${invoiceId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedPayLink;
    if (!parsed?.url || !parsed?.sessionId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedPayLink(invoiceId: string, link: StripeCheckoutResult): CachedPayLink {
  const entry: CachedPayLink = { ...link, createdAt: new Date().toISOString() };
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(`${CACHE_PREFIX}${invoiceId}`, JSON.stringify(entry));
    }
  } catch {
    // ignore storage quota errors
  }
  return entry;
}

export function clearCachedPayLink(invoiceId: string): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(`${CACHE_PREFIX}${invoiceId}`);
    }
  } catch {
    // ignore
  }
}

async function extractInvokeError(error: unknown): Promise<string> {
  if (error && typeof error === 'object') {
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const body = await ctx.json();
        if (body?.error) return String(body.error);
      } catch {
        // fall through
      }
    }
    if ('message' in error && typeof (error as { message: unknown }).message === 'string') {
      return (error as { message: string }).message;
    }
  }
  return 'Stripe request failed';
}

export async function getStripeStatus(): Promise<StripeStatusResult> {
  const { data, error } = await supabase.functions.invoke('stripe-checkout', {
    body: { action: 'status' },
  });
  if (error) {
    throw new Error(await extractInvokeError(error));
  }
  return {
    configured: Boolean(data?.configured),
    mode: data?.mode === 'live' ? 'live' : data?.mode === 'test' ? 'test' : 'unconfigured',
    webhookConfigured: Boolean(data?.webhookConfigured),
  };
}

export async function createStripePayLink(params: {
  invoiceId: string;
  amount: number;
  paymentMode: StripePaymentMode;
}): Promise<CachedPayLink> {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://of-studio-manager.lovable.app';
  const { data, error } = await supabase.functions.invoke('stripe-checkout', {
    body: {
      action: 'create_session',
      invoiceId: params.invoiceId,
      amount: params.amount,
      paymentMode: params.paymentMode,
      origin,
    },
  });
  if (error || !data?.url) {
    throw new Error(error ? await extractInvokeError(error) : 'No payment URL returned by Stripe');
  }
  const result: StripeCheckoutResult = {
    url: String(data.url),
    sessionId: String(data.sessionId || ''),
    amount: Number(data.amount ?? params.amount),
    paymentMode: data.paymentMode === 'ach_and_card' ? 'ach_and_card' : 'ach_only',
    livemode: Boolean(data.livemode),
  };
  return saveCachedPayLink(params.invoiceId, result);
}
