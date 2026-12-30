import { describe, it, expect } from 'vitest';
import {
  buildClientInvoiceUrl,
  buildClientEstimateUrl,
  extractPortalLineItems,
} from '@/lib/clientPortal';

describe('clientPortal helpers', () => {
  it('builds clean branded public invoice and proposal URLs', () => {
    expect(buildClientInvoiceUrl('abc123def456', 'https://app.organicfinishesllc.org')).toBe(
      'https://app.organicfinishesllc.org/pay/abc123def456',
    );
    expect(buildClientEstimateUrl('abc123def456', 'https://app.organicfinishesllc.org/')).toBe(
      'https://app.organicfinishesllc.org/proposal/abc123def456',
    );
  });

  it('extracts flat client-facing line items from array rows', () => {
    const items = extractPortalLineItems([
      { id: '1', description: 'Microcement Shower Walls', qty: 180, unit: 'SF', amount: 4500 },
      { id: '2', scope: 'Waterproofing Membrane', total: 950 },
    ]);
    expect(items).toEqual([
      { description: 'Microcement Shower Walls', detail: '180 SF', amount: 4500 },
      { description: 'Waterproofing Membrane', detail: undefined, amount: 950 },
    ]);
  });

  it('extracts client-facing line items from structured EstimateDoc sections', () => {
    const items = extractPortalLineItems({
      sections: [
        {
          label: 'Master Bath',
          lines: [{ description: 'Biolime Plaster', qty: 240, unit: 'SF', total: 5280 }],
          subtotal: 5280,
        },
      ],
    });
    expect(items).toEqual([
      { description: 'Master Bath — Biolime Plaster', detail: '240 SF', amount: 5280 },
    ]);
  });
});
