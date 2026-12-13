import { parseLocalDate, todayLocal, daysFromTodayLocal } from '@/lib/utils';
import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ChevronLeft, Shield, CheckCircle, Clock, AlertCircle, FileDown, Trash2, Mail, Landmark, Copy, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import { useInvoice, useDeleteInvoice } from '@/hooks/useInvoices';
import { useInvoicePayments, useAddInvoicePayment, useDeleteInvoicePayment, localToday, PAYMENT_METHODS, type PaymentMethod } from '@/hooks/useInvoicePayments';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useContact } from '@/hooks/useContacts';
import { useAIPageContext } from '@/hooks/useAIPageContext';
import { PRIVACY_NOTICE } from '@/lib/legal';
import { useSettings, renderTerms } from '@/hooks/useSettings';
import { openGmailCompose } from '@/lib/gmail';
import { toast } from 'sonner';
import { useProjects } from '@/hooks/useProjects';
import { useChangeOrders, useAddChangeOrdersToInvoice } from '@/hooks/useChangeOrders';
import { supabase } from '@/integrations/supabase/client';
import { useQueryClient } from '@tanstack/react-query';
import {
  createStripePayLink,
  estimateStripeFee,
  getCachedPayLink,
  type CachedPayLink,
  type StripePaymentMode,
} from '@/lib/stripePayments';
import { buildClientInvoiceUrl } from '@/lib/clientPortal';

const InvoiceDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const { data: invoice, isLoading } = useInvoice(id!);
  const { data: contact } = useContact(invoice?.contact_id || '');
  const deleteInvoice = useDeleteInvoice();
  const queryClient = useQueryClient();
  const { data: projects = [] } = useProjects();
  const [savingProject, setSavingProject] = React.useState(false);
  const { data: projectCOs = [] } = useChangeOrders(invoice?.project_id);
  const addCOs = useAddChangeOrdersToInvoice();
  const pendingCOs = projectCOs.filter(c => c.status === 'Approved' && !c.invoice_id);
  const pendingCOTotal = Math.round(pendingCOs.reduce((s, c) => s + Number(c.amount || 0), 0) * 100) / 100;
  const { data: payments = [] } = useInvoicePayments(id!);
  const addPayment = useAddInvoicePayment();
  const deletePayment = useDeleteInvoicePayment();
  const [payAmount, setPayAmount] = React.useState('');
  const [payDate, setPayDate] = React.useState(localToday());
  const [payMethod, setPayMethod] = React.useState<PaymentMethod | ''>('');
  const [payRef, setPayRef] = React.useState('');
  const [toDelete, setToDelete] = React.useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = React.useState(false);
  const amountRef = React.useRef<HTMLInputElement>(null);

  const [stripeMode, setStripeMode] = React.useState<StripePaymentMode>('ach_only');
  const [stripeAmount, setStripeAmount] = React.useState('');
  const [stripeLink, setStripeLink] = React.useState<CachedPayLink | null>(null);
  const [creatingStripeLink, setCreatingStripeLink] = React.useState(false);

  React.useEffect(() => {
    if (!invoice?.id) return;
    const invAny = invoice as unknown as Record<string, unknown>;
    const dbUrl = typeof invAny.stripe_checkout_url === 'string' ? invAny.stripe_checkout_url : '';
    const dbMode = invAny.stripe_payment_mode === 'ach_and_card' ? 'ach_and_card' : 'ach_only';
    const cached = getCachedPayLink(invoice.id);
    if (cached && (!dbUrl || cached.url === dbUrl)) {
      setStripeLink(cached);
      setStripeMode(cached.paymentMode);
    } else if (dbUrl) {
      setStripeLink({
        url: dbUrl,
        sessionId: typeof invAny.stripe_session_id === 'string' ? invAny.stripe_session_id : '',
        amount: Number(invoice.balance_due ?? invoice.total ?? 0),
        paymentMode: dbMode,
        livemode: !dbUrl.includes('/test_'),
        createdAt: invoice.updated_at || new Date().toISOString(),
      });
      setStripeMode(dbMode);
    } else {
      setStripeLink(null);
    }
    const bal = Number(invoice.balance_due ?? invoice.total ?? 0);
    setStripeAmount(bal > 0 ? bal.toFixed(2) : '');
  }, [invoice?.id, invoice?.balance_due, invoice?.total]);

  const handleGenerateStripeLink = async () => {
    if (!invoice) return;
    const amt = parseFloat(stripeAmount);
    if (!(amt >= 0.5)) {
      toast.error('Enter an online payment amount of at least $0.50');
      return;
    }
    setCreatingStripeLink(true);
    try {
      const link = await createStripePayLink({
        invoiceId: invoice.id,
        amount: amt,
        paymentMode: stripeMode,
      });
      setStripeLink(link);
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      toast.success(
        link.livemode
          ? 'Stripe Pay Link created — ready to copy or email!'
          : 'Stripe Test Pay Link created — ready to preview!',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create Stripe Pay Link';
      toast.error(msg);
    } finally {
      setCreatingStripeLink(false);
    }
  };

  const handleCopyStripeLink = async () => {
    if (!stripeLink?.url) return;
    try {
      await navigator.clipboard.writeText(stripeLink.url);
      toast.success('Payment link copied to clipboard');
    } catch {
      toast.error('Could not copy automatically — select the link below');
    }
  };

  const recordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoice) return;
    const amount = parseFloat(payAmount);
    if (!(amount > 0)) { toast.error('Enter a payment amount'); return; }
    if (!payMethod) { toast.error('Choose a payment method'); return; }
    if (!payDate) { toast.error('Enter the payment date'); return; }
    try {
      const s = await addPayment.mutateAsync({ invoice_id: invoice.id, amount, paid_on: payDate, method: payMethod, reference: payRef.trim() });
      setPayAmount(''); setPayRef(''); setPayMethod(''); setPayDate(localToday());
      toast.success(s.status === 'paid' ? 'Paid in full' : 'Payment recorded');
    } catch { /* global toast */ }
  };

  const confirmDeletePayment = async () => {
    if (!invoice || !toDelete) return;
    try {
      await deletePayment.mutateAsync({ id: toDelete, invoice_id: invoice.id });
      toast.success('Payment deleted');
    } catch { /* global toast */ }
    setToDelete(null);
  };

  const confirmDeleteInvoice = async () => {
    if (!invoice) return;
    try {
      await deleteInvoice.mutateAsync(invoice.id);
      toast.success('Invoice deleted');
      navigate('/invoices');
    } catch { toast.error('Failed to delete invoice'); }
  };

  useAIPageContext(invoice ? {
    kind: 'invoice', id: invoice.id,
    total: Number(invoice.total ?? 0),
    paid: invoice.paid, due_date: invoice.due_date,
  } : null);

  if (isLoading) return <div className="text-center py-20 text-muted-foreground text-sm">Loading...</div>;

  if (!invoice) {
    return (
      <div className="text-center py-20 max-w-2xl mx-auto">
        <p className="text-muted-foreground text-sm">Invoice not found.</p>
        <button onClick={() => navigate('/invoices')} className="text-primary text-xs mt-2 hover:underline">Back to Invoices</button>
      </div>
    );
  }

  const items = Array.isArray(invoice.line_items) ? invoice.line_items as any[] : [];
  const subtotal = Number(invoice.subtotal || 0);
  const taxApplied = Number(invoice.tax_applied || 0);
  const total = Number(invoice.total || 0);

  const getStatusInfo = () => {
    const isOverdue = invoice.status === 'overdue' || (invoice.status !== 'paid' && invoice.due_date && invoice.due_date.slice(0, 10) < todayLocal());
    if (invoice.status === 'partial' && !isOverdue) return { label: 'Partial', classes: 'bg-warning/10 text-warning border-warning/20', icon: <Clock size={10} className="mr-1" /> };
    if (invoice.status === 'paid') return { label: 'Paid', classes: 'bg-primary/10 text-primary border-primary/20', icon: <CheckCircle size={10} className="mr-1" /> };
    if (isOverdue) return { label: 'Overdue', classes: 'bg-destructive/10 text-destructive border-destructive/20', icon: <AlertCircle size={10} className="mr-1" /> };
    return { label: 'Pending', classes: 'bg-warning/10 text-warning border-warning/20', icon: <Clock size={10} className="mr-1" /> };
  };

  const status = getStatusInfo();

  const handleDownload = async () => {
    try {
      const { coerceToInvoiceDoc, downloadInvoicePdf } = await import('@/lib/invoicePdf');
      const doc = coerceToInvoiceDoc(invoice.line_items, {
        invoice_number: invoice.invoice_number || '',
        title: contact?.name ? `Invoice — ${contact.name}` : 'Invoice',
        client_name: contact?.name || '',
        project_address: contact?.address || '',
        invoice_date: invoice.created_at?.split('T')[0] || '',
        due_date: invoice.due_date || '',
        subtotal: subtotal,
        tax_applied: taxApplied,
        total: total,
        paid: !!invoice.paid,
        paid_date: invoice.paid_date,
        deposit_applied: Number(invoice.deposit_applied || 0),
        payments: [...payments].sort((a, b) => a.paid_on.localeCompare(b.paid_on))
          .map(p => ({ date: p.paid_on, method: p.method, reference: p.reference, amount: Number(p.amount) })),
      });
      if (!doc) { toast.error('Nothing to export'); return; }
      downloadInvoicePdf(doc, {
        payee: {
          payee_name: settings.payee_name,
          zelle_contact: settings.zelle_contact,
          stripe_pay_url: balance > 0 ? clientPortalUrl || stripeLink?.url || null : null,
        },
      });
      toast.success('PDF downloaded');
    } catch (e) {
      console.error(e);
      toast.error('Failed to generate PDF');
    }
  };

  const invAny = invoice as unknown as Record<string, unknown>;
  const publicToken = typeof invAny.public_token === 'string' && invAny.public_token ? invAny.public_token : null;
  const clientPortalUrl = publicToken ? buildClientInvoiceUrl(publicToken) : null;

  const handleSelectStripeMode = async (mode: StripePaymentMode) => {
    setStripeMode(mode);
    try {
      await supabase
        .from('invoices')
        .update({ stripe_payment_mode: mode } as Record<string, unknown>)
        .eq('id', invoice.id);
    } catch {
      // non-fatal
    }
  };

  const handleCopyPortalLink = async () => {
    if (!clientPortalUrl) return;
    try {
      await navigator.clipboard.writeText(clientPortalUrl);
      toast.success('Branded client invoice link copied!');
    } catch {
      toast.error('Could not copy automatically — select the link below');
    }
  };

  const balance = Number(invoice.balance_due ?? total);
  const fillRemaining = () => {
    setPayAmount(balance > 0 ? balance.toFixed(2) : '');
    setTimeout(() => amountRef.current?.focus(), 0);
  };
  const fmt = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const handleEmailInvoice = () => {
    const firstName = contact?.name ? contact.name.split(' ')[0] : 'there';
    const invLabel = invoice.invoice_number ? `Invoice ${invoice.invoice_number}` : 'Invoice';
    const subject = `${invLabel} — ${settings.company_name}`;
    const dueLine = invoice.due_date
      ? `• Due Date: ${parseLocalDate(invoice.due_date).toLocaleDateString()}`
      : '';
    const primaryShareUrl = clientPortalUrl || stripeLink?.url || null;
    const lines = [
      `Hi ${firstName},`,
      '',
      primaryShareUrl
        ? `Your ${invLabel} from ${settings.company_name} is ready to view and pay online:`
        : `Please find your attached ${invLabel} from ${settings.company_name}.`,
    ];
    if (primaryShareUrl) {
      lines.push('', primaryShareUrl);
    }
    lines.push(
      '',
      `• Invoice Total: ${fmt(total)}`,
      `• Balance Due: ${fmt(balance)}`,
    );
    if (dueLine) lines.push(dueLine);
    lines.push('', 'Other Payment Options:');
    lines.push(
      `• Check payable to: ${settings.payee_name}`,
      ...(settings.zelle_contact ? [`• Direct Zelle transfer: ${settings.zelle_contact}`] : []),
      '',
      'Thank you for your business! Please let me know if you have any questions.',
      '',
      'Best regards,',
      `${settings.payee_name} — ${settings.company_name}`,
      'Direct: (405) 816-0750 | contact@organicfinishesllc.org',
    );
    const body = lines.join('\n');

    openGmailCompose(contact?.email || '', subject, body);
    toast.success('Opened Gmail! Tip: attach the downloaded Invoice PDF before sending.');
  };

  return (
    <div className="space-y-4 animate-fade-in pb-20 max-w-2xl mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <button onClick={() => navigate('/invoices')} className="flex items-center gap-1 text-muted-foreground hover:text-foreground text-[11px] font-bold uppercase tracking-widest">
          <ChevronLeft size={14} /> All Invoices
        </button>
        <div className="flex items-center gap-3">
          <button onClick={handleEmailInvoice} className="flex items-center gap-1 text-primary hover:text-primary/80 text-[11px] font-bold uppercase tracking-widest" title="Draft invoice email in Gmail">
            <Mail size={14} /> Email
          </button>
          <button onClick={() => setConfirmDeleteOpen(true)} disabled={deleteInvoice.isPending}
            className="flex items-center gap-1 text-destructive/80 hover:text-destructive text-[11px] font-bold uppercase tracking-widest disabled:opacity-50">
            <Trash2 size={12} /> Delete
          </button>
        </div>
      </div>

      <AlertDialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this invoice?</AlertDialogTitle>
            <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteInvoice.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); confirmDeleteInvoice(); }} disabled={deleteInvoice.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleteInvoice.isPending ? 'Deleting...' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="bg-card rounded-2xl border border-border p-5">
        <div className="flex justify-between items-start mb-4">
          <div>
            <h2 className="font-serif text-foreground text-xl">Invoice{invoice.invoice_number ? ` ${invoice.invoice_number}` : ''}</h2>
            <p className="text-muted-foreground text-xs mt-0.5">{contact?.name || 'Unknown Client'}</p>
          </div>
          <span className={`text-[8px] font-bold px-2 py-0.5 rounded uppercase tracking-widest border flex items-center ${status.classes}`}>
            {status.icon} {status.label}
          </span>
        </div>

        {contact && (
          <div className="bg-accent rounded-xl p-3 mb-4 border border-border">
            <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground mb-1">Client</p>
            <p className="text-foreground text-sm font-semibold">{contact.name}</p>
            {contact.email && <p className="text-muted-foreground text-[11px]">{contact.email}</p>}
            {contact.phone && <p className="text-muted-foreground text-[11px]">{contact.phone}</p>}
          </div>
        )}

        <div className="mb-4">
          <label className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">Project</label>
          <select value={invoice.project_id || ''} disabled={savingProject} aria-label="Project"
            onChange={async (e) => {
              setSavingProject(true);
              const { error } = await supabase.from('invoices').update({ project_id: e.target.value || null }).eq('id', invoice.id);
              setSavingProject(false);
              if (error) { toast.error('Failed to update project'); return; }
              queryClient.invalidateQueries({ queryKey: ['invoices'] });
              toast.success('Project updated');
            }}
            className="mt-1 w-full bg-accent border border-border rounded-xl py-2 px-3 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary disabled:opacity-50">
            <option value="">No project</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>

        {invoice.project_id && pendingCOs.length > 0 && (
          <button disabled={addCOs.isPending}
            onClick={async () => {
              try {
                const n = await addCOs.mutateAsync({ invoiceId: invoice.id, projectId: invoice.project_id! });
                toast.success(`Added ${n} change order${n === 1 ? '' : 's'}`);
              } catch { /* global toast */ }
            }}
            className="w-full mb-4 py-2 rounded-xl border border-primary/40 text-primary text-[10px] font-bold uppercase tracking-widest hover:bg-primary/10 disabled:opacity-50">
            {addCOs.isPending ? 'Adding…' : `Add ${pendingCOs.length} approved change order${pendingCOs.length === 1 ? '' : 's'} (${pendingCOTotal < 0 ? '-' : ''}$${Math.abs(pendingCOTotal).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`}
          </button>
        )}

        <div className="flex gap-4 mb-4">
          <div className="bg-accent rounded-xl p-3 flex-1 border border-border">
            <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">Created</p>
            <p className="text-foreground text-sm mt-0.5">{invoice.created_at ? new Date(invoice.created_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) : 'N/A'}</p>
          </div>
          <div className="bg-accent rounded-xl p-3 flex-1 border border-border">
            <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">Due</p>
            <p className="text-foreground text-sm mt-0.5">{invoice.due_date ? parseLocalDate(invoice.due_date).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) : 'N/A'}</p>
          </div>
        </div>

        <div className="space-y-2 mb-4">
          <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">Line Items</p>
          {items.map((item: any, i: number) => (
            <div key={item.id || i} className="bg-accent rounded-xl p-3 border border-border flex justify-between items-center">
              <p className="text-foreground text-sm">{item.description || item.scope || 'Item'}</p>
              <p className="font-serif text-foreground font-bold ml-4">${Number(item.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
            </div>
          ))}
        </div>

        <div className="border-t border-border pt-3 space-y-1.5">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Subtotal</span>
            <span>${subtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
          </div>
          {taxApplied > 0 && (
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Tax</span>
              <span>${taxApplied.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
            </div>
          )}
          <div className="flex justify-between text-lg font-serif text-primary pt-1">
            <span className="text-sm">Total</span>
            <span className="text-base font-bold">${total.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
          </div>
          {Number(invoice.deposit_applied) > 0 && (
            <div className="flex justify-between text-xs text-muted-foreground"><span>Deposit applied</span><span>-${Number(invoice.deposit_applied).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span></div>
          )}
          <div className="flex justify-between text-xs text-muted-foreground"><span>Paid</span><span>-${Number(invoice.amount_paid || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span></div>
          <div className="flex justify-between text-sm font-bold text-foreground"><span>Balance due</span><span>${Number(invoice.balance_due ?? total).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span></div>
        </div>

        {clientPortalUrl && (
          <div className="mt-4 pt-3 border-t border-border space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[9px] font-bold uppercase tracking-widest text-primary">
                Branded Client Invoice Link
              </p>
              <span className="text-[9px] text-muted-foreground">Auto-included in Email &amp; PDF</span>
            </div>
            <div className="bg-accent/80 border border-primary/25 rounded-xl p-3 space-y-2 overflow-hidden min-w-0">
              <p className="text-[11px] font-medium text-foreground truncate">
                Secure Organic Finishes Invoice Page
              </p>
              <p className="text-[10px] font-mono text-muted-foreground break-all line-clamp-1">
                {clientPortalUrl}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleCopyPortalLink}
                  className="flex-1 bg-primary text-primary-foreground py-2 px-3 rounded-lg text-[10px] font-bold uppercase tracking-widest flex items-center justify-center gap-1.5"
                >
                  <Copy size={12} /> Copy Client Link
                </button>
                <a
                  href={clientPortalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 bg-card border border-border hover:border-primary/40 text-primary py-2 px-3 rounded-lg text-[10px] font-bold uppercase tracking-widest flex items-center justify-center gap-1.5"
                >
                  <ExternalLink size={12} /> Preview as Client
                </a>
              </div>
            </div>
          </div>
        )}

        {balance > 0 && (() => {
          const parsedAmt = parseFloat(stripeAmount) || 0;
          const fees = estimateStripeFee(parsedAmt);
          const halfDeposit = Math.round(total * Number(settings.default_deposit_pct || 0.5) * 100) / 100;
          return (
            <div className="mt-4 pt-3 border-t border-border space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Landmark size={13} className="text-primary" />
                  <p className="text-[9px] font-bold uppercase tracking-widest text-primary">
                    Online Payment Settings (Stripe)
                  </p>
                </div>
                {stripeLink && (
                  <span className={`text-[8px] font-bold uppercase tracking-widest px-2 py-0.5 rounded border ${
                    stripeLink.livemode
                      ? 'bg-primary/10 text-primary border-primary/25'
                      : 'bg-warning/10 text-warning border-warning/25'
                  }`}>
                    {stripeLink.livemode ? 'Live Link' : 'Test Mode'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSelectStripeMode('ach_only')}
                  className={`py-2 px-2.5 rounded-xl border text-left transition-all ${
                    stripeMode === 'ach_only'
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border bg-accent/50 text-muted-foreground hover:bg-accent'
                  }`}
                >
                  <p className="text-[10px] font-bold uppercase tracking-wider">Bank Only (ACH)</p>
                  <p className="text-[10px] text-muted-foreground tabular-nums">
                    $5.00 max fee · 3–4d
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectStripeMode('ach_and_card')}
                  className={`py-2 px-2.5 rounded-xl border text-left transition-all ${
                    stripeMode === 'ach_and_card'
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border bg-accent/50 text-muted-foreground hover:bg-accent'
                  }`}
                >
                  <p className="text-[10px] font-bold uppercase tracking-wider">Bank + Card</p>
                  <p className="text-[10px] text-muted-foreground tabular-nums">
                    Card 2.9% + 30¢ · 2d
                  </p>
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="flex-1 flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.01"
                    min="0.50"
                    inputMode="decimal"
                    aria-label="Online payment amount"
                    placeholder="Amount to request"
                    value={stripeAmount}
                    onChange={(e) => setStripeAmount(e.target.value)}
                    className="w-full bg-accent border border-border rounded-xl py-2 px-3 text-sm text-foreground tabular-nums outline-none focus:ring-1 focus:ring-primary"
                  />
                  {halfDeposit > 0 && Math.abs(halfDeposit - balance) > 1 && (
                    <button
                      type="button"
                      onClick={() => setStripeAmount(halfDeposit.toFixed(2))}
                      className="shrink-0 px-2.5 py-2 rounded-xl border border-border bg-card text-[10px] font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground hover:border-primary/40"
                      title="Fill deposit amount"
                    >
                      Deposit
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleGenerateStripeLink}
                  disabled={creatingStripeLink || !(parsedAmt >= 0.5)}
                  className="sm:w-auto w-full bg-primary text-primary-foreground px-4 py-2 rounded-xl font-bold text-[10px] uppercase tracking-widest flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {creatingStripeLink ? (
                    <><Loader2 size={12} className="animate-spin" /> Creating…</>
                  ) : stripeLink ? (
                    <><RefreshCw size={12} /> New Pay Link</>
                  ) : (
                    <>Generate Pay Link</>
                  )}
                </button>
              </div>

              {parsedAmt > 0 && (
                <p className="text-[10px] text-muted-foreground tabular-nums">
                  {stripeMode === 'ach_only'
                    ? `Est. Stripe fee: ${fmt(fees.achFee)} via US Bank Transfer (capped at $5.00).`
                    : `Est. Stripe fee: ${fmt(fees.achFee)} via Bank Transfer, or ${fmt(fees.cardFee)} if paid by Card.`}
                </p>
              )}

              {stripeLink && (
                <div className="bg-accent/80 border border-primary/25 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-semibold text-foreground tabular-nums">
                      Link for {fmt(stripeLink.amount)} ({stripeLink.paymentMode === 'ach_and_card' ? 'Bank + Card' : 'Bank Only'})
                    </span>
                    <span className="text-muted-foreground">Auto-included in Email &amp; PDF</span>
                  </div>
                  <p className="text-[11px] font-mono text-muted-foreground truncate select-all">
                    {stripeLink.url}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleCopyStripeLink}
                      className="flex-1 bg-card border border-border hover:border-primary/40 text-foreground py-1.5 px-3 rounded-lg text-[10px] font-bold uppercase tracking-widest flex items-center justify-center gap-1.5"
                    >
                      <Copy size={12} /> Copy Link
                    </button>
                    <a
                      href={stripeLink.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 bg-card border border-border hover:border-primary/40 text-primary py-1.5 px-3 rounded-lg text-[10px] font-bold uppercase tracking-widest flex items-center justify-center gap-1.5"
                    >
                      <ExternalLink size={12} /> Open
                    </a>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {balance > 0 && (
          <form onSubmit={recordPayment} className="mt-4 pt-3 border-t border-border space-y-2">
            <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">Record Payment</p>
            <div className="grid grid-cols-2 gap-2">
              <input ref={amountRef} type="number" step="0.01" min="0.01" inputMode="decimal" placeholder="Amount" aria-label="Amount"
                value={payAmount} onChange={(e) => setPayAmount(e.target.value)}
                className="bg-accent border border-border rounded-xl py-2 px-3 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary" />
              <input type="date" aria-label="Date" value={payDate} onChange={(e) => setPayDate(e.target.value)}
                className="bg-accent border border-border rounded-xl py-2 px-3 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary" />
              <select aria-label="Method" value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                className="bg-accent border border-border rounded-xl py-2 px-3 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary">
                <option value="">Method…</option>
                {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
              <input placeholder={payMethod === 'Zelle' ? 'Zelle confirmation' : payMethod.startsWith('Stripe') ? 'Stripe payment ID' : 'Check number'} aria-label="Reference" maxLength={80}
                value={payRef} onChange={(e) => setPayRef(e.target.value)}
                className="bg-accent border border-border rounded-xl py-2 px-3 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary" />
            </div>
            <button type="submit" disabled={addPayment.isPending || !payAmount || !payMethod}
              className="w-full bg-primary text-primary-foreground py-2 rounded-xl font-bold text-[10px] uppercase tracking-widest disabled:opacity-50">
              {addPayment.isPending ? 'Saving…' : 'Record Payment'}
            </button>
          </form>
        )}

        <div className="mt-4 pt-3 border-t border-border space-y-1.5">
          <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">Payments</p>
          {payments.length === 0 ? (
            <p className="text-[11px] text-muted-foreground italic">No payments recorded.</p>
          ) : payments.map(p => (
            <div key={p.id} className="bg-accent rounded-xl px-3 py-2 border border-border flex items-center gap-3 text-[11px]">
              <span className="text-foreground w-20">{parseLocalDate(p.paid_on).toLocaleDateString()}</span>
              <span className="text-muted-foreground w-20 shrink-0">{p.method || '—'}</span>
              <span className="text-muted-foreground flex-1 truncate">{p.reference || p.note || ''}</span>
              <span className="font-bold text-foreground tabular-nums">{fmt(Number(p.amount))}</span>
              <button onClick={() => setToDelete(p.id)} className="text-destructive/60 hover:text-destructive p-1" aria-label="Delete payment"><Trash2 size={12} /></button>
            </div>
          ))}
        </div>

        <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this payment?</AlertDialogTitle>
              <AlertDialogDescription>The invoice's paid amount and status will be recalculated from the remaining payments.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={confirmDeletePayment} disabled={deletePayment.isPending}>Delete</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <div className="mt-4 pt-3 border-t border-border flex gap-2">
          <button onClick={handleDownload}
            className="flex-1 bg-card border border-primary/40 text-primary py-2.5 rounded-xl font-bold uppercase tracking-widest text-[10px] flex items-center justify-center gap-2 hover:bg-primary/10">
            <FileDown size={14} /> PDF
          </button>
          {balance > 0 && (
            <button onClick={fillRemaining}
              className="flex-1 py-2.5 rounded-xl font-bold text-[10px] uppercase tracking-widest bg-primary text-primary-foreground shadow-glow">
              Record remaining balance
            </button>
          )}
        </div>
      </div>

      <div className="bg-card/50 border border-border rounded-xl p-4 space-y-2">
        <div className="flex items-center gap-2 mb-2">
          <Shield size={12} className="text-primary" />
          <span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">Terms & Privacy</span>
        </div>
        {renderTerms(settings).map((t, i) => <p key={i} className="text-[9px] text-muted-foreground leading-relaxed">{t}</p>)}
        <p className="text-[9px] text-muted-foreground/60 leading-relaxed italic">{PRIVACY_NOTICE}</p>
      </div>
    </div>
  );
};

export default InvoiceDetail;
