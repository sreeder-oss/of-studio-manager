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
  Camera,
  Upload,
  Download,
  Sparkles,
  Loader2,
  LayoutGrid,
  X,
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
  inferSurfaceType,
  loadProjectTakeoffDraft,
  newTakeoffId,
  parseImperialLengthFt,
  parseVoiceUtterance,
  rowSqFt,
  saveProjectTakeoffDraft,
  type MeasurementSurface,
  type PendingTakeoffHandoff,
  type TakeoffArea,
} from '@/lib/laserTakeoff';
import {
  buildRoomSketchSvg,
  renderSketchCardPng,
  suggestCeilingDimensions,
} from '@/lib/roomSketch';
import {
  fileToCompactDataUrl,
  scanCornerPhotosForFeatures,
  type RoomPhotoScanResult,
} from '@/lib/roomPhotoScan';
import { useSystems } from '@/hooks/useSystems';
import { useSettings } from '@/hooks/useSettings';
import { materialUnits } from '@/lib/pricing';
import { toast } from 'sonner';

interface LaserTakeoffModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Optional project context (enables caching per project + Save to Project Notes & Photos) */
  projectId?: string;
  projectName?: string;
  savingToProject?: boolean;
  onSaveToProject?: (formattedNotesBlock: string, areas: TakeoffArea[]) => Promise<void>;
  /** Optional: upload rendered 2D Sketch Card PNG directly to Project Photos */
  onSaveSketchToProject?: (pngFile: File, caption: string) => Promise<void>;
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
  onSaveSketchToProject,
  onPushToEstimate,
  onOpenVisualizer,
  pushButtonLabel = 'Push to Estimate',
}) => {
  const cacheKey = projectId || 'standalone_site_walk';
  const { data: systems = [] } = useSystems();
  const { settings } = useSettings();

  const [activeTab, setActiveTab] = useState<'measure' | 'sketch'>('measure');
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
  const [manualSurface, setManualSurface] = useState<MeasurementSurface>('wall');

  // Corner photos & AI scan state
  const [cornerPhotos, setCornerPhotos] = useState<string[]>([]);
  const [scanningPhotos, setScanningPhotos] = useState(false);
  const [photoScan, setPhotoScan] = useState<RoomPhotoScanResult | null>(null);
  const [exportingSketch, setExportingSketch] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const keepListeningRef = useRef(false);
  const activeAreaRef = useRef<TakeoffArea | null>(null);
  const readBackRef = useRef(readBackOn);
  readBackRef.current = readBackOn;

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
  const suggestedCeiling = useMemo(
    () => (activeArea ? suggestCeilingDimensions(activeArea) : null),
    [activeArea],
  );

  const liveSketchSvg = useMemo(() => {
    if (!activeArea) return '';
    return buildRoomSketchSvg(activeArea, { projectName });
  }, [activeArea, projectName]);

  const previewSystem = useMemo(
    () => systems.find((s) => s.id === previewSystemId) ?? null,
    [systems, previewSystemId],
  );
  const estimatedContainers = useMemo(() => {
    if (!previewSystem || grandTotals.roundedNetSf <= 0) return null;
    return materialUnits(previewSystem as any, grandTotals.roundedNetSf, settings.default_waste_factor);
  }, [previewSystem, grandTotals.roundedNetSf, settings.default_waste_factor]);

  const appendRowToActiveArea = (row: {
    label: string;
    widthFt: number;
    heightFt: number;
    kind: 'add' | 'deduct';
    surface: MeasurementSurface;
    source: 'voice' | 'manual' | 'bosch_ble';
    rawText?: string;
  }) => {
    const current = activeAreaRef.current;
    if (!current) return;
    const withId = { ...row, id: newTakeoffId() };
    setAreas((prev) =>
      prev.map((a) => (a.id === current.id ? { ...a, rows: [...a.rows, withId] } : a)),
    );
    const sf = Math.round(rowSqFt(withId));
    const msg =
      withId.kind === 'deduct'
        ? `Minus ${withId.label}, ${sf} square feet`
        : `${withId.label}, ${sf} square feet`;
    setLastFeedback(msg);
    if (row.source === 'voice') {
      speakBack(msg, readBackRef.current);
    }
  };

  const applyVoiceText = (utterance: string) => {
    const current = activeAreaRef.current;
    if (!current) return;
    const parsed = parseVoiceUtterance(utterance, current.lockedHeightFt);

    if (parsed.type === 'measurement') {
      appendRowToActiveArea({
        ...parsed.row,
        surface: parsed.row.surface ?? inferSurfaceType(parsed.row.label, parsed.row.kind),
      });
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
      : manualSurface === 'wall'
        ? activeArea.lockedHeightFt
        : null;
    if (!w || w <= 0) {
      toast.error('Enter width (e.g. 14\' 6" or 14.5 or 24 in)');
      return;
    }
    if (!h || h <= 0) {
      toast.error(manualSurface === 'ceiling' ? 'Enter ceiling length' : 'Enter height or lock a ceiling height');
      return;
    }
    const defaultLabel =
      manualSurface === 'ceiling'
        ? 'Ceiling'
        : manualSurface === 'door'
          ? 'Door'
          : manualSurface === 'window'
            ? 'Window'
            : manualKind === 'deduct'
              ? 'Opening Deduction'
              : `Wall ${activeArea.rows.length + 1}`;

    appendRowToActiveArea({
      label: manualLabel.trim() || defaultLabel,
      widthFt: w,
      heightFt: h,
      kind: manualKind,
      surface: manualSurface,
      source: 'manual',
    });
    setManualLabel('');
    setManualWidth('');
    if (!activeArea.lockedHeightFt || manualSurface !== 'wall') setManualHeight('');
  };

  // 1-Tap Ceiling, Door, and Window quick helpers
  const handleQuickAddCeiling = () => {
    if (suggestedCeiling) {
      appendRowToActiveArea({
        label: 'Ceiling',
        widthFt: suggestedCeiling.widthFt,
        heightFt: suggestedCeiling.lengthFt,
        kind: 'add',
        surface: 'ceiling',
        source: 'manual',
      });
      toast.success(
        `Added Ceiling (${formatFeetInches(suggestedCeiling.widthFt)} × ${formatFeetInches(suggestedCeiling.lengthFt)})`,
      );
    } else {
      setManualSurface('ceiling');
      setManualKind('add');
      setManualLabel('Ceiling');
      toast.message('Enter Ceiling Width × Length below, or say "Ceiling 10 by 8"');
    }
  };

  const handleQuickPresetOpening = (
    label: string,
    widthFt: number,
    heightFt: number,
    surface: 'door' | 'window',
    kind: 'add' | 'deduct',
  ) => {
    appendRowToActiveArea({
      label,
      widthFt,
      heightFt,
      kind,
      surface,
      source: 'manual',
    });
  };

  const handleCornerPhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    const remaining = Math.max(0, 4 - cornerPhotos.length);
    if (remaining === 0) {
      toast.message('Up to 4 corner photos supported — remove one to add another.');
      return;
    }
    try {
      const urls = await Promise.all(files.slice(0, remaining).map((f) => fileToCompactDataUrl(f)));
      setCornerPhotos((prev) => [...prev, ...urls].slice(0, 4));
      toast.success(`Added ${urls.length} corner photo${urls.length === 1 ? '' : 's'}`);
    } catch {
      toast.error('Could not load selected photo');
    }
  };

  const handleScanCornerPhotos = async () => {
    if (cornerPhotos.length === 0) {
      toast.error('Snap or upload at least 1 corner photo first');
      return;
    }
    setScanningPhotos(true);
    try {
      const result = await scanCornerPhotosForFeatures(cornerPhotos);
      setPhotoScan(result);
      if (activeArea && activeArea.name === 'Main Area' && result.roomType) {
        setAreas((prev) =>
          prev.map((a) => (a.id === activeArea.id ? { ...a, name: result.roomType } : a)),
        );
      }
      toast.success(`Detected ${result.roomType}: ${result.detectedOpenings.length} features spotted`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Photo feature scan failed');
    } finally {
      setScanningPhotos(false);
    }
  };

  const handleDownloadSketchPng = async () => {
    if (!activeArea) return;
    setExportingSketch(true);
    try {
      const blob = await renderSketchCardPng({
        area: activeArea,
        projectName,
        cornerPhotoUrls: cornerPhotos,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `organic-finishes-sketch-${(activeArea.name || 'room').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('Downloaded 2D Architectural Sketch PNG');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not export sketch PNG');
    } finally {
      setExportingSketch(false);
    }
  };

  const handleSaveSketchToProject = async () => {
    if (!activeArea || !onSaveSketchToProject) return;
    setExportingSketch(true);
    try {
      const blob = await renderSketchCardPng({
        area: activeArea,
        projectName,
        cornerPhotoUrls: cornerPhotos,
      });
      const file = new File(
        [blob],
        `site-walk-sketch-${Date.now()}.png`,
        { type: 'image/png' },
      );
      const caption = `2D Site-Walk Sketch — ${activeArea.name} (${activeAreaTotals.roundedNetSf} SF Net)`;
      await onSaveSketchToProject(file, caption);
      toast.success('2D Sketch Card saved to Project Photos!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save sketch to project');
    } finally {
      setExportingSketch(false);
    }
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
              Voice Laser Takeoff &amp; 2D Sketch
            </span>
            <span className="text-[9px] font-mono uppercase tracking-widest px-2 py-0.5 rounded border border-border bg-accent text-muted-foreground">
              AMES 60M · BLE Ready
            </span>
          </DialogTitle>
          <DialogDescription>
            Snap corner photos, lock ceiling height, and walk the room reading laser dimensions aloud.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5">
          {/* 2-Tab Switcher: Measure vs 2D Sketch & Photos */}
          <div className="grid grid-cols-2 gap-1.5 bg-accent/60 p-1 rounded-xl border border-border">
            <button
              type="button"
              onClick={() => setActiveTab('measure')}
              className={`min-h-[38px] py-1.5 px-3 rounded-lg text-[10px] font-bold uppercase tracking-widest inline-flex items-center justify-center gap-1.5 transition-all ${
                activeTab === 'measure'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Mic size={12} /> 1. Voice Measure ({grandTotals.roundedNetSf} SF)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sketch')}
              className={`min-h-[38px] py-1.5 px-3 rounded-lg text-[10px] font-bold uppercase tracking-widest inline-flex items-center justify-center gap-1.5 transition-all ${
                activeTab === 'sketch'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <LayoutGrid size={12} /> 2. 2D Sketch &amp; Photos
              {cornerPhotos.length > 0 && (
                <span className="font-mono text-[9px] opacity-85">({cornerPhotos.length})</span>
              )}
            </button>
          </div>

          {/* Giant Jobsite Totals Banner + Voice Mic */}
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
                {readBackOn ? 'Read-Back' : 'Muted'}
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

          {activeTab === 'measure' && activeArea && (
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

              {/* 1-Tap Ceiling, Window & Door Quick Chips */}
              <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-border/60">
                <span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground mr-0.5">
                  Quick Add/Sub:
                </span>
                <button
                  type="button"
                  onClick={handleQuickAddCeiling}
                  className="px-2.5 py-1 rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary/20 text-primary text-[10px] font-bold transition-colors"
                >
                  + Ceiling{suggestedCeiling ? ` (${formatFeetInches(suggestedCeiling.widthFt)}×${formatFeetInches(suggestedCeiling.lengthFt)})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickPresetOpening('Bath Door', 2.5, 6.667, 'door', 'deduct')}
                  className="px-2.5 py-1 rounded-lg border border-destructive/35 bg-destructive/10 hover:bg-destructive/20 text-destructive text-[10px] font-bold transition-colors"
                >
                  − Door 2&apos;6&quot;×6&apos;8&quot;
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickPresetOpening('Std Door', 3, 6.667, 'door', 'deduct')}
                  className="px-2.5 py-1 rounded-lg border border-destructive/35 bg-destructive/10 hover:bg-destructive/20 text-destructive text-[10px] font-bold transition-colors"
                >
                  − Door 3&apos;×6&apos;8&quot;
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickPresetOpening('Window', 3, 4, 'window', 'deduct')}
                  className="px-2.5 py-1 rounded-lg border border-destructive/35 bg-destructive/10 hover:bg-destructive/20 text-destructive text-[10px] font-bold transition-colors"
                >
                  − Window 3&apos;×4&apos;
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickPresetOpening('Window Reveal', 3, 4, 'window', 'add')}
                  className="px-2.5 py-1 rounded-lg border border-border bg-accent hover:border-primary/40 text-foreground text-[10px] font-bold transition-colors"
                >
                  + Window
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickPresetOpening('Door', 3, 6.667, 'door', 'add')}
                  className="px-2.5 py-1 rounded-lg border border-border bg-accent hover:border-primary/40 text-foreground text-[10px] font-bold transition-colors"
                >
                  + Door
                </button>
              </div>

              {/* Measurements List */}
              {activeArea.rows.length === 0 ? (
                <div className="text-center py-4 text-[11px] text-muted-foreground border border-dashed border-border rounded-lg">
                  No surfaces measured in <strong>{activeArea.name}</strong> yet. Tap <strong>Tap to Speak</strong> or use the quick buttons above.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                  {activeArea.rows.map((r) => {
                    const sf = rowSqFt(r);
                    const surf = r.surface ?? inferSurfaceType(r.label, r.kind);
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
                          title="Tap to flip between Subtract (−) and Add (+)"
                        >
                          {r.kind === 'deduct' ? '− Sub' : '+ Add'}
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="font-semibold text-foreground truncate">{r.label}</p>
                            <span className="text-[8px] uppercase font-mono px-1.5 py-0.5 rounded bg-card border border-border text-muted-foreground">
                              {surf}
                            </span>
                          </div>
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
                  aria-label="Add or Subtract"
                  value={manualKind}
                  onChange={(e) => setManualKind(e.target.value as 'add' | 'deduct')}
                  className="col-span-4 sm:col-span-2 bg-accent border border-border rounded-lg px-2 py-2 text-base sm:text-xs text-foreground outline-none"
                >
                  <option value="add">+ Add</option>
                  <option value="deduct">− Sub</option>
                </select>
                <select
                  aria-label="Surface type"
                  value={manualSurface}
                  onChange={(e) => setManualSurface(e.target.value as MeasurementSurface)}
                  className="col-span-4 sm:col-span-2 bg-accent border border-border rounded-lg px-2 py-2 text-base sm:text-xs text-foreground outline-none"
                >
                  <option value="wall">Wall</option>
                  <option value="ceiling">Ceiling</option>
                  <option value="door">Door</option>
                  <option value="window">Window</option>
                  <option value="opening">Opening</option>
                </select>
                <input
                  type="text"
                  placeholder="Label"
                  aria-label="Surface label"
                  value={manualLabel}
                  onChange={(e) => setManualLabel(e.target.value)}
                  className="col-span-4 sm:col-span-3 bg-accent border border-border rounded-lg px-2 py-2 text-base sm:text-xs text-foreground outline-none focus:ring-1 focus:ring-primary"
                />
                <input
                  type="text"
                  placeholder="Width (9'4&quot;)"
                  aria-label="Width"
                  value={manualWidth}
                  onChange={(e) => setManualWidth(e.target.value)}
                  className="col-span-5 sm:col-span-2 bg-accent border border-border rounded-lg px-2 py-2 text-base sm:text-xs text-foreground outline-none focus:ring-1 focus:ring-primary"
                />
                <input
                  type="text"
                  placeholder={
                    manualSurface === 'ceiling'
                      ? 'Length'
                      : activeArea.lockedHeightFt && manualSurface === 'wall'
                        ? `${formatFeetInches(activeArea.lockedHeightFt)}`
                        : 'Height'
                  }
                  aria-label="Height or Length"
                  value={manualHeight}
                  onChange={(e) => setManualHeight(e.target.value)}
                  className="col-span-5 sm:col-span-2 bg-accent border border-border rounded-lg px-2 py-2 text-base sm:text-xs text-foreground outline-none focus:ring-1 focus:ring-primary"
                />
                <button
                  type="submit"
                  className="col-span-2 sm:col-span-1 bg-primary/15 border border-primary/40 hover:bg-primary/25 text-primary rounded-lg font-bold text-[10px] uppercase tracking-wider flex items-center justify-center"
                >
                  <Plus size={14} />
                </button>
              </form>
            </div>
          )}

          {activeTab === 'sketch' && activeArea && (
            <div className="space-y-3">
              {/* Corner Photos Strip + Optional AI Feature Scan */}
              <div className="bg-card border border-border rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-foreground">
                    Corner Reference Photos ({cornerPhotos.length}/4)
                  </p>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-lg border border-border bg-accent hover:border-primary/40 text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1"
                    >
                      <Camera size={12} className="text-primary" /> Snap Corner
                    </button>
                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-lg border border-border bg-accent hover:border-primary/40 text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1"
                    >
                      <Upload size={12} /> Upload
                    </button>
                    {cornerPhotos.length > 0 && (
                      <button
                        type="button"
                        onClick={handleScanCornerPhotos}
                        disabled={scanningPhotos}
                        className="px-2.5 py-1.5 rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary/20 text-primary text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        {scanningPhotos ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                        {scanningPhotos ? 'Scanning…' : 'AI Detect Features'}
                      </button>
                    )}
                  </div>
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={handleCornerPhotoSelect}
                  />
                  <input
                    ref={galleryInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={handleCornerPhotoSelect}
                  />
                </div>

                {cornerPhotos.length > 0 && (
                  <div className="grid grid-cols-4 gap-2">
                    {cornerPhotos.map((src, idx) => (
                      <div key={idx} className="relative rounded-lg overflow-hidden border border-border aspect-[4/3]">
                        <img src={src} alt={`Corner ${idx + 1}`} className="w-full h-full object-cover" />
                        <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-background/80 text-[8px] font-mono font-bold">
                          C{idx + 1}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove corner photo ${idx + 1}`}
                          onClick={() => setCornerPhotos((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute top-1 right-1 p-0.5 rounded-full bg-background/80 text-foreground hover:text-destructive"
                        >
                          <X size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {photoScan && (
                  <div className="p-2.5 rounded-lg bg-primary/10 border border-primary/25 text-[11px] space-y-1">
                    <p className="font-bold text-foreground">
                      AI Feature Scan — {photoScan.roomType}
                    </p>
                    {photoScan.suggestedWalls.length > 0 && (
                      <p className="text-muted-foreground">
                        <strong>Walls:</strong> {photoScan.suggestedWalls.join(' · ')}
                      </p>
                    )}
                    {photoScan.detectedOpenings.length > 0 && (
                      <p className="text-muted-foreground">
                        <strong>Openings to Deduct/Note:</strong> {photoScan.detectedOpenings.join(', ')}
                      </p>
                    )}
                    <p className="text-muted-foreground">
                      <strong>Substrate:</strong> {photoScan.substrateNotes} · <strong>Ceiling:</strong> {photoScan.ceilingNote}
                    </p>
                  </div>
                )}
              </div>

              {/* Live 2D Architectural SVG Preview */}
              <div className="bg-card border border-border rounded-xl p-2 overflow-hidden">
                <div
                  className="w-full rounded-lg overflow-hidden [&_svg]:w-full [&_svg]:h-auto [&_svg]:block"
                  dangerouslySetInnerHTML={{ __html: liveSketchSvg }}
                />
                <div className="flex flex-wrap gap-2 mt-2.5 px-1 pb-1">
                  <button
                    type="button"
                    onClick={handleDownloadSketchPng}
                    disabled={exportingSketch}
                    className="flex-1 min-h-[40px] px-3 py-2 rounded-lg border border-border bg-accent hover:border-primary/40 text-foreground text-[10px] font-bold uppercase tracking-widest inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {exportingSketch ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
                    Download Sketch PNG
                  </button>
                  {onSaveSketchToProject && (
                    <button
                      type="button"
                      onClick={handleSaveSketchToProject}
                      disabled={exportingSketch}
                      className="flex-1 min-h-[40px] px-3 py-2 rounded-lg border border-primary/40 bg-primary/15 hover:bg-primary/25 text-primary text-[10px] font-bold uppercase tracking-widest inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      {exportingSketch ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                      Save Sketch to Project Photos
                    </button>
                  )}
                </div>
              </div>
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
            <strong>Voice tips:</strong> Say &ldquo;<em>Lock height 8 feet</em>&rdquo; to shoot widths only, &ldquo;<em>Ceiling 9 feet 4 inches by 6 feet 2 inches</em>&rdquo; to add the ceiling, &ldquo;<em>Minus door 2 feet 6 inches by 6 feet 8 inches</em>&rdquo; or &ldquo;<em>Minus window 3 by 4</em>&rdquo; to deduct openings, or tap any row&apos;s <strong>+ Add / − Sub</strong> pill to flip it.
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
