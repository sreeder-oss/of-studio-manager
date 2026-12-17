import React, { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useSettings, useSaveSettings, DEFAULT_TERMS_TEXT, type Settings as S } from '@/hooks/useSettings';
import { useAIAssistantOptional } from '@/contexts/AIAssistantContext';
import {
  AI_MODELS,
  getStoredModelId,
  setStoredModelId,
  getStoredDeepSeekKey,
  setStoredDeepSeekKey,
  getStoredBackupKey,
  setStoredBackupKey,
  VISUALIZER_MODELS,
  getStoredVisualizerModel,
  setStoredVisualizerModel,
  getStoredVisualizerKey,
  setStoredVisualizerKey,
} from '@/lib/aiModels';
import { Check, Brain, Key, Eye, EyeOff, ShieldCheck, Sparkles, Landmark, Copy, Loader2, FileSignature, Calendar, Mic } from 'lucide-react';
import { toast } from 'sonner';
import { getStripeStatus, getStripeWebhookUrl, type StripeStatusResult } from '@/lib/stripePayments';
import { getDocuSignStatus, getDocuSignWebhookUrl, type DocuSignStatusResult } from '@/lib/docusign';

type PctKey = 'default_tax_rate' | 'default_deposit_pct' | 'default_waste_factor' | 'sundries_pct';
type MoneyKey = 'minimum_charge' | 'mobilization_fee';

const PCT_FIELDS: [PctKey, string, string][] = [
  ['default_tax_rate', 'Sales Tax %', 'Default is 0%. Hidden on estimates & invoices until set > 0.'],
  ['default_deposit_pct', 'Deposit Requested %', 'Standard upfront deposit required to schedule work.'],
  ['default_waste_factor', 'Material Waste Factor %', 'Standard 12% allowance for cuts, mixing loss, and surface prep.'],
  ['sundries_pct', 'Material Handling %', 'Fair handling & procurement fee on materials (default 10%, below standard 20–30%).'],
];
const MONEY_FIELDS: [MoneyKey, string, string][] = [
  ['minimum_charge', 'Plaster Minimum Charge ($)', 'Minimum charge for plaster work (multi-day staging/cure process) + materials.'],
  ['mobilization_fee', 'Mobilization / Trip Fee ($)', 'Optional transport/staging charge for jobs outside local area.'],
];

const inputCls = 'w-full bg-accent border border-border rounded-lg p-2 text-foreground text-xs outline-none focus:ring-1 focus:ring-primary';
const labelCls = 'block text-[9px] font-bold uppercase tracking-widest text-muted-foreground mb-1';

const Settings: React.FC = () => {
  const { settings, isLoading } = useSettings();
  const save = useSaveSettings();
  const aiCtx = useAIAssistantOptional();
  const [currentModel, setCurrentModel] = useState<string>(() => aiCtx?.modelId ?? getStoredModelId());
  const [f, setF] = useState<Record<string, string>>({});
  const [apiKey, setApiKey] = useState<string>(() => getStoredDeepSeekKey());
  const [showKey, setShowKey] = useState(false);
  const [backupApiKey, setBackupApiKey] = useState<string>(() => getStoredBackupKey());
  const [showBackupKey, setShowBackupKey] = useState(false);
  const [visualizerModel, setVisualizerModel] = useState<string>(() => getStoredVisualizerModel());
  const [visualizerKey, setVisualizerKey] = useState<string>(() => getStoredVisualizerKey());
  const [savedVisualizerKey, setSavedVisualizerKey] = useState<string>(() => getStoredVisualizerKey());
  const [showVisualizerKey, setShowVisualizerKey] = useState(false);
  const [stripeStatus, setStripeStatus] = useState<StripeStatusResult | null>(null);
  const [checkingStripe, setCheckingStripe] = useState(false);
  const webhookUrl = getStripeWebhookUrl();
  const [dsStatus, setDsStatus] = useState<DocuSignStatusResult | null>(null);
  const [checkingDs, setCheckingDs] = useState(false);
  const dsWebhookUrl = getDocuSignWebhookUrl();

  const handleCheckStripe = async () => {
    setCheckingStripe(true);
    try {
      const status = await getStripeStatus();
      setStripeStatus(status);
      if (status.configured) {
        toast.success(`Stripe connected (${status.mode === 'live' ? 'Live' : 'Test'} mode)`);
      } else {
        toast.message('Stripe secret key not added yet in Cloud Secrets');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not check Stripe status');
    } finally {
      setCheckingStripe(false);
    }
  };

  const handleCopyWebhookUrl = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      toast.success('Stripe webhook URL copied');
    } catch {
      toast.error('Could not copy automatically');
    }
  };

  const handleCheckDocuSign = async () => {
    setCheckingDs(true);
    try {
      const status = await getDocuSignStatus();
      setDsStatus(status);
      if (status.configured) {
        toast.success(`DocuSign connected (${status.environment === 'prod' ? 'Production' : 'Developer Demo'}${status.accountName ? ` · ${status.accountName}` : ''})`);
      } else if (status.error) {
        toast.error(status.error);
      } else {
        toast.message('DocuSign secrets not added yet in Cloud Secrets');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not check DocuSign status');
    } finally {
      setCheckingDs(false);
    }
  };

  const handleCopyDsWebhookUrl = async () => {
    try {
      await navigator.clipboard.writeText(dsWebhookUrl);
      toast.success('DocuSign Connect webhook URL copied');
    } catch {
      toast.error('Could not copy automatically');
    }
  };

  useEffect(() => {
    if (aiCtx?.modelId) {
      setCurrentModel(aiCtx.modelId);
    }
  }, [aiCtx?.modelId]);

  useEffect(() => {
    void supabase.auth.getUser().then(({ data: { user } }) => {
      const meta = user?.user_metadata as Record<string, unknown> | undefined;
      if (!meta) return;
      if (typeof meta.visualizer_api_key === 'string' && meta.visualizer_api_key.trim() && !getStoredVisualizerKey()) {
        setStoredVisualizerKey(meta.visualizer_api_key);
        setVisualizerKey(meta.visualizer_api_key);
        setSavedVisualizerKey(meta.visualizer_api_key);
      }
      if (typeof meta.deepseek_api_key === 'string' && meta.deepseek_api_key.trim() && !getStoredDeepSeekKey()) {
        setStoredDeepSeekKey(meta.deepseek_api_key);
        setApiKey(meta.deepseek_api_key);
      }
      if (typeof meta.gemma_api_key === 'string' && meta.gemma_api_key.trim() && !getStoredBackupKey()) {
        setStoredBackupKey(meta.gemma_api_key);
        setBackupApiKey(meta.gemma_api_key);
      }
    });
  }, []);

  const syncKeysToAccount = async (patch: Record<string, string | null>) => {
    try {
      await supabase.auth.updateUser({ data: patch });
    } catch {
      // non-blocking; localStorage copy is already saved
    }
  };

  const handleModelChange = (id: string) => {
    setCurrentModel(id);
    setStoredModelId(id);
    if (aiCtx) {
      aiCtx.setModelId(id);
    }
    const label = AI_MODELS.find((m) => m.id === id)?.label ?? 'AI model';
    toast.success(`Active AI engine switched to ${label}`);
  };

  const handleSaveApiKey = async () => {
    setStoredDeepSeekKey(apiKey);
    await syncKeysToAccount({ deepseek_api_key: apiKey.trim() || null });
    if (apiKey.trim()) {
      toast.success('Primary API key saved & synced to your account');
    } else {
      toast.info('Primary API key cleared');
    }
  };

  const handleSaveBackupKey = async () => {
    setStoredBackupKey(backupApiKey);
    await syncKeysToAccount({ gemma_api_key: backupApiKey.trim() || null });
    if (backupApiKey.trim()) {
      toast.success('Backup Gemma OpenRouter key saved & synced to your account');
    } else {
      toast.info('Backup Gemma key cleared (will reuse primary OpenRouter key)');
    }
  };

  const handleVisualizerModelChange = (id: string) => {
    setVisualizerModel(id);
    setStoredVisualizerModel(id);
    void syncKeysToAccount({ visualizer_model: id });
    const label = VISUALIZER_MODELS.find((m) => m.id === id)?.label ?? 'Visualizer model';
    toast.success(`Finish Visualizer model set to ${label}`);
  };

  const handleSaveVisualizerKey = async () => {
    const cleaned = visualizerKey.replace(/^Bearer\s+/i, '').trim();
    if (cleaned && !cleaned.startsWith('sk-or-')) {
      toast.error('OpenRouter keys must start with sk-or-... (copy the full key from openrouter.ai/keys)');
      return;
    }
    setVisualizerKey(cleaned);
    setStoredVisualizerKey(cleaned);
    setSavedVisualizerKey(cleaned);
    await syncKeysToAccount({ visualizer_api_key: cleaned || null });
    if (cleaned) {
      toast.success('Finish Visualizer OpenRouter key saved & synced across updates');
    } else {
      toast.info('Visualizer key cleared (will reuse primary OpenRouter key)');
    }
  };

  useEffect(() => {
    if (isLoading) return;
    const next: Record<string, string> = {};
    PCT_FIELDS.forEach(([k]) => { next[k] = String(+(Number(settings[k]) * 100).toFixed(4)); });
    MONEY_FIELDS.forEach(([k]) => { next[k] = String(settings[k] ?? 0); });
    next.company_name = settings.company_name || '';
    next.company_address = settings.company_address || '';
    next.license_number = settings.license_number || '';
    next.payee_name = settings.payee_name || 'Shawn Reeder';
    next.zelle_contact = settings.zelle_contact || '';
    next.terms_text = settings.terms_text || DEFAULT_TERMS_TEXT;
    setF(next);
  }, [isLoading, settings]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const out: Partial<S> = {};
    for (const [k, label] of PCT_FIELDS) {
      const v = parseFloat(f[k]);
      if (!Number.isFinite(v) || v < 0 || v > 100 || (k !== 'default_deposit_pct' && v >= 100)) { toast.error(`${label} must be between 0 and 100`); return; }
      out[k] = v / 100;
    }
    for (const [k, label] of MONEY_FIELDS) {
      const v = parseFloat(f[k] || '0');
      if (!Number.isFinite(v) || v < 0) { toast.error(`${label} can't be negative`); return; }
      out[k] = v;
    }
    if (!f.company_name?.trim()) { toast.error('Company name is required'); return; }
    if (!f.payee_name?.trim()) { toast.error('Checks payable to is required'); return; }
    const cleanedVisKey = visualizerKey.replace(/^Bearer\s+/i, '').trim();
    if (cleanedVisKey && !cleanedVisKey.startsWith('sk-or-')) {
      toast.error('Finish Visualizer OpenRouter key must start with sk-or-...');
      return;
    }
    setStoredDeepSeekKey(apiKey);
    setStoredBackupKey(backupApiKey);
    setStoredVisualizerKey(cleanedVisKey);
    setSavedVisualizerKey(cleanedVisKey);
    await syncKeysToAccount({
      deepseek_api_key: apiKey.trim() || null,
      gemma_api_key: backupApiKey.trim() || null,
      visualizer_api_key: cleanedVisKey || null,
      visualizer_model: visualizerModel,
    });
    try {
      await save.mutateAsync({
        ...(out as S),
        default_overhead_pct: 0,
        default_profit_pct: 0,
        company_name: f.company_name.trim(),
        company_address: f.company_address?.trim() || null,
        license_number: f.license_number?.trim() || null,
        payee_name: f.payee_name.trim(),
        zelle_contact: f.zelle_contact?.trim() || null,
        terms_text: f.terms_text?.trim() || null,
      });
      toast.success('Settings saved');
    } catch { /* global toast */ }
  };

  if (isLoading) return <div className="text-center py-20 text-muted-foreground text-sm">Loading settings...</div>;

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <form onSubmit={submit} className="space-y-4 animate-fade-in pb-20 max-w-2xl mx-auto">
      <header className="flex items-end justify-between">
        <div>
          <h2 className="text-xl font-serif text-foreground tracking-tight">Settings</h2>
          <p className="text-muted-foreground text-[9px] uppercase tracking-widest mt-0.5 font-bold">Estimate & Invoice Defaults</p>
        </div>
        <button type="submit" disabled={save.isPending}
          className="bg-primary text-primary-foreground px-4 py-1.5 rounded-lg font-bold text-[10px] uppercase tracking-widest shadow-glow disabled:opacity-50">
          {save.isPending ? 'Saving...' : 'Save'}
        </button>
      </header>

      <section className="bg-card border border-border rounded-xl p-4 space-y-3">
        <p className="text-[10px] font-bold uppercase tracking-widest text-primary">Company</p>
        <div><label className={labelCls}>Company name</label><input className={inputCls} value={f.company_name || ''} onChange={set('company_name')} /></div>
        <div><label className={labelCls}>Company address</label><input className={inputCls} value={f.company_address || ''} onChange={set('company_address')} /></div>
        <div><label className={labelCls}>License number</label><input className={inputCls} value={f.license_number || ''} onChange={set('license_number')} /></div>
      </section>

      <section className="bg-card border border-border rounded-xl p-4 space-y-3">
        <p className="text-[10px] font-bold uppercase tracking-widest text-primary">Getting paid</p>
        <div><label className={labelCls}>Checks payable to</label><input className={inputCls} value={f.payee_name || ''} onChange={set('payee_name')} /></div>
        <div><label className={labelCls}>Zelle contact (email or phone, optional)</label><input className={inputCls} value={f.zelle_contact || ''} onChange={set('zelle_contact')} /></div>

        <div className="pt-3 mt-1 border-t border-border space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <Landmark size={13} className="text-primary" />
              <span className="text-[10px] font-bold uppercase tracking-widest text-foreground">
                Stripe Online Payments (ACH &amp; Card)
              </span>
            </div>
            <button
              type="button"
              onClick={handleCheckStripe}
              disabled={checkingStripe}
              className="px-3 py-1 rounded-lg border border-primary/40 text-primary text-[10px] font-bold uppercase tracking-widest hover:bg-primary/10 disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              {checkingStripe ? <><Loader2 size={11} className="animate-spin" /> Checking…</> : 'Test Connection'}
            </button>
          </div>

          {stripeStatus && (
            <div className="flex flex-wrap gap-2 text-[10px]">
              <span className={`px-2 py-0.5 rounded border font-bold uppercase tracking-wider ${
                stripeStatus.configured
                  ? 'bg-primary/10 text-primary border-primary/25'
                  : 'bg-warning/10 text-warning border-warning/25'
              }`}>
                {stripeStatus.mode === 'live'
                  ? 'Live Key Connected'
                  : stripeStatus.mode === 'test'
                    ? 'Test Key Connected'
                    : 'STRIPE_SECRET_KEY Missing'}
              </span>
              <span className={`px-2 py-0.5 rounded border font-bold uppercase tracking-wider ${
                stripeStatus.webhookConfigured
                  ? 'bg-primary/10 text-primary border-primary/25'
                  : 'bg-muted text-muted-foreground border-border'
              }`}>
                {stripeStatus.webhookConfigured ? 'Webhook Secret Set' : 'Webhook Secret Pending'}
              </span>
            </div>
          )}

          <p className="text-[11px] text-muted-foreground leading-relaxed">
            Secret keys live securely in <span className="font-semibold text-foreground">Supabase / Lovable Cloud → Edge Function Secrets</span> (<code className="text-[10px]">STRIPE_SECRET_KEY</code> and <code className="text-[10px]">STRIPE_WEBHOOK_SECRET</code>) — never stored in the browser.
          </p>

          <div className="space-y-1">
            <label className={labelCls}>Stripe Webhook Endpoint URL</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={webhookUrl}
                className="flex-1 bg-accent/60 border border-border rounded-lg py-1.5 px-2.5 text-[11px] font-mono text-muted-foreground outline-none select-all"
              />
              <button
                type="button"
                onClick={handleCopyWebhookUrl}
                className="shrink-0 px-3 py-1.5 rounded-lg border border-border bg-card hover:border-primary/40 text-[10px] font-bold uppercase tracking-widest inline-flex items-center gap-1"
              >
                <Copy size={11} /> Copy
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-card border border-border rounded-xl p-4 space-y-4">
        <p className="text-[10px] font-bold uppercase tracking-widest text-primary">Connected Studio Plugins</p>

        {/* DocuSign E-Signature */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <FileSignature size={13} className="text-primary" />
              <span className="text-[10px] font-bold uppercase tracking-widest text-foreground">
                DocuSign E-Signature (Proposals &amp; Change Orders)
              </span>
            </div>
            <button
              type="button"
              onClick={handleCheckDocuSign}
              disabled={checkingDs}
              className="px-3 py-1 rounded-lg border border-primary/40 text-primary text-[10px] font-bold uppercase tracking-widest hover:bg-primary/10 disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              {checkingDs ? <><Loader2 size={11} className="animate-spin" /> Checking…</> : 'Test Connection'}
            </button>
          </div>

          {dsStatus && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-2 text-[10px]">
                <span className={`px-2 py-0.5 rounded border font-bold uppercase tracking-wider ${
                  dsStatus.configured
                    ? 'bg-primary/10 text-primary border-primary/25'
                    : 'bg-warning/10 text-warning border-warning/25'
                }`}>
                  {dsStatus.configured
                    ? `${dsStatus.environment === 'prod' ? 'Production' : 'Developer Demo'} Connected${dsStatus.accountName ? ` · ${dsStatus.accountName}` : ''}`
                    : 'DocuSign Secrets Pending'}
                </span>
                <span className={`px-2 py-0.5 rounded border font-bold uppercase tracking-wider ${
                  dsStatus.webhookConfigured
                    ? 'bg-primary/10 text-primary border-primary/25'
                    : 'bg-muted text-muted-foreground border-border'
                }`}>
                  {dsStatus.webhookConfigured ? 'Connect HMAC Set' : 'Connect HMAC Pending'}
                </span>
              </div>
              {dsStatus.error && (
                <p className="text-[11px] text-warning leading-snug break-all">{dsStatus.error}</p>
              )}
            </div>
          )}

          <p className="text-[11px] text-muted-foreground leading-relaxed">
            Configure <code className="text-[10px]">DOCUSIGN_INTEGRATION_KEY</code>, <code className="text-[10px]">DOCUSIGN_USER_ID</code>, <code className="text-[10px]">DOCUSIGN_RSA_PRIVATE_KEY</code> (or <code className="text-[10px]">DOCUSIGN_ACCESS_TOKEN</code>), <code className="text-[10px]">DOCUSIGN_ENV</code> (<code className="text-[10px]">demo</code> / <code className="text-[10px]">prod</code>), and <code className="text-[10px]">DOCUSIGN_CONNECT_HMAC_KEY</code> in <span className="font-semibold text-foreground">Supabase Edge Function Secrets</span>.
          </p>

          <div className="space-y-1">
            <label className={labelCls}>DocuSign Connect 2.0 Webhook URL</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={dsWebhookUrl}
                className="flex-1 bg-accent/60 border border-border rounded-lg py-1.5 px-2.5 text-[11px] font-mono text-muted-foreground outline-none select-all"
              />
              <button
                type="button"
                onClick={handleCopyDsWebhookUrl}
                className="shrink-0 px-3 py-1.5 rounded-lg border border-border bg-card hover:border-primary/40 text-[10px] font-bold uppercase tracking-widest inline-flex items-center gap-1"
              >
                <Copy size={11} /> Copy
              </button>
            </div>
          </div>
        </div>

        {/* Google Calendar & Scriptivox Quick Status */}
        <div className="pt-3 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="p-3 rounded-lg bg-accent/40 border border-border space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-foreground">
                <Calendar size={12} className="text-primary" /> Google Calendar
              </span>
              <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-primary/15 text-primary border border-primary/25">Active</span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-snug">
              1-tap Site Walk, Multi-Day Plaster/Cure Block, and Proposal Follow-Up scheduling (+ <code className="text-[10px]">.ics</code> export) inside Projects &amp; Estimates.
            </p>
          </div>
          <div className="p-3 rounded-lg bg-accent/40 border border-border space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-foreground">
                <Mic size={12} className="text-primary" /> Scriptivox Notes
              </span>
              <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-primary/15 text-primary border border-primary/25">Active</span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-snug">
              Record site-walk voice memos or paste Scriptivox call transcripts inside Projects to extract structured job notes &amp; estimate scope.
            </p>
          </div>
        </div>
      </section>

      <section className="bg-card border border-border rounded-xl p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Brain size={14} className="text-primary" />
            <p className="text-[10px] font-bold uppercase tracking-widest text-primary">AI Assistant Engine</p>
          </div>
          <span className="flex items-center gap-1.5 text-[9px] uppercase tracking-widest text-muted-foreground font-mono">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            {AI_MODELS.find((m) => m.id === currentModel)?.label ?? 'DeepSeek V4.1 Flash'}
          </span>
        </div>

        {/* Selectable Primary + Backup Model Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {AI_MODELS.map((m) => {
            const isSelected = m.id === currentModel;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => handleModelChange(m.id)}
                className={`text-left p-3.5 rounded-lg border transition-all space-y-1.5 ${
                  isSelected
                    ? 'border-primary bg-primary/10 shadow-sm'
                    : 'border-border bg-accent/40 hover:bg-accent hover:border-border'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-foreground">{m.label}</span>
                    <span className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                      m.role === 'Primary'
                        ? 'bg-primary/20 text-primary'
                        : 'bg-accent text-muted-foreground'
                    }`}>
                      {m.role}
                    </span>
                  </div>
                  {isSelected && <Check size={14} className="text-primary shrink-0" />}
                </div>
                <p className="text-[11px] text-muted-foreground leading-snug">{m.blurb}</p>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-500/5 border border-emerald-500/20 text-[11px] text-muted-foreground">
          <ShieldCheck size={14} className="text-emerald-500 shrink-0" />
          <span>
            <strong className="text-foreground">Auto-Fallback Active:</strong> If DeepSeek V4.1 Flash errors, rate-limits, or times out, the app automatically retries with <strong className="text-foreground">Gemma 4 31B</strong>.
          </span>
        </div>

        {/* Primary API Key Configuration */}
        <div className="pt-2 border-t border-border space-y-2">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-muted-foreground">
              <Key size={12} className="text-primary" />
              Primary API Key (DeepSeek / OpenRouter)
            </label>
            <span className="text-[9px] text-muted-foreground">Direct API or OpenRouter (sk-or-...)</span>
          </div>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <input
                type={showKey ? 'text' : 'password'}
                placeholder="sk-or-v1-..."
                className={`${inputCls} pr-9 font-mono text-xs`}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                title={showKey ? 'Hide key' : 'Show key'}
              >
                {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            <button
              type="button"
              onClick={handleSaveApiKey}
              className="px-3 py-1.5 rounded-lg border border-primary bg-primary/10 hover:bg-primary/20 text-primary font-bold text-[10px] uppercase tracking-wider shrink-0 transition-colors"
            >
              Save Key
            </button>
          </div>
        </div>

        {/* Backup Gemma API Key Configuration */}
        <div className="pt-2 border-t border-border/60 space-y-2">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-muted-foreground">
              <Key size={12} className="text-emerald-500" />
              Backup Gemma API Key (OpenRouter)
            </label>
            <span className="text-[9px] text-muted-foreground">Optional if using same OpenRouter key</span>
          </div>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <input
                type={showBackupKey ? 'text' : 'password'}
                placeholder="sk-or-v1-... (leave blank to reuse primary OpenRouter key)"
                className={`${inputCls} pr-9 font-mono text-xs`}
                value={backupApiKey}
                onChange={(e) => setBackupApiKey(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowBackupKey(!showBackupKey)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                title={showBackupKey ? 'Hide key' : 'Show key'}
              >
                {showBackupKey ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            <button
              type="button"
              onClick={handleSaveBackupKey}
              className="px-3 py-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-500 font-bold text-[10px] uppercase tracking-wider shrink-0 transition-colors"
            >
              Save Backup
            </button>
          </div>
          <p className="text-[10px] text-muted-foreground">
            Paste your Gemma OpenRouter key here (or set <code className="text-primary">OPENROUTER_GEMMA_API_KEY</code> in Supabase secrets).
          </p>
        </div>

        {/* Finish Visualizer (Image Generation) Model & Key */}
        <div className="pt-3 border-t border-border space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Sparkles size={13} className="text-primary" />
              <p className="text-[10px] font-bold uppercase tracking-widest text-primary">Finish Visualizer (Image Generation)</p>
            </div>
            <span className="text-[9px] text-muted-foreground font-mono">
              {VISUALIZER_MODELS.find((m) => m.id === visualizerModel)?.label ?? 'Seedream 5.0 Lite'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {VISUALIZER_MODELS.map((vm) => {
              const selected = vm.id === visualizerModel;
              return (
                <button
                  key={vm.id}
                  type="button"
                  onClick={() => handleVisualizerModelChange(vm.id)}
                  className={`text-left p-2.5 rounded-lg border transition-all space-y-1 ${
                    selected
                      ? 'border-primary bg-primary/10 shadow-sm'
                      : 'border-border bg-accent/40 hover:bg-accent'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-bold text-foreground leading-tight">{vm.label}</span>
                    {selected && <Check size={12} className="text-primary shrink-0" />}
                  </div>
                  <p className="text-[10px] text-muted-foreground leading-snug">{vm.blurb}</p>
                </button>
              );
            })}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-muted-foreground">
                <Key size={12} className="text-primary" />
                Finish Visualizer API Key (OpenRouter)
              </label>
              {savedVisualizerKey ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 text-[9px] font-mono font-semibold">
                  <Check size={10} /> Saved ({savedVisualizerKey.slice(0, 9)}…{savedVisualizerKey.slice(-4)})
                </span>
              ) : (
                <span className="text-[9px] text-muted-foreground">Optional if reusing primary sk-or- key</span>
              )}
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type={showVisualizerKey ? 'text' : 'password'}
                  placeholder="sk-or-v1-... (Seedream 5.0 Lite / Image Gen OpenRouter key)"
                  className={`${inputCls} pr-9 font-mono text-xs`}
                  value={visualizerKey}
                  onChange={(e) => setVisualizerKey(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowVisualizerKey(!showVisualizerKey)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  title={showVisualizerKey ? 'Hide key' : 'Show key'}
                >
                  {showVisualizerKey ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
              <button
                type="button"
                onClick={handleSaveVisualizerKey}
                className="px-3 py-1.5 rounded-lg border border-primary bg-primary/10 hover:bg-primary/20 text-primary font-bold text-[10px] uppercase tracking-wider shrink-0 transition-colors"
              >
                Save Visualizer Key
              </button>
            </div>
            <p className="text-[10px] text-muted-foreground">
              Dedicated OpenRouter key for <strong className="text-foreground">Seedream 5.0 Lite</strong> image editing. Leaves your DeepSeek &amp; Gemma chat/OCR keys untouched.
            </p>
          </div>
        </div>
      </section>

      <section className="bg-card border border-border rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-bold uppercase tracking-widest text-primary">Rates & Waste Factor</p>
          <span className="text-[9px] text-muted-foreground">Profit is in the labor rate</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {PCT_FIELDS.map(([k, label, help]) => (
            <div key={k} className="space-y-1">
              <label className={labelCls}>{label}</label>
              <input type="number" step="0.01" inputMode="decimal" className={inputCls} value={f[k] ?? ''} onChange={set(k)} />
              <p className="text-[10px] text-muted-foreground leading-tight">{help}</p>
            </div>
          ))}
        </div>
        <p className="text-[10px] text-muted-foreground pt-1 border-t border-border/50">
          * Materials pass through at cost with 12% standard waste factor. Prep tape, plastic, and sundries are itemized/included as materials at cost (no blanket percentage markup).
        </p>
      </section>

      <section className="bg-card border border-border rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-bold uppercase tracking-widest text-primary">Job Minimums & Fees</p>
          <span className="text-[9px] text-muted-foreground font-mono">Plaster $950 min | Paint $450–$600 min</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {MONEY_FIELDS.map(([k, label, help]) => (
            <div key={k} className="space-y-1">
              <label className={labelCls}>{label}</label>
              <input type="number" step="1" inputMode="decimal" className={inputCls} value={f[k] ?? ''} onChange={set(k)} />
              <p className="text-[10px] text-muted-foreground leading-tight">{help}</p>
            </div>
          ))}
        </div>
        <div className="p-2.5 rounded-lg bg-accent/40 border border-border text-[11px] text-muted-foreground space-y-1">
          <p className="font-semibold text-foreground">Standard Minimum Guidelines (2026–2027 Master):</p>
          <p>• <strong>Plaster &amp; Microcement Minimum</strong>: $950 + landed materials (1-day mobilization min; accounts for staging, coats &amp; cure cycles).</p>
          <p>• <strong>Specialty Painting Minimum</strong>: $450 (½ day) / $600 (full day) + landed materials.</p>
        </div>
      </section>

      <section className="bg-card border border-border rounded-xl p-4 space-y-2">
        <p className="text-[10px] font-bold uppercase tracking-widest text-primary">Terms & Conditions</p>
        <p className="text-[10px] text-muted-foreground">Separate sections with a blank line. Type <code className="text-primary">{'{deposit}'}</code> to insert the deposit percentage.</p>
        <textarea className={`${inputCls} h-72 resize-y leading-relaxed`} value={f.terms_text || ''} onChange={set('terms_text')} />
      </section>
    </form>
  );
};

export default Settings;
