import React, { useMemo, useRef, useState } from 'react';
import { Mic, MicOff, Upload, FileText, AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import {
  appendTranscriptNotesToProject,
  buildEstimatePromptFromNotes,
  structureSiteWalkTranscript,
} from '@/lib/scriptivox';
import { toast } from 'sonner';

interface VoiceMemoTranscriptModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectName: string;
  existingNotes?: string | null;
  saving?: boolean;
  onSaveNotes: (combinedNotes: string) => Promise<void>;
  onDraftEstimate?: (aiPrompt: string) => void;
}

type SpeechRecognitionCtor = new () => {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as SpeechRecognitionCtor | null;
}

export const VoiceMemoTranscriptModal: React.FC<VoiceMemoTranscriptModalProps> = ({
  open,
  onOpenChange,
  projectName,
  existingNotes,
  saving = false,
  onSaveNotes,
  onDraftEstimate,
}) => {
  const [rawText, setRawText] = useState('');
  const [sourceLabel, setSourceLabel] = useState('Scriptivox Site-Walk Notes');
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const structured = useMemo(() => {
    if (!rawText.trim()) return null;
    return structureSiteWalkTranscript(rawText, { sourceLabel });
  }, [rawText, sourceLabel]);

  const toggleDictation = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      toast.error('Live dictation is not supported in this browser — paste or upload your Scriptivox transcript instead.');
      return;
    }
    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = false;
      rec.lang = 'en-US';
      rec.onresult = (ev) => {
        const chunks: string[] = [];
        for (let i = 0; i < ev.results.length; i++) {
          const t = ev.results[i]?.[0]?.transcript;
          if (t) chunks.push(t.trim());
        }
        if (chunks.length) {
          setRawText((prev) => (prev ? `${prev}\n${chunks[chunks.length - 1]}` : chunks.join(' ')));
        }
      };
      rec.onerror = (ev) => {
        setListening(false);
        if (ev.error && ev.error !== 'no-speech') {
          toast.error(`Microphone error: ${ev.error}`);
        }
      };
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setSourceLabel('Site-Walk Voice Memo');
      rec.start();
      setListening(true);
      toast.message('Listening… speak your site-walk measurements & finish notes');
    } catch {
      setListening(false);
      toast.error('Could not start microphone dictation');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      setRawText(text);
      setSourceLabel(`Scriptivox Transcript (${file.name})`);
      toast.success(`Loaded ${file.name}`);
    } catch {
      toast.error('Could not read transcript file');
    }
  };

  const handleSave = async () => {
    if (!structured) {
      toast.error('Record or paste a transcript first');
      return;
    }
    const combined = appendTranscriptNotesToProject(existingNotes, structured.formattedBlock);
    await onSaveNotes(combined);
    setRawText('');
    onOpenChange(false);
  };

  const handleDraftEstimate = () => {
    if (!structured || !onDraftEstimate) return;
    onDraftEstimate(buildEstimatePromptFromNotes(projectName, structured));
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && listening) {
          recognitionRef.current?.stop();
          setListening(false);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-serif">
            <Mic size={16} className="text-primary" />
            Scriptivox Voice Memo &amp; Transcript Notes
          </DialogTitle>
          <DialogDescription>
            Dictate site-walk notes or paste/upload a Scriptivox call transcript (.txt, .srt, .vtt) to extract finishes, sq ft, and studio guardrails into this project.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={toggleDictation}
              className={`px-3 py-2 rounded-xl border text-[10px] font-bold uppercase tracking-widest inline-flex items-center gap-1.5 transition-colors ${
                listening
                  ? 'border-destructive bg-destructive/15 text-destructive'
                  : 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/20'
              }`}
            >
              {listening ? <MicOff size={13} /> : <Mic size={13} />}
              {listening ? 'Stop Dictation' : 'Record Voice Memo'}
            </button>

            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="px-3 py-2 rounded-xl border border-border bg-accent hover:border-primary/40 text-foreground text-[10px] font-bold uppercase tracking-widest inline-flex items-center gap-1.5"
            >
              <Upload size={13} /> Import Scriptivox (.txt / .srt / .vtt)
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".txt,.srt,.vtt,.md,text/plain"
              className="hidden"
              onChange={handleFileUpload}
            />
          </div>

          <div>
            <label className="block text-[9px] font-bold uppercase tracking-widest text-muted-foreground mb-1">
              Transcript / Site-Walk Memo
            </label>
            <textarea
              placeholder="Paste a Scriptivox call transcript or dictate site-walk notes (e.g. 'Fireplace surround 12 ft by 10 ft, Level 4 drywall, Venetian Marmorino in Romabio Bianco, need to send estimate and sample board after 50% deposit')..."
              className="w-full h-36 bg-accent border border-border rounded-xl p-3 text-base sm:text-xs text-foreground outline-none focus:ring-1 focus:ring-primary resize-y leading-relaxed"
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
            />
          </div>

          {structured && (
            <div className="bg-accent/50 border border-border rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-primary">
                  <FileText size={12} /> Extracted Studio Summary
                </span>
                {structured.estimatedTotalSf !== null && (
                  <span className="text-[10px] font-mono font-bold text-foreground">
                    ~{structured.estimatedTotalSf.toLocaleString()} sq ft
                  </span>
                )}
              </div>

              {(structured.systemsMentioned.length > 0 || structured.substratesMentioned.length > 0) && (
                <div className="flex flex-wrap gap-1.5">
                  {structured.systemsMentioned.map((s) => (
                    <span
                      key={s}
                      className="px-2 py-0.5 rounded bg-primary/15 border border-primary/30 text-primary text-[10px] font-semibold"
                    >
                      {s}
                    </span>
                  ))}
                  {structured.substratesMentioned.map((sub) => (
                    <span
                      key={sub}
                      className="px-2 py-0.5 rounded bg-card border border-border text-foreground text-[10px]"
                    >
                      {sub}
                    </span>
                  ))}
                </div>
              )}

              {structured.warnings.length > 0 && (
                <div className="p-2.5 rounded-lg bg-warning/10 border border-warning/30 space-y-1">
                  {structured.warnings.map((w) => (
                    <p key={w} className="text-[11px] text-warning flex items-start gap-1.5 leading-snug">
                      <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </p>
                  ))}
                </div>
              )}

              {structured.actionItems.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">Action Items</p>
                  <ul className="space-y-0.5 text-[11px] text-foreground">
                    {structured.actionItems.map((a) => (
                      <li key={a} className="flex items-start gap-1.5">
                        <CheckCircle2 size={11} className="text-primary shrink-0 mt-0.5" />
                        <span>{a}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-2 flex-col sm:flex-row">
          {onDraftEstimate && structured && (
            <button
              type="button"
              onClick={handleDraftEstimate}
              className="px-3.5 py-2 rounded-xl border border-primary/40 bg-primary/10 hover:bg-primary/20 text-primary text-[10px] font-bold uppercase tracking-widest inline-flex items-center justify-center gap-1.5"
            >
              <Sparkles size={12} /> Draft Estimate from Scope
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={!structured || saving}
            className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-widest inline-flex items-center justify-center gap-1.5 shadow-glow disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Append to Project Notes'}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
