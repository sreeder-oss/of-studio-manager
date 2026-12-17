import { describe, it, expect } from 'vitest';
import {
  readDocuSignFields,
  formatDocuSignStatus,
  getDocuSignWebhookUrl,
} from '@/lib/docusign';

describe('DocuSign helpers', () => {
  it('safely reads DocuSign columns from an estimate or change_order row', () => {
    const empty = readDocuSignFields({ id: 'est-1' });
    expect(empty.envelopeId).toBeNull();
    expect(empty.status).toBeNull();
    expect(empty.transactionId).toBeNull();

    const populated = readDocuSignFields({
      docusign_envelope_id: 'env-123',
      docusign_status: 'completed',
      docusign_signer_email: 'client@example.com',
      docusign_sent_at: '2026-12-17T10:00:00Z',
      docusign_completed_at: '2026-12-17T12:00:00Z',
      docusign_transaction_id: 'tx-456',
    });
    expect(populated.envelopeId).toBe('env-123');
    expect(populated.status).toBe('completed');
    expect(populated.signerEmail).toBe('client@example.com');
    expect(populated.transactionId).toBe('tx-456');
  });

  it('formats DocuSign envelope statuses with proper tones', () => {
    expect(formatDocuSignStatus('completed')).toEqual({ label: 'Signed (Completed)', tone: 'green' });
    expect(formatDocuSignStatus('sent')).toEqual({ label: 'Sent for Signature', tone: 'amber' });
    expect(formatDocuSignStatus('delivered')).toEqual({ label: 'Viewed by Client', tone: 'amber' });
    expect(formatDocuSignStatus('declined')).toEqual({ label: 'Declined', tone: 'red' });
    expect(formatDocuSignStatus('voided')).toEqual({ label: 'Voided', tone: 'red' });
    expect(formatDocuSignStatus(null)).toEqual({ label: 'Not Sent', tone: 'muted' });
  });

  it('builds the public DocuSign Connect 2.0 webhook URL', () => {
    const url = getDocuSignWebhookUrl();
    expect(url).toMatch(/^https:\/\/.+\/functions\/v1\/docusign-webhook$/);
  });
});
