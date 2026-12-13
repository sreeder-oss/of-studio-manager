import { describe, it, expect, beforeEach } from 'vitest';
import {
  estimateStripeFee,
  paymentModeLabel,
  getStripeWebhookUrl,
  saveCachedPayLink,
  getCachedPayLink,
  clearCachedPayLink,
} from '@/lib/stripePayments';

describe('stripePayments helpers', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('caps US Bank Account (ACH) fee at $5.00 while computing 0.8% below $625', () => {
    expect(estimateStripeFee(500)).toEqual({ achFee: 4, cardFee: 14.8 });
    expect(estimateStripeFee(625)).toEqual({ achFee: 5, cardFee: 18.43 });
    expect(estimateStripeFee(10000)).toEqual({ achFee: 5, cardFee: 290.3 });
    expect(estimateStripeFee(0)).toEqual({ achFee: 0, cardFee: 0 });
    expect(estimateStripeFee(-100)).toEqual({ achFee: 0, cardFee: 0 });
  });

  it('returns clear labels for payment modes', () => {
    expect(paymentModeLabel('ach_only')).toContain('ACH');
    expect(paymentModeLabel('ach_only')).toContain('$5');
    expect(paymentModeLabel('ach_and_card')).toContain('Card');
  });

  it('builds a valid stripe-webhook endpoint URL', () => {
    const url = getStripeWebhookUrl();
    expect(url).toMatch(/^https:\/\/.+\/functions\/v1\/stripe-webhook$/);
  });

  it('persists, reads, and clears cached pay links per invoice', () => {
    expect(getCachedPayLink('inv-1')).toBeNull();
    const saved = saveCachedPayLink('inv-1', {
      url: 'https://checkout.stripe.com/c/pay/cs_test_123',
      sessionId: 'cs_test_123',
      amount: 4500,
      paymentMode: 'ach_only',
      livemode: false,
    });
    expect(saved.createdAt).toBeTruthy();
    expect(getCachedPayLink('inv-1')?.url).toBe('https://checkout.stripe.com/c/pay/cs_test_123');
    expect(getCachedPayLink('inv-2')).toBeNull();

    clearCachedPayLink('inv-1');
    expect(getCachedPayLink('inv-1')).toBeNull();
  });
});
