import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Plus,
  Trash2,
  Undo2,
  Lock,
  Unlock,
  Ruler,
  AlertTriangle,
  ArrowRight,
  Save,
  Wand2,
  Package,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  buildEstimateHandoff,
  computeAreaTotals,
  computeTakeoffTotals,
  formatFeetInches,
  formatTakeoffForProjectNotes,
  loadProjectTakeoffDraft,
  newTakeoffId,
  parseImperialLengthFt,
  parseVoiceUtterance,
  rowSqFt,
  saveProjectTakeoffDraft,
  type PendingTakeoffHandoff,
  type TakeoffArea,
} from '@/lib/laserTakeoff';
import { useSystems } from '@/hooks/useSystems';
import { useSettings } from '@/hooks/useSettings';
import { materialUnits } from '@/lib/pricing';
import { toast } from 'sonner';

interface LaserTakeoffModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Optional project context (enables caching per project + Save to Project Notes) */
  projectId?: string;
  projectName?: string;
  savingToProject?: boolean;
  onSaveToProject?: (formattedNotesBlock: string, areas: TakeoffArea[]) => Promise<void>;
  /** Called when Shawn taps "Push to Estimate" — receives whole-number rounded Net SF areas */
  onPushToEstimate?: (handoff: PendingTakeoffHandoff) => void;
  /** Optional shortcut to Finish Visualizer */
  onOpenVisualizer?: () => void;
  pushButtonLabel?: string;
}

type SpeechRecognitionInstance = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as SpeechRecognitionCtor | null;
}

function speakBack(text: string, enabled: boolean) {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.05;
    utter.lang = 'en-US';
    window.speechSynthesis.speak(utter);
  } catch {
    // non-blocking
  }
}

const HEIGHT_PRESETS = [8, 9, 10, 12] as const;

const createInitialArea = (name?: string): TakeoffArea => ({
  id: newTakeoffId(),
  name: name?.trim() || 'Main Area',
  lockedHeightFt: null,
  rows: [],
});

export const LaserTakeoffModal: React.FC<LaserTakeoffModalProps> = ({
  open,
  onOpenChange,
  projectId,
  projectName,
  savingToProject = false,
  onSaveToProject,
  onPushToEstimate,
  onOpenVisualizer,
  pushButtonLabel = 'Push to Estimate',
}) => {
  const cacheKey = projectId || 'standalone_site_walk';
  const { data: systems = [] } = useSystems();
  const { settings } = useSettings();

  const [areas, setAreas] = useState<TakeoffArea[]>(() => {
    const cached = loadProjectTakeoffDraft(cacheKey);
    return cached ?? [createInitialArea(projectName || 'Main Area')];
  });
  const [activeAreaId, setActiveAreaId] = useState<string>(() => areas[0]?.id ?? '');
  const [listening, setListening] = useState(false);
  const [readBackOn, setReadBackOn] = useState(true);
  const [interimText, setInterimText] = useState('');
  const [lastFeedback, setLastFeedback] = useState<string>('');
  const [previewSystemId, setPreviewSystemId] = useState<string>('');

  // Quick manual entry state
  const [manualLabel, setManualLabel] = useState('');
  const [manualWidth, setManualWidth] = useState('');
  const [manualHeight, setManualHeight] = useState('');
  const [manualKind, setManualKind] = useState<'add' | 'deduct'>('add');

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const keepListeningRef = useRef(false);
  const activeAreaRef = useRef<TakeoffArea | null>(null);
  const readBackRef = useRef(readBackOn);
  readBackRef.current = readBackOn;

  // Hydrate cached takeoff when modal opens for a project
  useEffect(() => {
    if (!open) return;
    const cached = loadProjectTakeoffDraft(cacheKey);
    if (cached && cached.length > 0) {
      setAreas(cached);
      setActiveAreaId(cached[0].id);
    } else {
      const fresh = createInitialArea(projectName || 'Main Area');
      setAreas([fresh]);
      setActiveAreaId(fresh.id);
    }
    setInterimText('');
    setLastFeedback('');
  }, [open, cacheKey, projectName]);

  // Persist draft automatically so Shawn never loses measurements mid-walk
  useEffect(() => {
    if (!open) return;
    saveProjectTakeoffDraft(cacheKey, areas);
  }, [areas, cacheKey, open]);

  const activeArea = useMemo(
    () => areas.find((a) => a.id === activeAreaId) ?? areas[0],
    [areas, activeAreaId],
  );
  activeAreaRef.current = activeArea ?? null;

  const activeAreaTotals = useMemo(
    () => (activeArea ? computeAreaTotals(activeArea) : { grossSf: 0, deductSf: 0, netSf: 0, roundedNetSf: 0 }),
    [activeArea],
  );
  const grandTotals = useMemo(() => computeTakeoffTotals(areas), [areas]);

  const previewSystem = useMemo(
    () => systems.find((s) => s.id === previewSystemId) ?? null,
    [systems, previewSystemId],
  );
  const estimatedContainers = useMemo(() => {
    if (!previewSystem || grandTotals.roundedNetSf <= 0) return null;
    return materialUnits(previewSystem as any, grandTotals.roundedNetSf, settings.default_waste_factor);
  }, [previewSystem, grandTotals.roundedNetSf, settings.default_waste_factor]);

  const applyVoiceText = (utterance: string) => {
    const current = activeAreaRef.current;
    if (!current) return;
    const parsed = parseVoiceUtterance(utterance, current.lockedHeightFt);

    if (parsed.type === 'measurement') {
      const row = { ...parsed.row, id: newTakeoffId() };
      const sf = Math.round(rowSqFt(row));
      setAreas((prev) =>
        prev.map((a) => (a.id === current.id ? { ...a, rows: [...a.rows, row] } : a)),
      );
      const msg =
        row.kind === 'deduct'
          ? `Minus ${row.label}, ${sf} square feet`
          : `${row.label}, ${sf} square feet`;
      setLastFeedback(msg);
      speakBack(msg, readBackRef.current);
      return;
    }

    if (parsed.type === 'lock_height') {
      setAreas((prev) =>
        prev.map((a) => (a.id === current.id ? { ...a, lockedHeightFt: parsed.heightFt } : a)),
      );
      const msg = `Height locked at ${formatFeetInches(parsed.heightFt)}`;
      setLastFeedback(msg);
      speakBack(msg, readBackRef.current);
      return;
    }

    if (parsed.type === 'clear_height') {
      setAreas((prev) =>
        prev.map((a) => (a.id === current.id ? { ...a, lockedHeightFt: null } : a)),
      );
      const msg = 'Height lock cleared';
      setLastFeedback(msg);
      speakBack(msg, readBackRef.current);
      return;
    }

    if (parsed.type === 'new_area') {
      const created = createInitialArea(parsed.name);
      setAreas((prev) => [...prev, created]);
      setActiveAreaId(created.id);
      const msg = `New area: ${created.name}`;
      setLastFeedback(msg);
      speakBack(msg, readBackRef.current);
      return;
    }

    if (parsed.type === 'undo') {
      setAreas((prev) =>
        prev.map((a) => (a.id === current.id ? { ...a, rows: a.rows.slice(0, -1) } : a)),
      );
      const msg = 'Removed last measurement';
      setLastFeedback(msg);
      speakBack(msg, readBackRef.current);
      return;
    }

    setLastFeedback(`Heard "${parsed.raw}" — ${parsed.reason}`);
  };

  const stopListening = () => {
    keepListeningRef.current = false;
    setListening(false);
    setInterimText('');
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
  };

  const startListening = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      toast.error('Voice recognition is not supported in this browser — use Manual Entry below.');
      return;
    }
    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';
      rec.onresult = (ev) => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const res = ev.results[i];
          const text = res?.[0]?.transcript?.trim() ?? '';
          if (!text) continue;
          if (res.isFinal) {
            setInterimText('');
            applyVoiceText(text);
          } else {
            interim += `${text} `;
          }
        }
        if (interim.trim()) setInterimText(interim.trim());
      };
      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          stopListening();
          toast.error('Microphone permission denied. Allow mic access in browser settings.');
        } else if (ev.error && ev.error !== 'no-speech' && ev.error !== 'aborted') {
          setLastFeedback(`Mic notice: ${ev.error}`);
        }
      };
      rec.onend = () => {
        // Mobile Chrome stops continuous recognition after pauses; auto-restart while Shawn has mic armed
        if (keepListeningRef.current) {
          try {
            rec.start();
          } catch {
            stopListening();
          }
        } else {
          setListening(false);
        }
      };
      recognitionRef.current = rec;
      keepListeningRef.current = true;
      rec.start();
      setListening(true);
      setLastFeedback('Listening… read width & height from your AMES 60M laser');
    } catch {
      stopListening();
      toast.error('Could not start microphone');
    }
  };

  const toggleMic = () => {
    if (listening) stopListening();
    else startListening();
  };

  // Ensure mic stops cleanly on unmount / modal close
  useEffect(() => {
    if (!open) stopListening();
    return () => stopListening();
  }, [open]);

  const handleManualAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeArea) return;
    const w = parseImperialLengthFt(manualWidth);
    const h = manualHeight.trim()
      ? parseImperialLengthFt(manualHeight)
      : activeArea.lockedHeightFt;
    if (!w || w <= 0) {
      toast.error('Enter width (e.g. 14\' 6" or 14.5 or 24 in)');
      return;
    }
    if (!h || h <= 0) {
      toast.error('Enter height or lock a room ceiling height');
      return;
    }
    const row = {
      id: newTakeoffId(),
      label: manualLabel.trim() || (manualKind === 'deduct' ? 'Opening Deduction' : `Wall ${activeArea.rows.length + 1}`),
      widthFt: w,
      heightFt: h,
      kind: manualKind,
      source: 'manual' as const,
    };
    setAreas((prev) =>
      prev.map((a) => (a.id === activeArea.id ? { ...a, rows: [...a.rows, row] } : a)),
    );
    setManualLabel('');
    setManualWidth('');
    if (!activeArea.lockedHeightFt) setManualHeight('');
  };

  const addNewArea = () => {
    const nextNum = areas.length + 1;
    const created = createInitialArea(`Area ${nextNum}`);
    setAreas((prev) => [...prev, created]);
    setActiveAreaId(created.id);
  };

  const removeRow = (rowId: string) => {
    if (!activeArea) return;
    setAreas((prev) =>
      prev.map((a) => (a.id === activeArea.id ? { ...a, rows: a.rows.filter((r) => r.id !== rowId) } : a)),
    );
  };

  const toggleRowKind = (rowId: string) => {
    if (!activeArea) return;
    setAreas((prev) =>
      prev.map((a) =>
        a.id === activeArea.id
          ? { ...a, rows: a.rows.map((r) => (r.id === rowId ? { ...r, kind: r.kind === 'add' ? 'deduct' : 'add' } : r)) }
          : a,
      ),
    );
  };

  const undoLastRow = () => {
    if (!activeArea || activeArea.rows.length === 0) return;
    setAreas((prev) =>
      prev.map((a) => (a.id === activeArea.id ? { ...a, rows: a.rows.slice(0, -1) } : a)),
    );
    toast.message('Undid last measurement');
  };

  const setLockedHeight = (heightFt: number | null) => {
    if (!activeArea) return;
    setAreas((prev) =>
      prev.map((a) => (a.id === activeArea.id ? { ...a, lockedHeightFt: heightFt } : a)),
    );
  };

  const handleSaveToProject = async () => {
    if (!onSaveToProject) return;
    if (grandTotals.rowCount === 0) {
      toast.error('Add at least one measurement first');
      return;
    }
    const block = formatTakeoffForProjectNotes(areas);
    await onSaveToProject(block, areas);
    stopListening();
    onOpenChange(false);
  };

  const handlePushToEstimate = () => {
    if (!onPushToEstimate) return;
    const handoff = buildEstimateHandoff(areas, projectId);
    if (handoff.areas.length === 0) {
      toast.error('Add at least one positive net sq ft area first');
      return;
    }
    stopListening();
    onPushToEstimate(handoff);
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) stopListening();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between gap-2 font-serif pr-6">
            <span className="flex items-center gap-2">
              <Ruler size={17} className="text-primary" />
              Voice Laser Takeoff
            </span>
            <span className="text-[9px] font-mono uppercase tracking-widest px-2 py-0.5 rounded border border-border bg-accent text-muted-foreground">
              AMES 60M · BLE Ready
            </span>
          </DialogTitle>
          <DialogDescription>
            Shoot with your laser and read dimensions aloud (e.g. &ldquo;North wall 14 feet 6 inches by 9 feet&rdquo; or &ldquo;Minus window 4 by 5&rdquo;).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5">
          {/* Giant Jobsite Totals Banner */}
          <div className="bg-accent/70 border border-primary/30 rounded-2xl p-3.5 flex items-center justify-between gap-3 flex-wrap">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">
                Total Net Area (Whole SF for Estimate)
              </p>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="font-serif text-3xl text-primary tabular-nums font-bold">
                  {grandTotals.roundedNetSf.toLocaleString()}
                </span>
                <span className="text-xs font-bold uppercase tracking-widest text-foreground">sq ft</span>
                {grandTotals.netSf !== grandTotals.roundedNetSf && (
                  <span className="text-[11px] font-mono text-muted-foreground">
                    ({grandTotals.netSf} exact)
                  </span>
                )}
              </div>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                Gross {grandTotals.grossSf} · Deduct −{grandTotals.deductSf} · Est. {grandTotals.suggestedDuration}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReadBackOn((v) => !v)}
                className={`min-h-[44px] px-3 rounded-xl border text-[10px] font-bold uppercase tracking-widest inline-flex items-center gap-1.5 ${
                  readBackOn
                    ? 'border-primary/40 bg-primary/10 text-primary'
                    : 'border-border bg-card text-muted-foreground'
                }`}
                title="Toggle spoken read-back confirmation"
              >
                {readBackOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
                {readBackOn ? 'Read-Back On' : 'Muted'}
              </button>
              <button
                type="button"
                onClick={toggleMic}
                className={`min-h-[44px] px-4 rounded-xl font-bold text-[11px] uppercase tracking-widest inline-flex items-center gap-2 shadow-glow transition-all ${
                  listening
                    ? 'bg-destructive text-destructive-foreground animate-pulse'
                    : 'bg-primary text-primary-foreground'
                }`}
              >
                {listening ? <MicOff size={15} /> : <Mic size={15} />}
                {listening ? 'Stop Mic' : 'Tap to Speak'}
              </button>
            </div>
          </div>

          {/* Live Speech Feedback Strip */}
          {(interimText || lastFeedback) && (
            <div className="px-3 py-2 rounded-xl bg-card border border-border text-xs flex items-center justify-between gap-2">
              <span className="text-foreground truncate">
                {interimText ? (
                  <span className="text-primary italic">&ldquo;{interimText}&rdquo;</span>
                ) : (
                  lastFeedback
                )}
              </span>
              {activeArea && activeArea.rows.length > 0 && (
                <button
                  type="button"
                  onClick={undoLastRow}
                  className="shrink-0 text-[10px] font-bold uppercase tracking-widest text-muted-foreground hover:text-primary inline-flex items-center gap-1"
                >
                  <Undo2 size={11} /> Undo
                </button>
              )}
            </div>
          )}

          {/* >1,200 SF Solo Capacity Guardrail */}
          {grandTotals.exceedsSoloCapacity && (
            <div className="p-2.5 rounded-xl bg-warning/10 border border-warning/30 text-[11px] text-warning flex items-start gap-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <span>
                <strong>Solo Capacity Guardrail (&gt;1,200 sq ft):</strong> Total net area is{' '}
                {grandTotals.roundedNetSf.toLocaleString()} sq ft — plan additional crew before scheduling.
              </span>
            </div>
          )}

          {/* Area / Room Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {areas.map((a) => {
              const t = computeAreaTotals(a);
              const isSelected = a.id === activeArea?.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setActiveAreaId(a.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-[10px] font-bold uppercase tracking-wider whitespace-nowrap inline-flex items-center gap-1.5 transition-all ${
                    isSelected
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-accent/50 text-muted-foreground border-border hover:text-foreground'
                  }`}
                >
                  <span>{a.name}</span>
                  <span className="font-mono opacity-80">({t.roundedNetSf} SF)</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={addNewArea}
              className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-dashed border-border text-muted-foreground hover:text-primary text-[10px] font-bold uppercase tracking-wider whitespace-nowrap inline-flex items-center gap-1"
            >
              <Plus size={12} /> Room / Area
            </button>
          </div>

          {/* Active Area Name + Ceiling Height Lock */}
          {activeArea && (
            <div className="bg-card border border-border rounded-xl p-3 space-y-2.5">
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  type="text"
                  aria-label="Room or area name"
                  value={activeArea.name}
                  onChange={(e) =>
                    setAreas((prev) =>
                      prev.map((a) => (a.id === activeArea.id ? { ...a, name: e.target.value } : a)),
                    )
                  }
                  className="flex-1 min-w-[140px] bg-accent border border-border rounded-lg px-2.5 py-1.5 text-base sm:text-xs font-semibold text-foreground outline-none focus:ring-1 focus:ring-primary"
                />
                <span className="text-[11px] font-mono font-bold text-primary tabular-nums">
                  Area Net: {activeAreaTotals.roundedNetSf} sq ft
                </span>
              </div>

              {/* Ceiling Height Lock Bar */}
              <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-border/60">
                <span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground inline-flex items-center gap-1 mr-1">
                  {activeArea.lockedHeightFt ? <Lock size={10} className="text-primary" /> : <Unlock size={10} />}
                  Height Lock:
                </span>
                {HEIGHT_PRESETS.map((ft) => (
                  <button
                    key={ft}
                    type="button"
                    onClick={() => setLockedHeight(activeArea.lockedHeightFt === ft ? null : ft)}
                    className={`px-2 py-1 rounded-lg border text-[10px] font-mono font-bold transition-colors ${
                      activeArea.lockedHeightFt === ft
                        ? 'border-primary bg-primary/15 text-primary'
                        : 'border-border bg-accent/50 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {ft}&apos;
                  </button>
                ))}
                {activeArea.lockedHeightFt && (
                  <button
                    type="button"
                    onClick={() => setLockedHeight(null)}
                    className="px-2 py-1 rounded-lg text-[10px] font-bold text-muted-foreground hover:text-destructive"
                  >
                    Clear ({formatFeetInches(activeArea.lockedHeightFt)})
                  </button>
                )}
              </div>

              {/* Measurements List */}
              {activeArea.rows.length === 0 ? (
                <div className="text-center py-4 text-[11px] text-muted-foreground border border-dashed border-border rounded-lg">
                  No walls measured in <strong>{activeArea.name}</strong> yet. Tap <strong>Tap to Speak</strong> or enter manually below.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                  {activeArea.rows.map((r) => {
                    const sf = rowSqFt(r);
                    return (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-2 bg-accent/50 border border-border rounded-lg px-2.5 py-2 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => toggleRowKind(r.id)}
                          className={`shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider border ${
                            r.kind === 'deduct'
                              ? 'bg-destructive/15 text-destructive border-destructive/30'
                              : 'bg-primary/15 text-primary border-primary/30'
                          }`}
                          title="Tap to toggle Add / Deduct"
                        >
                          {r.kind === 'deduct' ? '− Deduct' : '+ Add'}
                        </button>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-foreground truncate">{r.label}</p>
                          <p className="text-[10px] font-mono text-muted-foreground">
                            {formatFeetInches(r.widthFt)} × {formatFeetInches(r.heightFt)}
                          </p>
                        </div>
                        <span
                          className={`font-mono font-bold tabular-nums shrink-0 ${
                            r.kind === 'deduct' ? 'text-destructive' : 'text-foreground'
                          }`}
                        >
                          {r.kind === 'deduct' ? '−' : '+'}
                          {sf} SF
                        </span>
                        <button
                          type="button"
                          onClick={() => removeRow(r.id)}
                          aria-label={`Remove ${r.label}`}
                          className="p-1 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Quick Manual Fallback Row */}
              <form onSubmit={handleManualAdd} className="grid grid-cols-12 gap-1.5 pt-2 border-t border-border/60">
                <select
                  aria-label="Add or Deduct"
                  value={manualKind}
                  onChange={(e) => setManualKind(e.target.value as 'add' | 'deduct')}
                  className="col-span-3 sm:col-span-2 bg-accent border border-border rounded-lg px-2 py-2 text-base sm:text-xs text-foreground outline-none"
                >
                  <option value="add">+ Add</option>
                  <option value="deduct">− Ded</option>
                </select>
                <input
                  type="text"
                  placeholder="Label (Wall / Window)"
                  aria-label="Surface label"
                  value={manualLabel}
                  onChange={(e) => setManualLabel(e.target.value)}
                  className="col-span-9 sm:col-span-4 bg-accent border border-border rounded-lg px-2.5 py-2 text-base sm:text-xs text-foreground outline-none focus:ring-1 focus:ring-primary"
                />
                <input
                  type="text"
                  placeholder="Width (14'6&quot;)"
                  aria-label="Width"
                  value={manualWidth}
                  onChange={(e) => setManualWidth(e.target.value)}
                  className="col-span-5 sm:col-span-2 bg-accent border border-border rounded-lg px-2.5 py-2 text-base sm:text-xs text-foreground outline-none focus:ring-1 focus:ring-primary"
                />
                <input
                  type="text"
                  placeholder={activeArea.lockedHeightFt ? `${formatFeetInches(activeArea.lockedHeightFt)} lock` : 'Height (9\')'}
                  aria-label="Height"
                  value={manualHeight}
                  onChange={(e) => setManualHeight(e.target.value)}
                  className="col-span-5 sm:col-span-2 bg-accent border border-border rounded-lg px-2.5 py-2 text-base sm:text-xs text-foreground outline-none focus:ring-1 focus:ring-primary"
                />
                <button
                  type="submit"
                  className="col-span-2 bg-primary/15 border border-primary/40 hover:bg-primary/25 text-primary rounded-lg font-bold text-[10px] uppercase tracking-wider flex items-center justify-center"
                >
                  <Plus size={14} />
                </button>
              </form>
            </div>
          )}

          {/* Optional On-Site Material Units Preview */}
          {systems.length > 0 && grandTotals.roundedNetSf > 0 && (
            <div className="bg-accent/40 border border-border rounded-xl p-3 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                <Package size={14} className="text-primary shrink-0" />
                <select
                  aria-label="Preview material containers for system"
                  value={previewSystemId}
                  onChange={(e) => setPreviewSystemId(e.target.value)}
                  className="flex-1 bg-card border border-border rounded-lg px-2.5 py-1.5 text-base sm:text-xs text-foreground outline-none"
                >
                  <option value="">Quick Material Preview (optional)…</option>
                  {systems.map((sys) => (
                    <option key={sys.id} value={sys.id}>
                      {sys.name}
                    </option>
                  ))}
                </select>
              </div>
              {previewSystem && estimatedContainers !== null && (
                <span className="text-xs font-mono font-bold text-primary">
                  ~{estimatedContainers} {previewSystem.unit_label || 'units'} (incl.{' '}
                  {Math.round((settings.default_waste_factor ?? 0.12) * 100)}% waste)
                </span>
              )}
            </div>
          )}

          {/* Voice Cheat Sheet */}
          <p className="text-[10px] text-muted-foreground leading-relaxed">
            <strong>Voice tips:</strong> Say &ldquo;<em>Lock height 9 feet</em>&rdquo; to shoot widths only, &ldquo;<em>Minus door 3 by 7</em>&rdquo; to deduct openings, &ldquo;<em>New area Master Shower</em>&rdquo; to split rooms, or &ldquo;<em>Undo</em>&rdquo; to drop the last line.
          </p>

          {/* Action Footer */}
          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            {onOpenVisualizer && (
              <button
                type="button"
                onClick={() => {
                  stopListening();
                  onOpenChange(false);
                  onOpenVisualizer();
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-border bg-accent hover:border-primary/40 text-foreground text-[10px] font-bold uppercase tracking-widest inline-flex items-center justify-center gap-1.5"
              >
                <Wand2 size={13} className="text-primary" /> Visualize
              </button>
            )}
            {onSaveToProject && (
              <button
                type="button"
                onClick={handleSaveToProject}
                disabled={savingToProject || grandTotals.rowCount === 0}
                className="min-h-[44px] flex-1 px-4 py-2 rounded-xl border border-primary/40 bg-primary/10 hover:bg-primary/20 text-primary text-[10px] font-bold uppercase tracking-widest inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Save size={13} /> {savingToProject ? 'Saving…' : 'Save to Project Notes'}
              </button>
            )}
            {onPushToEstimate && (
              <button
                type="button"
                onClick={handlePushToEstimate}
                disabled={grandTotals.roundedNetSf <= 0}
                className="min-h-[44px] flex-1 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-widest inline-flex items-center justify-center gap-1.5 shadow-glow disabled:opacity-50"
              >
                {pushButtonLabel} ({grandTotals.roundedNetSf} SF) <ArrowRight size={13} />
              </button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
