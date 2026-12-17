import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileSearch,
  FolderPlus,
  Loader2,
  Mail,
  Moon,
  MapPin,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  triageBidOrInquiry,
  SAMPLE_PLANHUB_ITB,
  type BidTriageResult,
  type TriageCategory,
} from '@/lib/bidTriage';
import { openGmailCompose } from '@/lib/gmail';
import { useSaveContact, type DbContact } from '@/hooks/useContacts';
import { useSaveProject } from '@/hooks/useProjects';

interface BidTriageModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingContacts: DbContact[];
}

const CATEGORY_LABELS: Record<TriageCategory, string> = {
  GC_BID_INVITE: 'GC Bid Invite',
  NEW_PROJECT_INQUIRY: 'New Project Inquiry',
  ACTIVE_PROJECT_OR_SUBMITTAL: 'Active Project / Submittal',
  INVOICE_OR_FOLLOWUP: 'Invoice / Follow-Up',
  NOISE_OR_VENDOR_SPAM: 'Noise / Vendor Spam',
};

export const BidTriageModal: React.FC<BidTriageModalProps> = ({
  open,
  onOpenChange,
  existingContacts,
}) => {
  const navigate = useNavigate();
  const saveContact = useSaveContact();
  const saveProject = useSaveProject();

  const [rawText, setRawText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<BidTriageResult | null>(null);
  const [draftSubject, setDraftSubject] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [savedContactId, setSavedContactId] = useState<string | null>(null);

  const handleAnalyze = async () => {
    if (!rawText.trim()) {
      toast.error('Paste a PlanHub bid, GC email, or client inquiry first');
      return;
    }
    setAnalyzing(true);
    setSavedContactId(null);
    try {
      const res = await triageBidOrInquiry(rawText);
      setResult(res);
      setDraftSubject(res.reply_subject);
      setDraftBody(res.reply_draft);
      toast.success(
        res.engine === 'ai'
          ? `Triaged with DeepSeek AI — Fit ${res.fit_score}/5 (${res.verdict})`
          : `Triaged locally — Fit ${res.fit_score}/5 (${res.verdict})`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not analyze text');
    } finally {
      setAnalyzing(false);
    }
  };

  const ensureContactSaved = async (): Promise<string | null> => {
    if (!result) return null;
    if (savedContactId) return savedContactId;

    const emailLower = (result.contact_email || '').trim().toLowerCase();
    const nameLower = (result.gc_or_client_name || '').trim().toLowerCase();
    const existing = existingContacts.find(
      (c) =>
        (emailLower && (c.email || '').trim().toLowerCase() === emailLower) ||
        (nameLower && c.name.trim().toLowerCase() === nameLower),
    );
    if (existing) {
      setSavedContactId(existing.id);
      return existing.id;
    }

    const name = result.gc_or_client_name || result.project_name || 'Bid Contact';
    const noteLines = [
      `[Bid Triage · Fit ${result.fit_score}/5 · ${result.verdict}]`,
      result.project_name ? `Project: ${result.project_name}` : null,
      result.bid_due_date ? `Bid Due: ${result.bid_due_date}` : null,
      result.division_09_scopes.length ? `Scopes: ${result.division_09_scopes.join(', ')}` : null,
      result.summary,
    ].filter(Boolean);

    const created = await saveContact.mutateAsync({
      name,
      email: result.contact_email || null,
      phone: result.contact_phone || null,
      address: result.city_state || null,
      type: result.category === 'GC_BID_INVITE' ? 'Lead' : 'Client',
      status: 'Pending',
      notes: noteLines.join('\n'),
    });
    setSavedContactId(created.id);
    return created.id;
  };

  const handleSaveToOutreach = async () => {
    try {
      const id = await ensureContactSaved();
      if (id) toast.success('Saved contact & bid summary to Outreach');
    } catch {
      /* global toast */
    }
  };

  const handleCreateBiddingProject = async () => {
    if (!result) return;
    try {
      const contactId = await ensureContactSaved();
      const projName = result.project_name || `${result.gc_or_client_name || 'Commercial'} Bid`;
      const notes = [
        `Fit Score: ${result.fit_score}/5 (${result.verdict})`,
        result.bid_due_date ? `Bid Due: ${result.bid_due_date}` : null,
        result.division_09_scopes.length ? `Div 09 Scopes: ${result.division_09_scopes.join(', ')}` : null,
        result.estimated_sf ? `Estimated Area: ${result.estimated_sf.toLocaleString()} SF` : null,
        result.summary,
      ]
        .filter(Boolean)
        .join('\n');

      const created = await saveProject.mutateAsync({
        name: projName,
        contact_id: contactId,
        status: 'Bidding',
        address: result.city_state || null,
        notes,
      });
      toast.success(`Created Bidding project "${created.name}"`);
      onOpenChange(false);
      navigate(`/projects/${created.id}`);
    } catch {
      /* global toast */
    }
  };

  const handleCopyDraft = async () => {
    try {
      await navigator.clipboard.writeText(`Subject: ${draftSubject}\n\n${draftBody}`);
      toast.success('Reply draft copied');
    } catch {
      toast.error('Could not copy automatically');
    }
  };

  const handleOpenGmail = () => {
    if (!result) return;
    openGmailCompose(result.contact_email || '', draftSubject, draftBody);
    toast.success('Opened draft in Gmail (never auto-sent — review before sending)');
  };

  const verdictStyle =
    result?.verdict === 'PURSUE'
      ? 'bg-primary/15 text-primary border-primary/35'
      : result?.verdict === 'PASS'
        ? 'bg-destructive/15 text-destructive border-destructive/35'
        : 'bg-amber-500/15 text-amber-300 border-amber-500/35';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col p-0 overflow-hidden bg-card border-border">
        <DialogHeader className="px-5 py-4 border-b border-border shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div>
              <DialogTitle className="font-serif text-lg text-foreground flex items-center gap-2">
                <FileSearch size={18} className="text-primary" />
                Division 09 Bid &amp; Inquiry Triage
              </DialogTitle>
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mt-0.5">
                PlanHub · BuildingConnected · GC Invites · Client Emails (Draft-Only, Never Auto-Sends)
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Input box */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                Paste PlanHub Project Text or Email Thread
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRawText(SAMPLE_PLANHUB_ITB);
                    setResult(null);
                  }}
                  className="text-[10px] font-bold uppercase tracking-wider text-primary hover:underline"
                >
                  Load Sample PlanHub ITB
                </button>
                {rawText && (
                  <button
                    type="button"
                    onClick={() => {
                      setRawText('');
                      setResult(null);
                      setSavedContactId(null);
                    }}
                    className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground inline-flex items-center gap-0.5"
                  >
                    <X size={11} /> Clear
                  </button>
                )}
              </div>
            </div>

            <textarea
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Paste any PlanHub project summary, BuildingConnected ITB, or client email here..."
              className="w-full bg-accent border border-border rounded-xl p-3 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:ring-1 focus:ring-primary resize-y"
            />

            <button
              type="button"
              onClick={handleAnalyze}
              disabled={analyzing || !rawText.trim()}
              className="w-full bg-primary text-primary-foreground py-2.5 px-4 rounded-xl font-bold text-xs uppercase tracking-widest shadow-glow disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              {analyzing ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Analyzing Scope &amp; Guardrails…
                </>
              ) : (
                <>
                  <Sparkles size={14} /> Analyze Bid / Inquiry
                </>
              )}
            </button>
          </div>

          {/* Triage Result */}
          {result && (
            <div className="space-y-4 pt-2 border-t border-border">
              {/* Verdict Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-accent/60 border border-border rounded-xl p-3.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold uppercase tracking-widest ${verdictStyle}`}>
                    {result.verdict} · Fit {result.fit_score}/5
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-card border border-border text-[10px] font-bold uppercase tracking-wider text-foreground">
                    {CATEGORY_LABELS[result.category]}
                  </span>
                </div>
                <span className="text-[10px] font-mono text-muted-foreground">
                  {result.engine === 'ai' ? 'DeepSeek V4.1 Flash' : 'Local Rules Engine'}
                </span>
              </div>

              {/* Guardrail Flags */}
              {(result.flags.lacquer_or_oil_warning ||
                result.flags.crew_needed ||
                result.flags.night_shift_hepa ||
                result.flags.travel_over_90m) && (
                <div className="flex flex-wrap gap-2">
                  {result.flags.lacquer_or_oil_warning && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-destructive/15 border border-destructive/35 text-destructive text-[11px] font-semibold">
                      <AlertTriangle size={12} /> Lacquer / Oil Exclusion
                    </span>
                  )}
                  {result.flags.crew_needed && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[11px] font-semibold">
                      <Users size={12} /> &gt; 1,200 SF · Crew Needed
                    </span>
                  )}
                  {result.flags.night_shift_hepa && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary/15 border border-primary/35 text-primary text-[11px] font-semibold">
                      <Moon size={12} /> Night Shift / HEPA Advantage
                    </span>
                  )}
                  {result.flags.travel_over_90m && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-card border border-border text-muted-foreground text-[11px] font-semibold">
                      <MapPin size={12} /> Travel &gt; 1.5 hr (Hotel + Food)
                    </span>
                  )}
                </div>
              )}

              {/* Summary + Extracted Fields */}
              <div className="bg-accent/40 border border-border rounded-xl p-3.5 space-y-3">
                <p className="text-xs text-foreground leading-relaxed">{result.summary}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-2 border-t border-border/60">
                  <div>
                    <span className="text-[9px] uppercase tracking-widest text-muted-foreground font-bold block">Project</span>
                    <span className="text-foreground font-medium">{result.project_name || '—'}</span>
                  </div>
                  <div>
                    <span className="text-[9px] uppercase tracking-widest text-muted-foreground font-bold block">GC / Client</span>
                    <span className="text-foreground font-medium">{result.gc_or_client_name || '—'}</span>
                  </div>
                  <div>
                    <span className="text-[9px] uppercase tracking-widest text-muted-foreground font-bold block">Real Contact Email</span>
                    <span className="text-foreground font-mono text-[11px]">{result.contact_email || 'None found (relay stripped)'}</span>
                  </div>
                  <div>
                    <span className="text-[9px] uppercase tracking-widest text-muted-foreground font-bold block">Location / Bid Due</span>
                    <span className="text-foreground">
                      {[result.city_state, result.bid_due_date ? `Due ${result.bid_due_date}` : null]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </span>
                  </div>
                </div>

                {result.division_09_scopes.length > 0 && (
                  <div className="pt-2 border-t border-border/60 flex flex-wrap gap-1.5">
                    {result.division_09_scopes.map((scope) => (
                      <span
                        key={scope}
                        className="px-2 py-0.5 rounded bg-primary/10 border border-primary/25 text-primary text-[10px] font-semibold inline-flex items-center gap-1"
                      >
                        <Briefcase size={10} /> {scope}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* 1-Tap CRM Actions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleSaveToOutreach}
                  disabled={saveContact.isPending}
                  className="py-2.5 px-3 rounded-xl border border-primary/40 bg-primary/10 hover:bg-primary/20 text-primary text-[10px] font-bold uppercase tracking-widest inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {savedContactId ? <CheckCircle2 size={13} /> : <UserPlus size={13} />}
                  {savedContactId ? 'Saved to Outreach' : 'Save GC / Lead to Outreach'}
                </button>
                <button
                  type="button"
                  onClick={handleCreateBiddingProject}
                  disabled={saveProject.isPending}
                  className="py-2.5 px-3 rounded-xl border border-border bg-card hover:border-primary/40 text-foreground text-[10px] font-bold uppercase tracking-widest inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <FolderPlus size={13} className="text-primary" />
                  Create Bidding Project
                </button>
              </div>

              {/* Draft Reply (Never Auto-Sends) */}
              <div className="space-y-2 pt-2 border-t border-border">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-primary inline-flex items-center gap-1.5">
                    <ClipboardCheck size={12} /> Compliant Reply Draft (Review Before Sending)
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyDraft}
                      className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
                    >
                      <Copy size={11} /> Copy
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenGmail}
                      className="px-2.5 py-1 rounded-lg bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-widest inline-flex items-center gap-1"
                    >
                      <Mail size={11} /> Open in Gmail
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={draftSubject}
                  onChange={(e) => setDraftSubject(e.target.value)}
                  aria-label="Draft subject"
                  className="w-full bg-accent border border-border rounded-lg py-1.5 px-3 text-xs text-foreground outline-none focus:ring-1 focus:ring-primary"
                />
                <textarea
                  rows={7}
                  value={draftBody}
                  onChange={(e) => setDraftBody(e.target.value)}
                  aria-label="Draft body"
                  className="w-full bg-accent border border-border rounded-xl p-3 text-xs text-foreground leading-relaxed outline-none focus:ring-1 focus:ring-primary resize-y"
                />
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
