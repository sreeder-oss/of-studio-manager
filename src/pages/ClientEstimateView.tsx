import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Phone,
  Mail,
  Shield,
  Loader2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import {
  fetchPortalEstimate,
  approvePortalEstimate,
  extractPortalLineItems,
  type PortalEstimateResponse,
} from '@/lib/clientPortal';
import { parseLocalDate } from '@/lib/utils';
import { toast } from 'sonner';

const fmt = (n: number) =>
  `$${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const ClientEstimateView: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PortalEstimateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [signerName, setSignerName] = useState('');
  const [approving, setApproving] = useState(false);

  useEffect(() => {
    if (!token) {
      setError('Invalid proposal link.');
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    fetchPortalEstimate(token)
      .then((res) => {
        if (active) {
          setData(res);
          if (res.client?.name) setSignerName(res.client.name);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Proposal not found');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !data) return;
    setApproving(true);
    try {
      const res = await approvePortalEstimate(token, signerName);
      setData({
        ...data,
        estimate: { ...data.estimate, status: res.status },
      });
      toast.success('Proposal approved! Shawn has been notified in OF Studio Manager.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not approve proposal');
    } finally {
      setApproving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 size={16} className="animate-spin text-primary" /> Loading your proposal…
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-card border border-border rounded-2xl p-8 text-center space-y-3">
          <AlertCircle size={28} className="mx-auto text-muted-foreground" />
          <h1 className="font-serif text-xl text-foreground">Proposal Unavailable</h1>
          <p className="text-sm text-muted-foreground">
            {error || 'This proposal link may have expired or been removed.'}
          </p>
          <p className="text-xs text-muted-foreground pt-2">
            Contact Organic Finishes LLC at{' '}
            <a href="tel:4058160750" className="text-primary hover:underline">(405) 816-0750</a>
          </p>
        </div>
      </div>
    );
  }

  const { company, client, projectName, estimate } = data;
  const lineItems = extractPortalLineItems(estimate.line_items);
  const isApproved = estimate.status === 'Approved' || estimate.status === 'Invoiced';
  const depositPct = Number(company.default_deposit_pct || 0.5);
  const depositDue = Math.round(estimate.total * depositPct * 100) / 100;

  return (
    <div className="min-h-screen bg-background text-foreground py-8 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto space-y-5">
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
                Proposal{estimate.estimate_number ? ` ${estimate.estimate_number}` : ''}
              </p>
              <span
                className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest px-2.5 py-1 rounded-full border ${
                  isApproved
                    ? 'bg-primary/10 text-primary border-primary/25'
                    : 'bg-warning/10 text-warning border-warning/25'
                }`}
              >
                {isApproved ? <CheckCircle2 size={11} /> : <Clock size={11} />}
                {estimate.status === 'Invoiced'
                  ? 'Approved & Invoiced'
                  : isApproved
                    ? 'Approved'
                    : 'Pending Review'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-5">
            <div className="bg-accent/50 rounded-xl p-3.5 border border-border">
              <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">Prepared For</p>
              <p className="text-sm font-semibold text-foreground mt-1">{client?.name || 'Valued Client'}</p>
              {client?.address && <p className="text-[11px] text-muted-foreground mt-0.5">{client.address}</p>}
              {projectName && <p className="text-[11px] text-primary mt-0.5">Project: {projectName}</p>}
            </div>
            <div className="bg-accent/50 rounded-xl p-3.5 border border-border">
              <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">Prepared On</p>
              <p className="text-sm text-foreground mt-1">
                {estimate.created_at
                  ? new Date(estimate.created_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })
                  : '—'}
              </p>
            </div>
            <div className="bg-accent/50 rounded-xl p-3.5 border border-border">
              <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">Valid Through</p>
              <p className="text-sm text-foreground mt-1">
                {estimate.valid_until
                  ? parseLocalDate(estimate.valid_until).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })
                  : '30 Days'}
              </p>
            </div>
          </div>

          {/* Scope & Line Items */}
          <div className="mt-6 space-y-2">
            <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">
              Proposed Scope of Work
            </p>
            <div className="rounded-xl border border-border overflow-hidden divide-y divide-border">
              {lineItems.length === 0 ? (
                <div className="p-4 text-xs text-muted-foreground italic">Custom architectural finish scope</div>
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

          {/* Investment Summary */}
          <div className="mt-5 pt-4 border-t border-border space-y-1.5">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Subtotal</span>
              <span className="tabular-nums">{fmt(estimate.subtotal)}</span>
            </div>
            {estimate.tax_amount > 0 && (
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Tax</span>
                <span className="tabular-nums">{fmt(estimate.tax_amount)}</span>
              </div>
            )}
            <div className="flex justify-between items-baseline pt-2 border-t border-border">
              <span className="text-xs font-bold uppercase tracking-widest text-foreground">
                Total Investment
              </span>
              <span className="font-serif text-2xl font-bold text-primary tabular-nums">
                {fmt(estimate.total)}
              </span>
            </div>
            {depositDue > 0 && (
              <div className="flex justify-between text-xs text-muted-foreground pt-1">
                <span>{Math.round(depositPct * 100)}% Deposit to Schedule &amp; Initiate Sample Board</span>
                <span className="font-semibold text-foreground tabular-nums">{fmt(depositDue)}</span>
              </div>
            )}
          </div>

          {estimate.notes && (
            <div className="mt-5 pt-4 border-t border-border space-y-1">
              <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">Project Notes</p>
              <p className="text-xs text-muted-foreground whitespace-pre-line leading-relaxed">
                {estimate.notes}
              </p>
            </div>
          )}

          {/* Approval Action */}
          <div className="mt-6 pt-5 border-t border-border">
            {isApproved ? (
              <div className="bg-primary/10 border border-primary/25 rounded-xl p-4 flex items-center gap-3">
                <CheckCircle2 size={20} className="text-primary shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-foreground">Proposal Approved</p>
                  <p className="text-xs text-muted-foreground">
                    Thank you! We will send your deposit invoice and lock in your project dates shortly.
                  </p>
                </div>
              </div>
            ) : (
              <form onSubmit={handleApprove} className="space-y-3">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-primary">
                  <Sparkles size={12} /> Ready to Move Forward?
                </div>
                <input
                  type="text"
                  placeholder="Your full name (for approval record)"
                  value={signerName}
                  onChange={(e) => setSignerName(e.target.value)}
                  className="w-full bg-accent border border-border rounded-xl py-2.5 px-3.5 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary"
                />
                <button
                  type="submit"
                  disabled={approving}
                  className="w-full bg-primary text-primary-foreground py-3.5 px-5 rounded-xl font-bold text-xs uppercase tracking-widest shadow-glow hover:opacity-95 disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {approving ? (
                    <>
                      <Loader2 size={15} className="animate-spin" /> Recording Approval…
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={15} /> Approve Proposal ({fmt(estimate.total)})
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </header>

        <footer className="bg-card/60 border border-border rounded-2xl p-5 space-y-3 text-center">
          {estimate.terms && (
            <div className="text-left space-y-1.5 pb-3 border-b border-border">
              <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-muted-foreground">
                <Shield size={11} className="text-primary" /> Terms &amp; Craftsmanship Warranty
              </div>
              <p className="text-[11px] text-muted-foreground whitespace-pre-line leading-relaxed">
                {estimate.terms}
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

export default ClientEstimateView;
