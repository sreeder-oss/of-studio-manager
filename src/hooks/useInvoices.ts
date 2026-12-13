import { parseLocalDate, todayLocal, daysFromTodayLocal } from '@/lib/utils';
import { recomputeInvoiceFromLedger, type PaymentMethod } from '@/hooks/useInvoicePayments';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { useAuthReady } from '@/hooks/useAuthReady';
import { buildUpdatePayload } from '@/hooks/useEstimates';

export type DbInvoice = Database['public']['Tables']['invoices']['Row'];
export type DbInvoiceInsert = Database['public']['Tables']['invoices']['Insert'];

export const useInvoices = () => {
  const { user, isReady } = useAuthReady();

  return useQuery({
    queryKey: ['invoices', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('invoices').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: isReady && !!user,
  });
};

export const useInvoice = (id: string) => {
  const { user, isReady } = useAuthReady();

  return useQuery({
    queryKey: ['invoices', id, user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('invoices').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: isReady && !!user && !!id,
  });
};

export const useSaveInvoice = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (invoice: Partial<DbInvoice>): Promise<DbInvoice> => {
      const payload = {
        contact_id: invoice.contact_id ?? null,
        project_id: invoice.project_id ?? null,
        estimate_id: invoice.estimate_id ?? null,
        invoice_number: invoice.invoice_number ?? null,
        status: invoice.status ?? 'draft',
        line_items: invoice.line_items ?? [],
        subtotal: invoice.subtotal ?? 0,
        tax_rate: invoice.tax_rate ?? 0,
        tax_amount: invoice.tax_amount ?? invoice.tax_applied ?? 0,
        tax_applied: invoice.tax_applied ?? 0,
        total: invoice.total ?? 0,
        due_date: invoice.due_date ?? null,
        paid: invoice.paid ?? false,
        paid_date: invoice.paid_date ?? null,
        notes: invoice.notes ?? null,
        terms: invoice.terms ?? null,
      };
      if (invoice.id) {
        const { data, error } = await supabase.from('invoices').update(buildUpdatePayload(invoice, Object.keys(payload))).eq('id', invoice.id).select().single();
        if (error) throw error;
        return data;
      }
      const { data, error } = await supabase.from('invoices').insert(payload as DbInvoiceInsert).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: (row) => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      if (row?.id) qc.invalidateQueries({ queryKey: ['invoices', row.id] });
    },
  });
};

/** Next sequential invoice number (INV-0001 style) from existing numbers. */
export function nextInvoiceNumber(existing: (string | null | undefined)[]): string {
  const max = existing.reduce((m, n) => {
    const match = /(\d+)\s*$/.exec(n || '');
    return match ? Math.max(m, parseInt(match[1], 10)) : m;
  }, 0);
  return `INV-${String(max + 1).padStart(4, '0')}`;
}

type DbEstimateRow = Database['public']['Tables']['estimates']['Row'];

/** Pure: the invoice row created from an estimate. Nothing is credited as paid. */
export function conversionInsert(estimate: DbEstimateRow, invoice_number: string, today = Date.now()): DbInvoiceInsert {
  const tax = Number(estimate.tax_amount || 0);
  return {
    estimate_id: estimate.id,
    project_id: estimate.project_id,
    contact_id: estimate.contact_id,
    line_items: estimate.line_items,
    subtotal: Number(estimate.subtotal || 0), tax_rate: Number(estimate.tax_rate || 0), tax_amount: tax, tax_applied: tax,
    total: Number(estimate.total || 0),
    deposit_applied: 0,
    invoice_number,
    status: 'draft',
    notes: estimate.notes, terms: estimate.terms,
    due_date: daysFromTodayLocal(30),
  } as DbInvoiceInsert;
}

export type ReceivedDeposit = { amount: number; paid_on: string; method: PaymentMethod; reference?: string | null };

/** Convert an estimate to a draft invoice, or return the existing invoice for it. */
export const useConvertEstimateToInvoice = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ estimate, deposit }: { estimate: DbEstimateRow; deposit?: ReceivedDeposit | null }): Promise<{ id: string; existed: boolean }> => {
      const { data: found, error: findErr } = await supabase.from('invoices')
        .select('id').eq('estimate_id', estimate.id).order('created_at').limit(1).maybeSingle();
      if (findErr) throw findErr;
      if (found) return { id: found.id, existed: true };

      const { data: nums, error: numErr } = await supabase.from('invoices').select('invoice_number');
      if (numErr) throw numErr;
      const invoice_number = nextInvoiceNumber((nums || []).map(r => r.invoice_number));
      const { data: inv, error } = await supabase.from('invoices').insert(conversionInsert(estimate, invoice_number)).select('id').single();
      if (error) throw error;

      if (deposit && deposit.amount > 0) {
        const { error: payErr } = await supabase.from('invoice_payments').insert({
          invoice_id: inv.id, amount: Math.round(deposit.amount * 100) / 100, paid_on: deposit.paid_on,
          method: deposit.method, reference: deposit.reference || null, note: 'Deposit',
        });
        if (payErr) throw payErr;
        await recomputeInvoiceFromLedger(inv.id);
      }

      const { error: estErr } = await supabase.from('estimates').update({ status: 'Invoiced' }).eq('id', estimate.id);
      if (estErr) throw estErr;
      return { id: inv.id, existed: false };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['estimates'] });
      qc.invalidateQueries({ queryKey: ['invoice_payments'] });
    },
  });
};

/** Pure helper: new amount_paid + status after recording a payment. */
export function applyPayment(
  inv: { total: number; amount_paid: number; deposit_applied: number },
  amount: number,
) {
  const amount_paid = +(Number(inv.amount_paid || 0) + amount).toFixed(2);
  const balance = +(Number(inv.total || 0) - amount_paid - Number(inv.deposit_applied || 0)).toFixed(2);
  const status = balance <= 0 ? 'paid' : amount_paid > 0 ? 'partial' : 'sent';
  return { amount_paid, balance, status };
}

export const useRecordInvoicePayment = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ invoice, amount }: { invoice: DbInvoice; amount: number }) => {
      if (!(amount > 0)) throw new Error('Payment amount must be greater than 0');
      const { amount_paid, status } = applyPayment(
        { total: Number(invoice.total), amount_paid: Number(invoice.amount_paid), deposit_applied: Number(invoice.deposit_applied) },
        amount,
      );
      const paid = status === 'paid';
      const { data, error } = await supabase.from('invoices')
        .update({ amount_paid, status, paid, paid_date: paid ? todayLocal() : null })
        .eq('id', invoice.id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['invoices'] }),
  });
};

export const useDeleteInvoice = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('invoices').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['invoices'] }),
  });
};
