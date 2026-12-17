import { supabase } from '@/integrations/supabase/client';

export type DocuSignEnv = 'demo' | 'prod' | 'unconfigured';

export interface DocuSignStatusResult {
  configured: boolean;
  environment: DocuSignEnv;
  authMethod: 'jwt' | 'access_token' | 'none';
  accountName?: string;
  baseUri?: string;
  webhookConfigured: boolean;
  error?: string;
}

export interface DocuSignSendResult {
  envelopeId: string;
  status: string;
  signerEmail: string;
  sentAt?: string;
  environment?: 'demo' | 'prod';
  alreadyExisted?: boolean;
}

export interface DocuSignRefreshResult {
  envelopeId: string;
  status: string;
  completedAt: string | null;
  autoApproved: boolean;
}

export interface DocuSignRecordFields {
  envelopeId: string | null;
  status: string | null;
  signerEmail: string | null;
  sentAt: string | null;
  completedAt: string | null;
  transactionId: string | null;
}

/** Extract optional DocuSign columns safely from an estimate or change_order row. */
export function readDocuSignFields(row: unknown): DocuSignRecordFields {
  const r = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>;
  return {
    envelopeId: typeof r.docusign_envelope_id === 'string' && r.docusign_envelope_id ? r.docusign_envelope_id : null,
    status: typeof r.docusign_status === 'string' && r.docusign_status ? r.docusign_status : null,
    signerEmail: typeof r.docusign_signer_email === 'string' && r.docusign_signer_email ? r.docusign_signer_email : null,
    sentAt: typeof r.docusign_sent_at === 'string' && r.docusign_sent_at ? r.docusign_sent_at : null,
    completedAt: typeof r.docusign_completed_at === 'string' && r.docusign_completed_at ? r.docusign_completed_at : null,
    transactionId: typeof r.docusign_transaction_id === 'string' && r.docusign_transaction_id ? r.docusign_transaction_id : null,
  };
}

/** Human-friendly label and badge tone for DocuSign envelope status. */
export function formatDocuSignStatus(status: string | null): { label: string; tone: 'green' | 'amber' | 'red' | 'muted' } {
  const s = (status ?? '').trim().toLowerCase();
  if (s === 'completed') return { label: 'Signed (Completed)', tone: 'green' };
  if (s === 'delivered') return { label: 'Viewed by Client', tone: 'amber' };
  if (s === 'sent') return { label: 'Sent for Signature', tone: 'amber' };
  if (s === 'declined') return { label: 'Declined', tone: 'red' };
  if (s === 'voided') return { label: 'Voided', tone: 'red' };
  if (!s) return { label: 'Not Sent', tone: 'muted' };
  return { label: s.charAt(0).toUpperCase() + s.slice(1), tone: 'muted' };
}

/** Build the public DocuSign Connect 2.0 webhook endpoint URL for this Supabase project. */
export function getDocuSignWebhookUrl(): string {
  const base = (import.meta.env.VITE_SUPABASE_URL || 'https://wwjurediefydrhtbwuhf.supabase.co').replace(/\/+$/, '');
  return `${base}/functions/v1/docusign-webhook`;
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
  return 'DocuSign request failed';
}

export async function getDocuSignStatus(): Promise<DocuSignStatusResult> {
  const { data, error } = await supabase.functions.invoke('docusign-envelopes', {
    body: { action: 'status' },
  });
  if (error) {
    throw new Error(await extractInvokeError(error));
  }
  return {
    configured: Boolean(data?.configured),
    environment: data?.environment === 'prod' ? 'prod' : data?.environment === 'demo' ? 'demo' : 'unconfigured',
    authMethod: data?.authMethod === 'jwt' ? 'jwt' : data?.authMethod === 'access_token' ? 'access_token' : 'none',
    accountName: typeof data?.accountName === 'string' ? data.accountName : undefined,
    baseUri: typeof data?.baseUri === 'string' ? data.baseUri : undefined,
    webhookConfigured: Boolean(data?.webhookConfigured),
    error: typeof data?.error === 'string' ? data.error : undefined,
  };
}

export async function sendEstimateForSignature(params: {
  estimateId: string;
  signerEmail: string;
  signerName: string;
}): Promise<DocuSignSendResult> {
  const { data, error } = await supabase.functions.invoke('docusign-envelopes', {
    body: {
      action: 'send_estimate',
      estimateId: params.estimateId,
      signerEmail: params.signerEmail.trim(),
      signerName: params.signerName.trim() || 'Client',
    },
  });
  if (error) {
    throw new Error(await extractInvokeError(error));
  }
  if (!data?.envelopeId) {
    throw new Error(String(data?.error || 'DocuSign did not return an envelope ID'));
  }
  return data as DocuSignSendResult;
}

export async function sendChangeOrderForSignature(params: {
  changeOrderId: string;
  signerEmail: string;
  signerName: string;
}): Promise<DocuSignSendResult> {
  const { data, error } = await supabase.functions.invoke('docusign-envelopes', {
    body: {
      action: 'send_change_order',
      changeOrderId: params.changeOrderId,
      signerEmail: params.signerEmail.trim(),
      signerName: params.signerName.trim() || 'Client',
    },
  });
  if (error) {
    throw new Error(await extractInvokeError(error));
  }
  if (!data?.envelopeId) {
    throw new Error(String(data?.error || 'DocuSign did not return an envelope ID'));
  }
  return data as DocuSignSendResult;
}

export async function refreshDocuSignStatus(params: {
  recordType: 'estimate' | 'change_order';
  recordId: string;
}): Promise<DocuSignRefreshResult> {
  const { data, error } = await supabase.functions.invoke('docusign-envelopes', {
    body: {
      action: 'refresh_status',
      recordType: params.recordType,
      recordId: params.recordId,
    },
  });
  if (error) {
    throw new Error(await extractInvokeError(error));
  }
  return {
    envelopeId: String(data?.envelopeId ?? ''),
    status: String(data?.status ?? ''),
    completedAt: typeof data?.completedAt === 'string' ? data.completedAt : null,
    autoApproved: Boolean(data?.autoApproved),
  };
}
