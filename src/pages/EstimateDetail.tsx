import { parseLocalDate, todayLocal, daysFromTodayLocal } from '@/lib/utils';
import React from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ChevronLeft, Shield, CheckCircle, Clock, Send, FileDown, Pencil, ArrowRight, Mail, Copy, ExternalLink, FileSignature, RefreshCw, Loader2, Calendar } from 'lucide-react';
import { useEstimate, useDeleteEstimate } from '@/hooks/useEstimates';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useContact } from '@/hooks/useContacts';
import { useProjects } from '@/hooks/useProjects';
import { useConvertEstimateToInvoice } from '@/hooks/useInvoices';
import { useSystems } from '@/hooks/useSystems';
import { CostBreakdown } from '@/components/CostBreakdown';
import { ScheduleCalendarModal } from '@/components/ScheduleCalendarModal';
import { useAIPageContext } from '@/hooks/useAIPageContext';
import { useSettings, renderTerms, depositAmount, pctLabel } from '@/hooks/useSettings';
import { isPriceBookLines, toPriceRows, linesMatchSubtotal, rowsSum, totalSf, pricePerSf } from '@/lib/estimateLines';
import { openGmailCompose } from '@/lib/gmail';
import { buildClientEstimateUrl } from '@/lib/clientPortal';
import { readDocuSignFields, formatDocuSignStatus, sendEstimateForSignature, refreshDocuSignStatus } from '@/lib/docusign';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { localToday, PAYMENT_METHODS, type PaymentMethod } from '@/hooks/useInvoicePayments';

const STATUSES = ['Pending', 'Approved', 'Invoiced', 'Declined', 'Expired'] as const;

const EstimateDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: estimate, isLoading } = useEstimate(id!);
  const { data: contact } = useContact(estimate?.contact_id || '');
  const { data: projects = [] } = useProjects();
  const project = projects.find(p => p.id === estimate?.project_id);
  const deleteEstimate = useDeleteEstimate();
  const queryClient = useQueryClient();
  const convertInvoice = useConvertEstimateToInvoice();
  const [depStep, setDepStep] = React.useState<null | 'ask' | 'details'>(null);
  const [depAmount, setDepAmount] = React.useState('');
  const [depDate, setDepDate] = React.useState('');
  const [depMethod, setDepMethod] = React.useState<PaymentMethod | ''>('');
  const [depRef, setDepRef] = React.useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = React.useState(false);
  const [dsEmail, setDsEmail] = React.useState('');
  const [dsSending, setDsSending] = React.useState(false);
  const [dsRefreshing, setDsRefreshing] = React.useState(false);
  const [calendarOpen, setCalendarOpen] = React.useState(false);
  const { settings } = useSettings();
  const { data: systems = [] } = useSystems();

  React.useEffect(() => {
    const existing = readDocuSignFields(estimate).signerEmail;
    const fallback = contact?.email || '';
    if (!dsEmail && (existing || fallback)) {
      setDsEmail(existing || fallback);
    }
  }, [estimate, contact?.email, dsEmail]);

  useAIPageContext(estimate ? {
    kind: 'estimate', id: estimate.id,
    total: Number(estimate.total ?? 0),
    contact_name: contact?.name ?? null,
    status: estimate.status,
  } : null);

  if (isLoading) return <div className="text-center py-20 text-muted-foreground text-sm">Loading...</div>;

  if (!estimate) {
    return (
      <div className="text-center py-20 max-w-2xl mx-auto">
        <p className="text-muted-foreground text-sm">Estimate not found.</p>
        <button onClick={() => navigate('/estimates')} className="text-primary text-xs mt-2 hover:underline">Back to Estimates</button>
      </div>
    );
  }

  const items = Array.isArray(estimate.line_items) ? estimate.line_items as any[] : [];
  const subtotal = Number(estimate.subtotal || 0);
  const taxRate = Number(estimate.tax_rate || 0);
  const tax = Number(estimate.tax_amount || subtotal * taxRate);
  const total = Number(estimate.total || 0);
  const deposit = depositAmount(total, settings.default_deposit_pct);
  const priceRows = isPriceBookLines(items) ? toPriceRows(items) : null;
  const linesOk = !priceRows || linesMatchSubtotal(priceRows, subtotal);
  const perSf = priceRows ? pricePerSf(total, priceRows) : 0;
  const money = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const getStatusInfo = (status: string | null) => {
    if (status === 'Approved') return { classes: 'bg-primary/10 text-primary border-primary/20', icon: <CheckCircle size={10} className="mr-1" /> };
    if (status === 'Invoiced') return { classes: 'bg-blue-500/10 text-blue-400 border-blue-500/20', icon: <Send size={10} className="mr-1" /> };
    if (status === 'Declined' || status === 'Expired') return { classes: 'bg-destructive/10 text-destructive border-destructive/20', icon: <Clock size={10} className="mr-1" /> };
    return { classes: 'bg-warning/10 text-warning border-warning/20', icon: <Clock size={10} className="mr-1" /> };
  };

  const status = getStatusInfo(estimate.status);

  const confirmDelete = async () => {
    try {
      await deleteEstimate.mutateAsync(estimate.id);
      toast.success('Estimate deleted');
      navigate('/estimates');
    } catch {
      toast.error('Failed to delete estimate');
    }
  };

  const handleStatusChange = async (newStatus: string) => {
    if (newStatus === estimate.status) return;
    try {
      const { error } = await supabase
        .from('estimates')
        .update({ status: newStatus })
        .eq('id', estimate.id);
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ['estimates'] });
      toast.success(`Status updated to ${newStatus}`);
    } catch (e: any) {
      toast.error(e?.message || 'Failed to update status');
    }
  };

  const openConvert = () => {
    if (estimate.status === 'Invoiced') { handleConvertToInvoice(null); return; }
    setDepStep('ask');
    setDepAmount(depositAmount(Number(estimate.total || 0), settings.default_deposit_pct).toFixed(2));
    setDepDate(localToday()); setDepMethod(''); setDepRef('');
  };

  const submitDeposit = () => {
    const amount = parseFloat(depAmount);
    if (!(amount > 0)) { toast.error('Enter the deposit amount'); return; }
    if (!depMethod) { toast.error('Choose Check or Zelle'); return; }
    if (!depDate) { toast.error('Enter the date received'); return; }
    handleConvertToInvoice({ amount, paid_on: depDate, method: depMethod, reference: depRef.trim() });
  };

  const handleConvertToInvoice = async (deposit: { amount: number; paid_on: string; method: PaymentMethod; reference: string } | null) => {
    try {
      const res = await convertInvoice.mutateAsync({ estimate, deposit });
      setDepStep(null);
      toast.success(res.existed ? 'Opening existing invoice' : 'Invoice created');
      navigate(`/invoices/${res.id}`);
    } catch (e) {
      console.error(e);
    }
  };

  const handleDownload = async () => {
    if (!linesOk) { toast.error('Line amounts do not add up to the subtotal — fix the estimate before downloading'); return; }
    try {
      const { coerceToEstimateDoc, downloadEstimatePdf } = await import('@/lib/estimatePdf');
      const doc = coerceToEstimateDoc(estimate.line_items, {
        title: `Estimate — ${contact?.name || 'Client'}`,
        client_name: contact?.name || '',
        total: Number(estimate.total || 0),
        tax_rate: Number(estimate.tax_rate || 0),
        valid_until: estimate.valid_until || '',
      });
      if (!doc) { toast.error('No estimate data to export'); return; }
      if (!doc.client_name && contact?.name) doc.client_name = contact.name;
      if (!doc.project_address && contact?.address) doc.project_address = contact.address;
      downloadEstimatePdf(doc, { depositPct: settings.default_deposit_pct, company: { name: settings.company_name.toUpperCase() } });
      toast.success('PDF downloaded');
    } catch (e) {
      console.error(e);
      toast.error('Failed to generate PDF');
    }
  };

  const estAny = estimate as unknown as Record<string, unknown>;
  const publicToken = typeof estAny.public_token === 'string' && estAny.public_token ? estAny.public_token : null;
  const clientProposalUrl = publicToken ? buildClientEstimateUrl(publicToken) : null;
  const ds = readDocuSignFields(estimate);
  const dsBadge = formatDocuSignStatus(ds.status);

  const handleSendDocuSign = async () => {
    const targetEmail = dsEmail.trim() || contact?.email?.trim() || '';
    if (!targetEmail || !targetEmail.includes('@')) {
      toast.error('Enter a valid client email for DocuSign');
      return;
    }
    setDsSending(true);
    try {
      const res = await sendEstimateForSignature({
        estimateId: estimate.id,
        signerEmail: targetEmail,
        signerName: contact?.name || 'Client',
      });
      await queryClient.invalidateQueries({ queryKey: ['estimates'] });
      toast.success(
        res.alreadyExisted
          ? `Existing DocuSign envelope active (${res.status})`
          : `Proposal sent via DocuSign to ${res.signerEmail}`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'DocuSign send failed');
    } finally {
      setDsSending(false);
    }
  };

  const handleRefreshDocuSign = async () => {
    setDsRefreshing(true);
    try {
      const res = await refreshDocuSignStatus({ recordType: 'estimate', recordId: estimate.id });
      await queryClient.invalidateQueries({ queryKey: ['estimates'] });
      toast.success(
        res.autoApproved
          ? 'DocuSign completed — Proposal automatically marked Approved!'
          : `DocuSign status: ${formatDocuSignStatus(res.status).label}`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not refresh DocuSign status');
    } finally {
      setDsRefreshing(false);
    }
  };

  const handleCopyProposalLink = async () => {
    if (!clientProposalUrl) return;
    try {
      await navigator.clipboard.writeText(clientProposalUrl);
      toast.success('Branded proposal link copied!');
    } catch {
      toast.error('Could not copy automatically — select the link below');
    }
  };

  const handleEmailEstimate = () => {
    const firstName = contact?.name ? contact.name.split(' ')[0] : 'there';
    const subject = `Project Proposal — ${project?.name || contact?.name || settings.company_name}`;
    const validLine = estimate.valid_until
      ? `This estimate is valid through ${parseLocalDate(estimate.valid_until).toLocaleDateString()}.`
      : 'This estimate is valid for 30 days.';
    const lines = [
      `Hi ${firstName},`,
      '',
      clientProposalUrl
        ? `Your project proposal from ${settings.company_name} is ready to view and approve online:`
        : `Please find your attached project estimate from ${settings.company_name}.`,
    ];
    if (clientProposalUrl) {
      lines.push('', clientProposalUrl);
    }
    lines.push(
      '',
      `• Estimated Total: ${money(total)}`,
      `• ${pctLabel(settings.default_deposit_pct)}% Deposit to Schedule: ${money(deposit)} (initiates custom project sample board)`,
      `• Accepted Payment Methods: Online Bank Transfer (ACH), Check payable to ${settings.payee_name}${settings.zelle_contact ? `, or Zelle (${settings.zelle_contact})` : ''}`,
      '',
      validLine,
      '',
      `Please let me know if you have any questions or would like to lock in dates on our schedule.`,
      '',
      `Best regards,`,
      `${settings.payee_name} — ${settings.company_name}`,
      `Direct: (405) 816-0750 | contact@organicfinishesllc.org`,
    );
    const body = lines.join('\n');

    openGmailCompose(contact?.email || '', subject, body);
    toast.success(
      clientProposalUrl
        ? 'Opened Gmail with your branded proposal link!'
        : 'Opened Gmail! Tip: attach the downloaded Estimate PDF before sending.',
    );
  };

  return (
    <div className="space-y-4 animate-fade-in pb-20 max-w-2xl mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <button onClick={() => navigate('/estimates')} className="flex items-center gap-1 text-muted-foreground hover:text-foreground text-[11px] font-bold uppercase tracking-widest">
          <ChevronLeft size={14} /> All Estimates
        </button>
        <div className="flex items-center gap-3 flex-wrap">
          <button onClick={() => navigate(`/estimates/${estimate.id}/edit`)} className="flex items-center gap-1 text-foreground hover:text-primary text-[11px] font-bold uppercase tracking-widest">
            <Pencil size={12} /> Edit
          </button>
          <button onClick={handleDownload} disabled={!linesOk} className="disabled:opacity-40 flex items-center gap-1 text-primary hover:text-primary/80 text-[11px] font-bold uppercase tracking-widest">
            <FileDown size={14} /> PDF
          </button>
          <button onClick={handleEmailEstimate} className="flex items-center gap-1 text-primary hover:text-primary/80 text-[11px] font-bold uppercase tracking-widest" title="Draft estimate email in Gmail">
            <Mail size={14} /> Email
          </button>
          <button onClick={() => setCalendarOpen(true)} className="flex items-center gap-1 text-primary hover:text-primary/80 text-[11px] font-bold uppercase tracking-widest" title="Schedule site walk, job block, or follow-up in Google Calendar">
            <Calendar size={14} /> Calendar
          </button>
          <button onClick={openConvert}
            disabled={convertInvoice.isPending || !(estimate.status === 'Approved' || estimate.status === 'Invoiced')}
            title={estimate.status === 'Approved' || estimate.status === 'Invoiced' ? undefined : 'Set status to Approved to convert'}
            className="flex items-center gap-1 bg-primary text-primary-foreground px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest shadow-glow disabled:opacity-40 disabled:shadow-none">
            {estimate.status === 'Invoiced' ? 'Open Invoice' : convertInvoice.isPending ? 'Converting…' : 'Convert to Invoice'} <ArrowRight size={12} />
          </button>
          <button onClick={() => setConfirmDeleteOpen(true)} className="text-[11px] text-destructive/80 hover:text-destructive font-bold uppercase tracking-widest">
            Delete
          </button>
        </div>
      </div>

      {clientProposalUrl && (
        <div className="bg-card border border-primary/25 rounded-2xl p-4 space-y-2 overflow-hidden min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[9px] font-bold uppercase tracking-widest text-primary">
              Branded Client Proposal Link
            </p>
            <span className="text-[9px] text-muted-foreground">Auto-included in Email · 1-Click Approval</span>
          </div>
          <p className="text-[10px] font-mono text-muted-foreground break-all line-clamp-1">
            {clientProposalUrl}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCopyProposalLink}
              className="flex-1 bg-primary text-primary-foreground py-2 px-3 rounded-lg text-[10px] font-bold uppercase tracking-widest flex items-center justify-center gap-1.5"
            >
              <Copy size={12} /> Copy Proposal Link
            </button>
            <a
              href={clientProposalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 bg-accent border border-border hover:border-primary/40 text-primary py-2 px-3 rounded-lg text-[10px] font-bold uppercase tracking-widest flex items-center justify-center gap-1.5"
            >
              <ExternalLink size={12} /> Preview as Client
            </a>
          </div>
        </div>
      )}

      {/* DocuSign E-Signature Card */}
      <div className="bg-card border border-border rounded-2xl p-4 space-y-2.5 overflow-hidden min-w-0">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <FileSignature size={14} className="text-primary" />
            <p className="text-[9px] font-bold uppercase tracking-widest text-foreground">
              DocuSign E-Signature
            </p>
          </div>
          <span
            className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${
              dsBadge.tone === 'green'
                ? 'bg-primary/10 text-primary border-primary/25'
                : dsBadge.tone === 'amber'
                  ? 'bg-warning/10 text-warning border-warning/25'
                  : dsBadge.tone === 'red'
                    ? 'bg-destructive/10 text-destructive border-destructive/25'
                    : 'bg-accent text-muted-foreground border-border'
            }`}
          >
            {dsBadge.label}
          </span>
        </div>

        {ds.envelopeId ? (
          <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] text-muted-foreground">
            <div className="min-w-0">
              <p className="truncate">
                Signer: <span className="text-foreground font-medium">{ds.signerEmail || contact?.email || 'Client'}</span>
              </p>
              <p className="text-[10px] font-mono text-muted-foreground/80 truncate">
                Envelope: {ds.envelopeId.slice(0, 12)}…{ds.completedAt ? ` · Signed ${new Date(ds.completedAt).toLocaleDateString()}` : ds.sentAt ? ` · Sent ${new Date(ds.sentAt).toLocaleDateString()}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRefreshDocuSign}
                disabled={dsRefreshing}
                className="px-3 py-1.5 rounded-lg border border-border bg-accent hover:border-primary/40 text-foreground text-[10px] font-bold uppercase tracking-widest inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {dsRefreshing ? <Loader2 size={11} className="animate-spin" /> : <RefreshCw size={11} />}
                Refresh Status
              </button>
              {(ds.status === 'declined' || ds.status === 'voided') && (
                <button
                  type="button"
                  onClick={handleSendDocuSign}
                  disabled={dsSending}
                  className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-widest inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {dsSending ? <Loader2 size={11} className="animate-spin" /> : <FileSignature size={11} />}
                  Resend
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="email"
              inputMode="email"
              placeholder="Client signer email..."
              aria-label="DocuSign signer email"
              value={dsEmail}
              onChange={(e) => setDsEmail(e.target.value)}
              className="flex-1 bg-accent border border-border rounded-lg px-3 py-2 text-base sm:text-xs text-foreground outline-none focus:ring-1 focus:ring-primary"
            />
            <button
              type="button"
              onClick={handleSendDocuSign}
              disabled={dsSending || !linesOk}
              className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-widest inline-flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0"
            >
              {dsSending ? <Loader2 size={12} className="animate-spin" /> : <FileSignature size={12} />}
              {dsSending ? 'Sending…' : 'Send via DocuSign'}
            </button>
            {ds.transactionId && (
              <button
                type="button"
                onClick={handleRefreshDocuSign}
                disabled={dsRefreshing}
                className="px-3 py-2 rounded-lg border border-border bg-accent text-foreground text-[10px] font-bold uppercase tracking-widest inline-flex items-center justify-center gap-1"
                title="Reconcile pending DocuSign transaction"
              >
                <RefreshCw size={11} /> Reconcile
              </button>
            )}
          </div>
        )}
      </div>

      <ScheduleCalendarModal
        open={calendarOpen}
        onOpenChange={setCalendarOpen}
        defaultKind={estimate.status === 'Approved' ? 'job_block' : 'follow_up'}
        projectName={project?.name}
        clientName={contact?.name}
        clientPhone={contact?.phone}
        clientEmail={contact?.email}
        address={project?.address || contact?.address}
        startDate={project?.start_date}
        scopeNote={`Estimate Total: ${money(total)} (${pctLabel(settings.default_deposit_pct)}% deposit: ${money(deposit)})`}
      />

      <AlertDialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this estimate?</AlertDialogTitle>
            <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteEstimate.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); confirmDelete(); }} disabled={deleteEstimate.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleteEstimate.isPending ? 'Deleting...' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={depStep !== null} onOpenChange={(o) => { if (!o && !convertInvoice.isPending) setDepStep(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Was the deposit received?</DialogTitle>
            <DialogDescription>
              {depStep === 'details' ? 'Enter the deposit you received. It will be recorded as a payment on the new invoice.' : 'Only record it if you actually have the check or Zelle payment.'}
            </DialogDescription>
          </DialogHeader>
          {depStep === 'details' && (
            <div className="grid grid-cols-2 gap-2">
              <input type="number" step="0.01" min="0.01" inputMode="decimal" aria-label="Amount" placeholder="Amount" value={depAmount} onChange={e => setDepAmount(e.target.value)}
                className="bg-accent border border-border rounded-xl py-2 px-3 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary" />
              <input type="date" aria-label="Date" value={depDate} onChange={e => setDepDate(e.target.value)}
                className="bg-accent border border-border rounded-xl py-2 px-3 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary" />
              <select aria-label="Method" value={depMethod} onChange={e => setDepMethod(e.target.value as PaymentMethod)}
                className="bg-accent border border-border rounded-xl py-2 px-3 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary">
                <option value="">Method…</option>
                {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
              <input aria-label="Reference" maxLength={80} placeholder={depMethod === 'Zelle' ? 'Zelle confirmation' : 'Check number'} value={depRef} onChange={e => setDepRef(e.target.value)}
                className="bg-accent border border-border rounded-xl py-2 px-3 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary" />
            </div>
          )}
          <DialogFooter className="gap-2">
            {depStep === 'ask' ? (
              <>
                <button onClick={() => handleConvertToInvoice(null)} disabled={convertInvoice.isPending}
                  className="px-4 py-2 rounded-xl border border-border text-foreground text-[10px] font-bold uppercase tracking-widest disabled:opacity-50">No</button>
                <button onClick={() => setDepStep('details')} disabled={convertInvoice.isPending}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-widest disabled:opacity-50">Yes</button>
              </>
            ) : (
              <>
                <button onClick={() => setDepStep('ask')} disabled={convertInvoice.isPending}
                  className="px-4 py-2 rounded-xl border border-border text-foreground text-[10px] font-bold uppercase tracking-widest disabled:opacity-50">Back</button>
                <button onClick={submitDeposit} disabled={convertInvoice.isPending}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-widest disabled:opacity-50">
                  {convertInvoice.isPending ? 'Creating…' : 'Create invoice'}</button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="bg-card rounded-2xl border border-border p-5">
        <div className="flex justify-between items-start mb-4 gap-3">
          <div>
            <h2 className="font-serif text-foreground text-xl">Estimate</h2>
            <p className="text-muted-foreground text-xs mt-0.5">{contact?.name || 'Unknown Client'}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">
              {estimate.created_at ? new Date(estimate.created_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) : ''}
              {estimate.valid_until && ` · Valid until ${parseLocalDate(estimate.valid_until).toLocaleDateString()}`}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className={`text-[8px] font-bold px-2 py-0.5 rounded uppercase tracking-widest border flex items-center ${status.classes}`}>
              {status.icon} {estimate.status}
            </span>
            <select
              value={estimate.status || 'Pending'}
              onChange={(e) => handleStatusChange(e.target.value)}
              disabled={false}
              className="bg-accent border border-border rounded px-2 py-0.5 text-[10px] text-foreground outline-none"
            >
              {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>

        {(contact || project) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-4">
            {contact && (
              <Link to={`/contacts/${contact.id}`} className="bg-accent rounded-xl p-3 border border-border hover:border-primary/40 transition">
                <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground mb-1">Client</p>
                <p className="text-foreground text-sm font-semibold">{contact.name}</p>
                {contact.email && <p className="text-muted-foreground text-[11px]">{contact.email}</p>}
                {contact.phone && <p className="text-muted-foreground text-[11px]">{contact.phone}</p>}
                {contact.address && <p className="text-muted-foreground text-[11px]">{contact.address}</p>}
              </Link>
            )}
            {project && (
              <Link to={`/projects/${project.id}`} className="bg-accent rounded-xl p-3 border border-border hover:border-primary/40 transition">
                <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground mb-1">Project</p>
                <p className="text-foreground text-sm font-semibold">{project.name}</p>
                {project.address && <p className="text-muted-foreground text-[11px]">{project.address}</p>}
              </Link>
            )}
          </div>
        )}

        <div className="space-y-2 mb-4">
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Line Items</p>
          {priceRows ? (
            <>
              {/* Mobile stacked cards (< sm) */}
              <div className="sm:hidden space-y-2">
                {priceRows.map((r, i) => r.kind === 'service' ? (
                  <div key={i} className="bg-accent rounded-xl p-3 border border-border space-y-1">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-xs font-semibold text-foreground leading-snug">{r.description}</p>
                      <p className="text-xs font-bold font-mono tabular-nums text-primary shrink-0">{money(r.amount)}</p>
                    </div>
                    {r.note && <p className="text-[11px] text-muted-foreground">{r.note}</p>}
                    <p className="text-[11px] font-mono tabular-nums text-muted-foreground">
                      {r.qty.toLocaleString()} {r.unit} × {money(r.rate)}
                    </p>
                  </div>
                ) : (
                  <div
                    key={i}
                    className={`rounded-xl px-3 py-2 border flex items-center justify-between gap-3 ${
                      r.kind === 'materials'
                        ? 'bg-accent/50 border-border/60 text-muted-foreground italic'
                        : 'bg-accent border-border text-foreground font-semibold'
                    }`}
                  >
                    <span className="text-[11px]">{r.description}</span>
                    <span className="text-xs font-mono tabular-nums shrink-0">{money(r.amount)}</span>
                  </div>
                ))}
              </div>

              {/* Desktop / Tablet table (sm:+) */}
              <div className="hidden sm:block bg-accent rounded-xl border border-border overflow-x-auto">
                <table className="w-full text-xs tabular-nums">
                  <thead>
                    <tr className="text-[10px] uppercase tracking-widest text-muted-foreground border-b border-border">
                      <th className="text-left p-2.5 font-bold">Description</th>
                      <th className="text-right p-2.5 font-bold">Qty</th>
                      <th className="text-left p-2.5 font-bold">Unit</th>
                      <th className="text-right p-2.5 font-bold">Rate</th>
                      <th className="text-right p-2.5 font-bold">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {priceRows.map((r, i) => r.kind === 'service' ? (
                      <tr key={i} className="border-t border-border/60">
                        <td className="p-2.5 text-foreground">{r.description}{r.note && <p className="text-[11px] text-muted-foreground">{r.note}</p>}</td>
                        <td className="p-2.5 text-right text-foreground font-mono">{r.qty.toLocaleString()}</td>
                        <td className="p-2.5 text-foreground">{r.unit}</td>
                        <td className="p-2.5 text-right text-foreground font-mono">{money(r.rate)}</td>
                        <td className="p-2.5 text-right font-bold text-foreground font-mono">{money(r.amount)}</td>
                      </tr>
                    ) : (
                      <tr key={i} className={r.kind === 'other' ? 'border-t border-border/60' : ''}>
                        <td colSpan={4} className={`p-2.5 ${r.kind === 'materials' ? 'pl-6 italic text-muted-foreground' : 'text-foreground'}`}>{r.description}</td>
                        <td className={`p-2.5 text-right font-mono ${r.kind === 'materials' ? 'text-muted-foreground' : 'font-bold text-foreground'}`}>{money(r.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : items.length === 0 ? (
            <p className="text-muted-foreground text-[11px] italic">No line items.</p>
          ) : items.map((item: any, i: number) => (
            <div key={item.id || i} className="bg-accent rounded-xl p-3 border border-border">
              <div className="flex justify-between items-start">
                <div className="flex-1">
                  {item.scope && <p className="text-foreground text-sm font-semibold">{item.scope}</p>}
                  {item.materials && <p className="text-muted-foreground text-[11px] mt-0.5">Materials: {item.materials}</p>}
                  {!item.scope && item.description && <p className="text-foreground text-sm">{item.description}</p>}
                </div>
                <p className="font-serif text-foreground font-bold ml-4">${Number(item.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
              </div>
            </div>
          ))}
        </div>

        {!linesOk && priceRows && (
          <div className="mb-3 rounded-lg border border-destructive bg-destructive/10 p-2 text-[11px] text-destructive font-semibold">
            Line amounts add up to {money(rowsSum(priceRows))}, but the subtotal is {money(subtotal)}. PDF download is blocked until this is fixed.
          </div>
        )}
        <div className="border-t border-border pt-3 space-y-1.5">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Subtotal</span>
            <span>${subtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
          </div>
          {tax > 0 && <div className="flex justify-between text-xs text-muted-foreground">
            <span>Tax ({(taxRate * 100).toFixed(2)}%)</span>
            <span>${tax.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
          </div>}
          <div className="flex justify-between text-lg font-serif text-primary pt-1">
            <span className="text-sm">Total</span>
            <span className="text-base font-bold">${total.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
          </div>
          {perSf > 0 && (
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Price per square foot ({totalSf(priceRows!).toLocaleString()} SF)</span>
              <span>{money(perSf)}</span>
            </div>
          )}
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{pctLabel(settings.default_deposit_pct)}% Deposit (requested)</span>
            <span>${deposit.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
          </div>
        </div>

        {estimate.notes && (
          <div className="mt-4 pt-3 border-t border-border">
            <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground mb-1">Notes</p>
            <p className="text-[11px] text-muted-foreground whitespace-pre-wrap">{estimate.notes}</p>
          </div>
        )}
      </div>

      {Number(estimate.direct_cost_subtotal) > 0 && (
        <CostBreakdown systemName={systems.find(s => s.id === estimate.system_id)?.name}
          b={{
            area_sf: estimate.area_sf != null ? Number(estimate.area_sf) : undefined,
            direct_cost_subtotal: Number(estimate.direct_cost_subtotal),
            overhead_amount: Number(estimate.overhead_amount),
            profit_amount: Number(estimate.profit_amount),
            pre_tax_total: Number(estimate.pre_tax_total),
            tax_rate: Number(estimate.tax_rate), tax_amount: Number(estimate.tax_amount),
            total: Number(estimate.total),
            per_sf: Number(estimate.area_sf) > 0 ? +(Number(estimate.total) / Number(estimate.area_sf)).toFixed(2) : 0,
          }} />
      )}

      <div className="bg-card/50 border border-border rounded-xl p-4 space-y-2">
        <div className="flex items-center gap-2 mb-2">
          <Shield size={12} className="text-primary" />
          <span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">Terms & Conditions</span>
        </div>
        {renderTerms(settings).map((text, key) => (
          <p key={key} className="text-[9px] text-muted-foreground leading-relaxed">{text}</p>
        ))}
      </div>
    </div>
  );
};

export default EstimateDetail;
