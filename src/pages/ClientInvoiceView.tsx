import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Landmark,
  FileDown,
  Phone,
  Mail,
  Shield,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import {
  fetchPortalInvoice,
  startPortalInvoicePayment,
  extractPortalLineItems,
  buildClientInvoiceUrl,
  type PortalInvoiceResponse,
} from '@/lib/clientPortal';
import { parseLocalDate } from '@/lib/utils';
import { toast } from 'sonner';

const fmt = (n: number) =>
  `$${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const ClientInvoiceView: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PortalInvoiceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [startingPay, setStartingPay] = useState(false);

  useEffect(() => {
    if (!token) {
      setError('Invalid invoice link.');
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    fetchPortalInvoice(token)
      .then((res) => {
        if (active) {
          setData(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Invoice not found');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handlePayNow = async () => {
    if (!token) return;
    setStartingPay(true);
    try {
      const checkoutUrl = await startPortalInvoicePayment(token);
      window.location.href = checkoutUrl;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not open Stripe Checkout');
      setStartingPay(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!data || !token) return;
    try {
      const { coerceToInvoiceDoc, downloadInvoicePdf } = await import('@/lib/invoicePdf');
      const inv = data.invoice;
      const doc = coerceToInvoiceDoc(inv.line_items, {
        invoice_number: inv.invoice_number || '',
        title: data.client?.name ? `Invoice — ${data.client.name}` : 'Invoice',
        client_name: data.client?.name || '',
        project_address: data.client?.address || '',
        invoice_date: inv.created_at?.split('T')[0] || '',
        due_date: inv.due_date || '',
        subtotal: inv.subtotal,
        tax_applied: inv.tax_applied,
        total: inv.total,
        paid: inv.paid,
        paid_date: inv.paid_date,
        deposit_applied: inv.deposit_applied,
        payments: data.payments.map((p) => ({
          date: p.paid_on,
          method: p.method,
          reference: p.reference,
          amount: Number(p.amount),
        })),
      });
      if (!doc) return;
      downloadInvoicePdf(doc, {
        payee: {
          payee_name: data.company.payee_name,
          zelle_contact: data.company.zelle_contact,
          stripe_pay_url: inv.balance_due > 0 ? buildClientInvoiceUrl(token) : null,
        },
      });
      toast.success('Invoice PDF downloaded');
    } catch {
      toast.error('Could not generate PDF');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 size={16} className="animate-spin text-primary" /> Loading your invoice…
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-card border border-border rounded-2xl p-8 text-center space-y-3">
          <AlertCircle size={28} className="mx-auto text-muted-foreground" />
          <h1 className="font-serif text-xl text-foreground">Invoice Unavailable</h1>
          <p className="text-sm text-muted-foreground">
            {error || 'This invoice link may have expired or been removed.'}
          </p>
          <p className="text-xs text-muted-foreground pt-2">
            Contact Organic Finishes LLC at{' '}
            <a href="tel:4058160750" className="text-primary hover:underline">(405) 816-0750</a>
          </p>
        </div>
      </div>
    );
  }

  const { company, client, projectName, invoice, payments, stripeEnabled } = data;
  const lineItems = extractPortalLineItems(invoice.line_items);
  const isPaid = invoice.paid || invoice.balance_due <= 0.005;
  const isPartial = !isPaid && invoice.amount_paid > 0;

  return (
    <div className="min-h-screen bg-background text-foreground py-8 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto space-y-5">
        {/* Studio Header */}
        <header className="bg-card border border-border rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-border">
            <div className="space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-primary">
                {company.company_name}
              </p>
              <p className="text-xs text-muted-foreground">
                Architectural Plaster &amp; Mineral Finishes
              </p>
              {company.company_address && (
                <p className="text-[11px] text-muted-foreground/80">{company.company_address}</p>
              )}
            </div>
            <div className="sm:text-right space-y-1.5">
              <p className="font-serif text-2xl text-foreground leading-none">
                Invoice{invoice.invoice_number ? ` ${invoice.invoice_number}` : ''}
              </p>
              <span
                className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest px-2.5 py-1 rounded-full border ${
                  isPaid
                    ? 'bg-primary/10 text-primary border-primary/25'
                    : 'bg-warning/10 text-warning border-warning/25'
                }`}
              >
                {isPaid ? <CheckCircle2 size={11} /> : <Clock size={11} />}
                {isPaid ? 'Paid in Full' : isPartial ? 'Partially Paid' : 'Balance Due'}
              </span>
            </div>
          </div>

          {/* Client & Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-5">
            <div className="bg-accent/50 rounded-xl p-3.5 border border-border">
              <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">Bill To</p>
              <p className="text-sm font-semibold text-foreground mt-1">{client?.name || 'Valued Client'}</p>
              {client?.address && <p className="text-[11px] text-muted-foreground mt-0.5">{client.address}</p>}
              {projectName && <p className="text-[11px] text-primary mt-0.5">Project: {projectName}</p>}
            </div>
            <div className="bg-accent/50 rounded-xl p-3.5 border border-border">
              <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">Issued</p>
              <p className="text-sm text-foreground mt-1">
                {invoice.created_at
                  ? new Date(invoice.created_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })
                  : '—'}
              </p>
            </div>
            <div className="bg-accent/50 rounded-xl p-3.5 border border-border">
              <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">Due Date</p>
              <p className="text-sm text-foreground mt-1">
                {invoice.due_date
                  ? parseLocalDate(invoice.due_date).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })
                  : 'Upon Receipt'}
              </p>
            </div>
          </div>

          {/* Line Items */}
          <div className="mt-6 space-y-2">
            <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">
              Scope &amp; Itemized Work
            </p>
            <div className="rounded-xl border border-border overflow-hidden divide-y divide-border">
              {lineItems.length === 0 ? (
                <div className="p-4 text-xs text-muted-foreground italic">Architectural finish services</div>
              ) : (
                lineItems.map((item, idx) => (
                  <div key={idx} className="p-3.5 bg-accent/30 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm text-foreground font-medium">{item.description}</p>
                      {item.detail && <p className="text-[11px] text-muted-foreground">{item.detail}</p>}
                    </div>
                    <p className="font-serif font-bold text-foreground text-sm tabular-nums shrink-0">
                      {fmt(item.amount)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Totals */}
          <div className="mt-5 pt-4 border-t border-border space-y-1.5">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Subtotal</span>
              <span className="tabular-nums">{fmt(invoice.subtotal)}</span>
            </div>
            {invoice.tax_applied > 0 && (
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Tax</span>
                <span className="tabular-nums">{fmt(invoice.tax_applied)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm text-foreground font-semibold pt-1">
              <span>Total</span>
              <span className="tabular-nums">{fmt(invoice.total)}</span>
            </div>
            {invoice.deposit_applied > 0 && (
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Deposit Applied</span>
                <span className="tabular-nums">-{fmt(invoice.deposit_applied)}</span>
              </div>
            )}
            {invoice.amount_paid > 0 && (
              <div className="flex justify-between text-xs text-primary">
                <span>Payments Received</span>
                <span className="tabular-nums">-{fmt(invoice.amount_paid)}</span>
              </div>
            )}
            <div className="flex justify-between items-baseline pt-2 border-t border-border">
              <span className="text-xs font-bold uppercase tracking-widest text-foreground">
                Balance Due
              </span>
              <span className="font-serif text-2xl font-bold text-primary tabular-nums">
                {fmt(isPaid ? 0 : invoice.balance_due)}
              </span>
            </div>
          </div>

          {/* Primary Payment CTA */}
          {!isPaid && stripeEnabled && (
            <div className="mt-6 pt-5 border-t border-border space-y-3">
              <button
                type="button"
                onClick={handlePayNow}
                disabled={startingPay}
                className="w-full bg-primary text-primary-foreground py-3.5 px-5 rounded-xl font-bold text-xs uppercase tracking-widest shadow-glow hover:opacity-95 disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {startingPay ? (
                  <>
                    <Loader2 size={15} className="animate-spin" /> Opening Secure Checkout…
                  </>
                ) : (
                  <>
                    <Landmark size={15} /> Pay {fmt(invoice.balance_due)} Online Now
                  </>
                )}
              </button>
              <p className="text-[11px] text-center text-muted-foreground">
                {invoice.payment_mode === 'ach_and_card'
                  ? 'Secure Stripe checkout · Pay via US Bank Account (ACH) or Credit / Debit Card'
                  : 'Secure Stripe checkout · Pay directly via US Bank Account (instant bank login)'}
              </p>
            </div>
          )}

          {/* Check / Zelle & PDF Download */}
          <div className="mt-5 pt-4 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 text-xs text-muted-foreground">
              <p className="text-[9px] font-bold uppercase tracking-widest text-foreground">
                Other Payment Options
              </p>
              <p>Check payable to: <span className="text-foreground font-medium">{company.payee_name}</span></p>
              {company.zelle_contact && (
                <p>Zelle transfer: <span className="text-foreground font-medium">{company.zelle_contact}</span></p>
              )}
            </div>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="shrink-0 bg-accent hover:bg-accent/80 border border-border text-foreground py-2.5 px-4 rounded-xl text-[10px] font-bold uppercase tracking-widest inline-flex items-center justify-center gap-2"
            >
              <FileDown size={14} /> Download PDF
            </button>
          </div>

          {/* Payment History */}
          {payments.length > 0 && (
            <div className="mt-5 pt-4 border-t border-border space-y-2">
              <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">
                Payment History
              </p>
              {payments.map((p) => (
                <div
                  key={p.id}
                  className="bg-accent/40 rounded-xl px-3.5 py-2 border border-border flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-foreground">{parseLocalDate(p.paid_on).toLocaleDateString()}</span>
                    <span className="text-muted-foreground">{p.method || 'Payment'}</span>
                  </div>
                  <span className="font-semibold text-primary tabular-nums">{fmt(p.amount)}</span>
                </div>
              ))}
            </div>
          )}
        </header>

        {/* Terms & Contact Footer */}
        <footer className="bg-card/60 border border-border rounded-2xl p-5 space-y-3 text-center">
          {invoice.terms && (
            <div className="text-left space-y-1.5 pb-3 border-b border-border">
              <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-muted-foreground">
                <Shield size={11} className="text-primary" /> Terms &amp; Conditions
              </div>
              <p className="text-[11px] text-muted-foreground whitespace-pre-line leading-relaxed">
                {invoice.terms}
              </p>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-5 text-xs text-muted-foreground">
            <a href="tel:4058160750" className="inline-flex items-center gap-1.5 text-primary hover:underline">
              <Phone size={12} /> (405) 816-0750
            </a>
            <a href="mailto:contact@organicfinishesllc.org" className="inline-flex items-center gap-1.5 text-primary hover:underline">
              <Mail size={12} /> contact@organicfinishesllc.org
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
};

export default ClientInvoiceView;
