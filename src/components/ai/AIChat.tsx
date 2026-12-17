import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Mic, Paperclip, Camera, Send, Square, X, Sparkles, Zap, History, Plus, FileText, UserSearch } from 'lucide-react';
import { toast } from 'sonner';
import { extractPdfText, renderPdfPagesToImages } from '@/lib/pdfExtract';
import { useAIAssistant } from '@/contexts/AIAssistantContext';
import { useAIChat } from '@/hooks/useAIChat';
import { useSpeechRecognition } from '@/hooks/useSpeechRecognition';
import { ChatMessage } from './ChatMessage';
import { ChatHistoryPanel } from './ChatHistoryPanel';
import { ModelPicker } from './ModelPicker';
import { EstimatePreview } from './EstimatePreview';
import { InvoicePreview } from './InvoicePreview';
import { parseEstimateFromText, type EstimateDoc } from '@/lib/estimateSchema';
import { parseInvoiceFromText, type InvoiceDoc } from '@/lib/invoiceSchema';
import { parseScopeFromText, type EstimateScope } from '@/lib/scopeSchema';
import { ScopePreview } from './ScopePreview';
import { LEAD_SCOUT_PLAYBOOKS } from '@/lib/leadScoutPrompts';
import type { ChatAttachment } from '@/contexts/AIAssistantContext';

const HANDS_FREE_KEY = 'of-ai-handsfree';

const fileToDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = reject;
    r.readAsDataURL(file);
  });

export const AIChat: React.FC = () => {
  const { messages, newConversation, activeConversationId } = useAIAssistant();
  const { send, cancel, isLoading } = useAIChat();
  const location = useLocation();
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [previewEstimate, setPreviewEstimate] = useState<EstimateDoc | null>(null);
  const [previewScope, setPreviewScope] = useState<EstimateScope | null>(null);
  const [previewInvoice, setPreviewInvoice] = useState<InvoiceDoc | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [handsFree, setHandsFree] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(HANDS_FREE_KEY) === '1';
  });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Refs so the speech callback always has fresh state without re-creating it
  const handsFreeRef = useRef(handsFree);
  handsFreeRef.current = handsFree;
  const inputRef = useRef(input);
  inputRef.current = input;
  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;
  const isLoadingRef = useRef(isLoading);
  isLoadingRef.current = isLoading;

  const handleSend = (overrideText?: string) => {
    if (isLoadingRef.current) return;
    const text = overrideText ?? input;
    const atts = attachmentsRef.current;
    if (!text.trim() && atts.length === 0) return;
    send({
      text,
      attachments: atts.length > 0 ? atts : undefined,
      currentPage: location.pathname,
    });
    setInput('');
    setAttachments([]);
  };

  const { supported: micSupported, listening, interim, start: startMic, stop: stopMic } =
    useSpeechRecognition((transcript) => {
      const merged = inputRef.current ? `${inputRef.current} ${transcript}` : transcript;
      if (handsFreeRef.current) {
        setInput('');
        handleSend(merged);
      } else {
        setInput(merged);
      }
    });

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  // Safe-fall handoff: pick up a prompt stashed by AIAssistant from ?aiPrompt=
  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = window.sessionStorage.getItem('of-safefall-handoff');
      if (raw) window.sessionStorage.removeItem('of-safefall-handoff');
    } catch {
      return;
    }
    if (!raw) return;

    try {
      const { prompt, autoRun } = JSON.parse(raw) as { prompt?: string; autoRun?: boolean };
      const text = (prompt ?? '').trim();
      if (!text) return;
      if (autoRun) {
        send({ text, currentPage: location.pathname });
      } else {
        setInput(text);
      }
    } catch {
      /* malformed handoff — ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleHandsFree = () => {
    const next = !handsFree;
    setHandsFree(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(HANDS_FREE_KEY, next ? '1' : '0');
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files) return;
    const next: ChatAttachment[] = [];
    for (const f of Array.from(files).slice(0, 4)) {
      if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
        try {
          const text = await extractPdfText(f);
          if (text.trim().length > 40) {
            next.push({ dataUrl: '', name: f.name, kind: 'pdf', text });
            toast.success(`${f.name} attached`);
          } else {
            // Visual / scanned PDF — send pages as images so the model can see it
            const images = await renderPdfPagesToImages(f, { maxPages: 6 });
            if (images.length === 0) {
              toast.error(`${f.name}: couldn't read this PDF`);
              continue;
            }
            images.forEach((dataUrl, idx) => {
              next.push({
                dataUrl,
                name: images.length > 1 ? `${f.name} (p${idx + 1})` : f.name,
                kind: 'image',
              });
            });
            toast.success(`${f.name} attached as ${images.length} image${images.length === 1 ? '' : 's'}`);
          }
        } catch (err) {
          console.error('PDF read failed', err);
          toast.error(`Failed to read ${f.name}`);
        }
      } else if (f.type.startsWith('image/')) {
        const dataUrl = await fileToDataUrl(f);
        next.push({ dataUrl, name: f.name, kind: 'image' });
      }
    }
    setAttachments((prev) => [...prev, ...next].slice(0, 4));
  };

  const openEstimate = (text: string) => {
    const sc = parseScopeFromText(text);
    if (sc) { setPreviewInvoice(null); setPreviewEstimate(null); setPreviewScope(sc); return; }
    const e = parseEstimateFromText(text);
    if (e) setPreviewEstimate(e);
  };

  const openInvoice = (text: string) => {
    const i = parseInvoiceFromText(text);
    if (i) setPreviewInvoice(i);
  };

  return (
    <div className="flex h-full">
      {/* Chat column */}
      <div className={`relative flex flex-col h-full ${(previewEstimate || previewInvoice || previewScope) ? 'hidden md:flex md:w-1/2 md:border-r md:border-border' : 'w-full'}`}>
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-border">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
            <Sparkles size={11} className="text-primary" /> Assistant
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setInput(LEAD_SCOUT_PLAYBOOKS[0].template);
                toast.info('Swap [CITY, STATE] and press Send to scout 5 verified leads.');
              }}
              title="Insert Lead Scout playbook prompt"
              className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-primary bg-primary/10 border border-primary/30 rounded-md hover:bg-primary/20 flex items-center gap-1 transition-colors"
            >
              <UserSearch size={12} />
              <span className="hidden sm:inline">Lead Scout</span>
            </button>
            <button
              onClick={() => setHistoryOpen(true)}
              title="Recent chats"
              className="p-1.5 text-muted-foreground hover:text-foreground rounded-md hover:bg-accent"
            >
              <History size={14} />
            </button>
            <button
              onClick={() => newConversation()}
              title="New chat"
              className="p-1.5 text-muted-foreground hover:text-primary rounded-md hover:bg-accent"
            >
              <Plus size={14} />
            </button>
            <ModelPicker />
          </div>
        </div>
        {historyOpen && <ChatHistoryPanel onClose={() => setHistoryOpen(false)} />}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-3 no-scrollbar">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground py-8">
              <div className="h-12 w-12 rounded-full bg-primary/15 text-primary flex items-center justify-center mb-3">
                <Sparkles size={20} />
              </div>
              <p className="text-[12px] font-bold text-foreground mb-1">OF Assistant</p>
              <p className="text-[11px] max-w-xs">Ask me to scout &amp; verify leads, write an estimate, log a receipt, or summarize a project. You can also attach photos or plan drawings.</p>
              <div className="mt-4 grid grid-cols-1 gap-1.5 text-[10px] w-full max-w-xs">
                {LEAD_SCOUT_PLAYBOOKS.map((pb) => (
                  <button
                    key={pb.id}
                    type="button"
                    onClick={() => {
                      setInput(pb.template);
                      toast.info('Playbook loaded — edit the bracketed line and tap Send.');
                    }}
                    className="bg-primary/10 border border-primary/30 rounded-lg px-3 py-1.5 text-left hover:bg-primary/20 transition-colors"
                  >
                    <div className="font-bold text-primary flex items-center gap-1.5">
                      <UserSearch size={11} /> {pb.label}
                    </div>
                    <div className="text-[9px] text-muted-foreground mt-0.5">{pb.shortDesc}</div>
                  </button>
                ))}
                <SuggestionChip text="Write an estimate for 2,900 SF Biolime exterior" onClick={setInput} />
                <SuggestionChip text="What projects are open right now?" onClick={setInput} />
                <SuggestionChip text="Add a $340 Sullivan Supply receipt for materials" onClick={setInput} />
              </div>
            </div>
          )}
          {messages.map((m) => <ChatMessage key={m.id} message={m} onOpenEstimate={openEstimate} onOpenInvoice={openInvoice} />)}
        </div>

        {/* Input */}
        <div className="border-t border-border p-2 space-y-2">
          {listening && interim && (
            <div className="text-[10px] italic text-primary px-2 truncate">{interim}…</div>
          )}
          {attachments.length > 0 && (
            <div className="flex gap-1.5 flex-wrap">
              {attachments.map((a, i) => (
                <div key={i} className="relative">
                  {a.kind === 'pdf' ? (
                    <div className="h-12 w-12 rounded-lg border border-border bg-card flex flex-col items-center justify-center px-1" title={a.name}>
                      <FileText size={16} className="text-primary" />
                      <span className="text-[8px] text-muted-foreground truncate w-full text-center">PDF</span>
                    </div>
                  ) : (
                    <img src={a.dataUrl} alt={a.name} className="h-12 w-12 object-cover rounded-lg border border-border" />
                  )}
                  <button onClick={() => setAttachments((p) => p.filter((_, j) => j !== i))}
                    className="absolute -top-1 -right-1 bg-destructive text-destructive-foreground rounded-full p-0.5">
                    <X size={10} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="bg-card border border-border rounded-2xl p-2.5 focus-within:ring-1 focus-within:ring-primary transition-shadow space-y-2">
            <textarea
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 240)}px`;
              }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
              placeholder={listening ? 'Listening…' : 'Ask anything… (Shift+Enter for new line)'}
              rows={3}
              className="w-full bg-transparent text-[13px] leading-relaxed text-foreground placeholder:text-muted-foreground outline-none resize-y min-h-[68px] max-h-60 px-1"
            />
            <input ref={fileInputRef} type="file" accept="image/*,application/pdf,.pdf" multiple className="hidden"
              onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }} />
            <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden"
              onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }} />
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/50">
              <div className="flex items-center gap-1">
                <button onClick={() => fileInputRef.current?.click()} title="Attach photos" className="p-2 text-muted-foreground hover:text-foreground rounded-lg hover:bg-accent">
                  <Paperclip size={16} />
                </button>
                <button onClick={() => cameraInputRef.current?.click()} title="Take a site photo" className="p-2 text-muted-foreground hover:text-primary rounded-lg hover:bg-accent">
                  <Camera size={16} />
                </button>
                {micSupported && (
                  <>
                    <button
                      onClick={toggleHandsFree}
                      title={handsFree ? 'Hands-free on (auto-send after silence)' : 'Hands-free off'}
                      className={`p-2 rounded-lg transition-colors ${handsFree ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:text-foreground hover:bg-accent'}`}
                    >
                      <Zap size={14} />
                    </button>
                    <button
                      onClick={() => (listening ? stopMic() : startMic())}
                      className={`p-2 rounded-lg transition-colors ${listening ? 'bg-destructive text-destructive-foreground animate-pulse' : 'text-muted-foreground hover:text-foreground hover:bg-accent'}`}
                    >
                      <Mic size={16} />
                    </button>
                  </>
                )}
              </div>
              {isLoading ? (
                <button onClick={cancel} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-destructive text-destructive-foreground rounded-lg text-[11px] font-bold uppercase tracking-wider">
                  <Square size={14} /> Stop
                </button>
              ) : (
                <button onClick={() => handleSend()} disabled={!input.trim() && attachments.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary text-primary-foreground rounded-lg shadow-glow disabled:opacity-40 text-[11px] font-bold uppercase tracking-wider">
                  <Send size={14} /> Send
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Preview pane (estimate or invoice) */}
      {previewScope && (
        <div className="flex-1 md:w-1/2">
          <ScopePreview key={JSON.stringify(previewScope).length} initial={previewScope} onClose={() => setPreviewScope(null)} />
        </div>
      )}
      {previewEstimate && !previewScope && (
        <div className="flex-1 md:w-1/2">
          <EstimatePreview initial={previewEstimate} onClose={() => setPreviewEstimate(null)} />
        </div>
      )}
      {previewInvoice && !previewEstimate && !previewScope && (
        <div className="flex-1 md:w-1/2">
          <InvoicePreview initial={previewInvoice} onClose={() => setPreviewInvoice(null)} />
        </div>
      )}
    </div>
  );
};

const SuggestionChip: React.FC<{ text: string; onClick: (s: string) => void }> = ({ text, onClick }) => (
  <button onClick={() => onClick(text)} className="bg-card border border-border rounded-lg px-3 py-1.5 text-left hover:border-primary/50 transition-colors text-foreground/80">
    {text}
  </button>
);
