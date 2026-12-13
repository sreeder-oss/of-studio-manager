import { parseLocalDate, todayLocal, daysFromTodayLocal } from '@/lib/utils';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  ChevronRight,
  FileSpreadsheet,
  CheckCircle,
  Clock,
  AlertCircle,
  Shield,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useInvoices, useSaveInvoice, nextInvoiceNumber } from '@/hooks/useInvoices';
import { useContacts } from '@/hooks/useContacts';
import { useProjects } from '@/hooks/useProjects';
import { PRIVACY_NOTICE } from '@/lib/legal';
import { useSettings, renderTerms } from '@/hooks/useSettings';
import { ClientPicker } from '@/components/ClientPicker';
import { QuickContactDialog } from '@/components/QuickCreateDialogs';
import { toast } from 'sonner';

interface DirectLine {
  id: string;
  description: string;
  amount: string;
}

const makeLine = (): DirectLine => ({
  id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  description: '',
  amount: '',
});

const Invoices: React.FC = () => {
  const navigate = useNavigate();
  const { settings } = useSettings();
  const { data: invoices = [], isLoading } = useInvoices();
  const { data: contacts = [] } = useContacts();
  const { data: projects = [] } = useProjects();
  const saveInvoice = useSaveInvoice();

  const [searchTerm, setSearchTerm] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [quickClientOpen, setQuickClientOpen] = useState(false);
  const [contactId, setContactId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [dueDate, setDueDate] = useState(() => daysFromTodayLocal(15));
  const [lines, setLines] = useState<DirectLine[]>(() => [makeLine()]);
  const [notes, setNotes] = useState('');

  const filteredInvoices = invoices.filter(inv => {
    const contact = contacts.find(c => c.id === inv.contact_id);
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      (contact?.name || '').toLowerCase().includes(q) ||
      (inv.invoice_number || '').toLowerCase().includes(q)
    );
  });

  const totals = invoices.reduce((acc, inv) => {
    if (inv.status === 'paid') acc.paid += Number(inv.total || 0);
    else {
      acc.paid += Number(inv.amount_paid || 0) + Number(inv.deposit_applied || 0);
      acc.outstanding += Number(inv.balance_due ?? inv.total ?? 0);
      acc.unpaidCount += 1;
    }
    return acc;
  }, { paid: 0, outstanding: 0, unpaidCount: 0 });

  const getStatusInfo = (inv: typeof invoices[0]) => {
    const isOverdue = inv.status === 'overdue' || (inv.status !== 'paid' && inv.due_date && inv.due_date.slice(0, 10) < todayLocal());
    if (inv.status === 'paid') return { label: 'Paid', classes: 'bg-primary/10 text-primary border-primary/20', icon: <CheckCircle size={10} className="mr-1" /> };
    if (inv.status === 'partial' && !isOverdue) return { label: 'Partial', classes: 'bg-warning/10 text-warning border-warning/20', icon: <Clock size={10} className="mr-1" /> };
    if (isOverdue) return { label: 'Overdue', classes: 'bg-destructive/10 text-destructive border-destructive/20', icon: <AlertCircle size={10} className="mr-1" /> };
    return { label: 'Pending', classes: 'bg-warning/10 text-warning border-warning/20', icon: <Clock size={10} className="mr-1" /> };
  };

  const resetForm = () => {
    setContactId('');
    setProjectId('');
    setDueDate(daysFromTodayLocal(15));
    setLines([makeLine()]);
    setNotes('');
  };

  const openCreateModal = () => {
    resetForm();
    setCreateOpen(true);
  };

  const parsedLines = lines
    .map((l) => ({
      id: l.id,
      description: l.description.trim(),
      amount: Math.round((parseFloat(l.amount) || 0) * 100) / 100,
    }))
    .filter((l) => l.description.length > 0 && l.amount > 0);

  const subtotal = Math.round(parsedLines.reduce((s, l) => s + l.amount, 0) * 100) / 100;
  const taxRate = Number(settings.default_tax_rate || 0);
  const taxApplied = Math.round(subtotal * taxRate * 100) / 100;
  const grandTotal = Math.round((subtotal + taxApplied) * 100) / 100;

  const handleCreateDirectInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactId) {
      toast.error('Please select a client');
      return;
    }
    if (parsedLines.length === 0 || grandTotal <= 0) {
      toast.error('Add at least one line item with a description and amount');
      return;
    }
    try {
      const invoice_number = nextInvoiceNumber(invoices.map((i) => i.invoice_number));
      const created = await saveInvoice.mutateAsync({
        contact_id: contactId,
        project_id: projectId || null,
        estimate_id: null,
        invoice_number,
        status: 'draft',
        line_items: parsedLines as any,
        subtotal,
        tax_rate: taxRate,
        tax_amount: taxApplied,
        tax_applied: taxApplied,
        total: grandTotal,
        due_date: dueDate || todayLocal(),
        notes: notes.trim() || null,
        terms: renderTerms(settings).join('\n\n'),
      });
      setCreateOpen(false);
      toast.success(`Invoice ${invoice_number} created`);
      navigate(`/invoices/${created.id}`);
    } catch {
      /* global toast */
    }
  };

  if (isLoading) return <div className="text-center py-20 text-muted-foreground text-sm">Loading invoices...</div>;

  const clientProjects = projects.filter(
    (p) => !contactId || !p.contact_id || p.contact_id === contactId,
  );

  return (
    <div className="space-y-4 animate-fade-in pb-20 max-w-5xl mx-auto">
      <header className="flex items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-serif text-foreground tracking-tight">Invoices</h2>
          <p className="text-muted-foreground text-[9px] uppercase tracking-widest mt-0.5 font-bold">Financial Management</p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="bg-primary text-primary-foreground px-3.5 py-2 rounded-xl font-bold text-[10px] uppercase tracking-widest shadow-glow inline-flex items-center gap-1.5 hover:opacity-95"
        >
          <Plus size={14} /> New Invoice
        </button>
      </header>

      <div className="grid grid-cols-2 gap-3">
        <div className="bg-card p-4 rounded-xl border border-border shadow-soft">
          <div className="flex items-center gap-1.5 mb-2 text-warning">
            <Clock size={14} />
            <span className="text-[9px] font-bold uppercase tracking-widest">Unpaid</span>
          </div>
          <p className="font-serif text-xl text-foreground tabular-nums">${totals.outstanding.toLocaleString(undefined, { maximumFractionDigits: 0 })}</p>
          <p className="text-[9px] text-muted-foreground mt-1 uppercase tracking-widest font-bold">{totals.unpaidCount} Due</p>
        </div>
        <div className="bg-card p-4 rounded-xl border border-border shadow-soft">
          <div className="flex items-center gap-1.5 mb-2 text-primary">
            <CheckCircle size={14} />
            <span className="text-[9px] font-bold uppercase tracking-widest">Paid</span>
          </div>
          <p className="font-serif text-xl text-foreground tabular-nums">${totals.paid.toLocaleString(undefined, { maximumFractionDigits: 0 })}</p>
          <p className="text-[9px] text-muted-foreground mt-1 uppercase tracking-widest font-bold">Processed</p>
        </div>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={14} />
        <input type="text" placeholder="Search invoices by client or number..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full bg-card border border-border rounded-xl py-2 pl-9 pr-4 text-xs text-foreground placeholder-muted-foreground outline-none focus:ring-1 focus:ring-primary" />
      </div>

      <div className="space-y-3">
        {filteredInvoices.length === 0 ? (
          <div className="text-center py-10 bg-card rounded-xl border border-dashed border-border space-y-2">
            <p className="text-muted-foreground text-[11px]">No invoices yet.</p>
            <button
              type="button"
              onClick={openCreateModal}
              className="text-primary text-[10px] font-bold uppercase tracking-widest hover:underline inline-flex items-center gap-1"
            >
              <Plus size={12} /> Create your first invoice
            </button>
          </div>
        ) : (
          filteredInvoices.map(inv => {
            const contact = contacts.find(c => c.id === inv.contact_id);
            const status = getStatusInfo(inv);
            const total = Number(inv.total || 0);
            return (
              <div key={inv.id} onClick={() => navigate(`/invoices/${inv.id}`)}
                className="group bg-card p-3.5 rounded-xl shadow-soft border border-border hover:border-primary/20 transition-all cursor-pointer">
                <div className="flex justify-between items-start mb-1">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-accent flex items-center justify-center text-muted-foreground group-hover:text-primary transition-colors border border-border">
                      <FileSpreadsheet size={16} />
                    </div>
                    <div>
                      <span className="font-serif font-bold text-foreground text-sm block leading-none">{contact?.name || 'Client'}</span>
                      {inv.invoice_number && <span className="text-[10px] text-primary font-bold tracking-widest mr-2">{inv.invoice_number}</span>}
                      <span className="text-[10px] text-muted-foreground font-bold tracking-tight mt-0.5 inline-block">
                        {inv.created_at ? new Date(inv.created_at).toLocaleDateString() : ''}
                      </span>
                    </div>
                  </div>
                  <span className={`text-[8px] font-bold px-2 py-0.5 rounded uppercase tracking-widest border flex items-center ${status.classes}`}>
                    {status.icon} {status.label}
                  </span>
                </div>
                <div className="flex justify-between items-end mt-3 pl-11">
                  <div className="text-[9px] text-muted-foreground uppercase tracking-widest font-bold">
                    {inv.paid ? 'Paid' : 'Due'}: {inv.due_date ? parseLocalDate(inv.due_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : 'N/A'}
                  </div>
                  <div className="flex items-center gap-2">
                    <p className="font-serif font-bold text-foreground text-base tabular-nums">${total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                    <ChevronRight size={14} className="text-muted-foreground group-hover:text-primary transition-colors" />
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="bg-card/50 border border-border rounded-xl p-4 space-y-2">
        <div className="flex items-center gap-2 mb-2">
          <Shield size={12} className="text-primary" />
          <span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">Terms & Privacy</span>
        </div>
        {renderTerms(settings).map((t, i) => <p key={i} className="text-[9px] text-muted-foreground leading-relaxed">{t}</p>)}
        <p className="text-[9px] text-muted-foreground/60 leading-relaxed italic">{PRIVACY_NOTICE}</p>
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-card border border-border rounded-2xl shadow-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div>
                <h3 className="font-serif text-lg text-foreground">New Direct Invoice</h3>
                <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-bold">
                  No estimate required · Ready for Stripe Pay Link
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close"
                className="p-1.5 rounded-full hover:bg-accent text-muted-foreground"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateDirectInvoice} className="p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[9px] font-bold uppercase tracking-widest text-muted-foreground mb-1">
                    Client *
                  </label>
                  <ClientPicker
                    contacts={contacts}
                    value={contactId}
                    onChange={setContactId}
                    onCreateNew={() => setQuickClientOpen(true)}
                  />
                </div>
                <div>
                  <label className="block text-[9px] font-bold uppercase tracking-widest text-muted-foreground mb-1">
                    Project (Optional)
                  </label>
                  <select
                    value={projectId}
                    onChange={(e) => setProjectId(e.target.value)}
                    className="w-full bg-card border border-border rounded-lg py-2 px-2.5 text-xs text-foreground outline-none focus:ring-1 focus:ring-primary min-h-[36px]"
                  >
                    <option value="">No project</option>
                    {clientProjects.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">
                    Due Date
                  </label>
                  <div className="flex gap-1.5">
                    {[
                      { label: 'Today', days: 0 },
                      { label: 'Net 15', days: 15 },
                      { label: 'Net 30', days: 30 },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setDueDate(opt.days === 0 ? todayLocal() : daysFromTodayLocal(opt.days))}
                        className="px-2 py-0.5 rounded border border-border bg-accent/60 hover:border-primary/40 text-[9px] font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full bg-accent border border-border rounded-xl py-2 px-3 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">
                    Line Items *
                  </label>
                  <button
                    type="button"
                    onClick={() => setLines((prev) => [...prev, makeLine()])}
                    className="text-[10px] font-bold uppercase tracking-widest text-primary hover:underline inline-flex items-center gap-1"
                  >
                    <Plus size={11} /> Add Line
                  </button>
                </div>

                {lines.map((line, idx) => (
                  <div key={line.id} className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder={idx === 0 ? 'e.g. Limewash deposit, sample board, or test charge' : 'Description'}
                      value={line.description}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l) => (l.id === line.id ? { ...l, description: e.target.value } : l)),
                        )
                      }
                      className="flex-1 bg-accent border border-border rounded-xl py-2 px-3 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      inputMode="decimal"
                      placeholder="$0.00"
                      value={line.amount}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l) => (l.id === line.id ? { ...l, amount: e.target.value } : l)),
                        )
                      }
                      className="w-28 bg-accent border border-border rounded-xl py-2 px-3 text-sm text-foreground tabular-nums outline-none focus:ring-1 focus:ring-primary"
                    />
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((l) => l.id !== line.id))}
                        aria-label="Remove line"
                        className="p-2 text-destructive/70 hover:text-destructive"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-[9px] font-bold uppercase tracking-widest text-muted-foreground mb-1">
                  Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional scope or payment notes..."
                  className="w-full bg-accent border border-border rounded-xl py-2 px-3 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary resize-none"
                />
              </div>

              <div className="bg-accent/60 border border-border rounded-xl p-3 space-y-1 text-xs">
                <div className="flex justify-between text-muted-foreground">
                  <span>Subtotal</span>
                  <span className="tabular-nums">${subtotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </div>
                {taxApplied > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Tax ({(taxRate * 100).toFixed(2)}%)</span>
                    <span className="tabular-nums">${taxApplied.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold text-foreground pt-1 border-t border-border/60">
                  <span>Invoice Total</span>
                  <span className="font-serif text-primary tabular-nums">${grandTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="flex-1 bg-accent text-foreground py-2.5 rounded-xl font-bold text-[10px] uppercase tracking-widest"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveInvoice.isPending || !contactId || grandTotal <= 0}
                  className="flex-1 bg-primary text-primary-foreground py-2.5 rounded-xl font-bold text-[10px] uppercase tracking-widest shadow-glow disabled:opacity-50"
                >
                  {saveInvoice.isPending ? 'Creating…' : 'Create Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <QuickContactDialog
        open={quickClientOpen}
        onOpenChange={setQuickClientOpen}
        onCreated={(c) => setContactId(c.id)}
      />
    </div>
  );
};

export default Invoices;
