export type MeasurementSource = 'voice' | 'manual' | 'bosch_ble';
export type MeasurementSurface = 'wall' | 'ceiling' | 'door' | 'window' | 'opening';

export interface MeasurementRow {
  id: string;
  label: string;
  widthFt: number;
  heightFt: number;
  kind: 'add' | 'deduct';
  surface?: MeasurementSurface;
  source: MeasurementSource;
  rawText?: string;
}

/** Infer architectural surface type from label text. */
export function inferSurfaceType(label: string, kind: 'add' | 'deduct'): MeasurementSurface {
  const s = label.toLowerCase();
  if (/\bceiling\b/.test(s)) return 'ceiling';
  if (/\bdoor\b|\bentry\b|\bcloset\b/.test(s)) return 'door';
  if (/\bwindow\b|\bskylight\b|\btransom\b/.test(s)) return 'window';
  if (kind === 'deduct' || /\bopening\b|\bniche\b|\bvanity\b|\bmirror\b|\bshower\s*curb\b/.test(s)) {
    return 'opening';
  }
  return 'wall';
}

export interface TakeoffArea {
  id: string;
  name: string;
  lockedHeightFt: number | null;
  rows: MeasurementRow[];
}

export interface AreaTotals {
  grossSf: number;
  deductSf: number;
  netSf: number;
  roundedNetSf: number;
}

export interface TakeoffTotals extends AreaTotals {
  areaCount: number;
  rowCount: number;
  exceedsSoloCapacity: boolean;
  suggestedDuration: string;
}

export type ParsedVoiceAction =
  | { type: 'measurement'; row: Omit<MeasurementRow, 'id'> }
  | { type: 'lock_height'; heightFt: number }
  | { type: 'clear_height' }
  | { type: 'new_area'; name: string }
  | { type: 'undo' }
  | { type: 'unparsed'; raw: string; reason: string };

/** Future Web Bluetooth (Bosch GLM) & Voice unified reading contract. */
export interface MeasurementInputReading {
  valueFt: number;
  source: MeasurementSource;
  rawText?: string;
  timestamp: string;
}

export interface PendingTakeoffAreaHandoff {
  name: string;
  /** Whole-number rounded Net SF for EstimateCreate qty & materials_sf */
  netSf: number;
  exactNetSf: number;
  note: string;
}

export interface PendingTakeoffHandoff {
  projectId?: string;
  areas: PendingTakeoffAreaHandoff[];
  totalNetSf: number;
  createdAt: string;
}

const HANDOFF_STORAGE_KEY = 'of_pending_laser_takeoff_v1';
const PROJECT_CACHE_PREFIX = 'of_laser_takeoff_project_v1_';

export const newTakeoffId = () =>
  `lt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

const WORD_NUMBERS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

/** Normalize spoken English numbers ("fourteen point five", "six and a half", "twenty four") to digits. */
export function normalizeSpokenNumbers(input: string): string {
  let s = input.toLowerCase().trim();
  // Replace "point" between numbers/words: "14 point 5" -> "14.5"
  s = s.replace(/\b(\d+)\s+point\s+(\d+)\b/g, '$1.$2');
  // Replace "and a half" / "and half" -> ".5"
  s = s.replace(/\s+and\s+(?:a\s+)?half\b/g, '.5');
  s = s.replace(/\bhalf\s+(?:an?\s+)?(?:inch|in)\b/g, '0.5 inches');
  s = s.replace(/\bhalf\s+(?:a\s+)?(?:foot|feet|ft)\b/g, '0.5 feet');

  // Convert compound tens + ones ("twenty four" -> "24")
  s = s.replace(
    /\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[\s-]+(one|two|three|four|five|six|seven|eight|nine)\b/g,
    (_m, tens, ones) => String((WORD_NUMBERS[tens] ?? 0) + (WORD_NUMBERS[ones] ?? 0)),
  );

  // Convert standalone number words
  s = s.replace(
    /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b/g,
    (w) => String(WORD_NUMBERS[w] ?? w),
  );

  // Re-run "point" and ".5" glue after word-number conversion ("fourteen point five" -> "14.5", "6 .5" -> "6.5")
  s = s.replace(/\b(\d+)\s+point\s+(\d+)\b/g, '$1.$2');
  s = s.replace(/\b(\d+)\s*\.5\b/g, '$1.5');
  return s;
}

/**
 * Parse a single imperial length expression into decimal feet.
 * Supports:
 * - "14 feet 6 inches", "14 foot 6", "14 ft 6 in", "14' 6\""
 * - "14.5 feet", "14.5 ft", "14.5"
 * - "24 inches", "24 in", "24\""
 */
export function parseImperialLengthFt(rawExpr: string): number | null {
  const s = normalizeSpokenNumbers(rawExpr)
    .replace(/['’′]/g, ' ft ')
    .replace(/["”″]/g, ' in ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!s) return null;

  // 1. Feet + inches: "14 ft 6 in", "14 feet 6.5", "14 foot 6"
  const ftIn = s.match(
    /(\d+(?:\.\d+)?)\s*(?:feet|foot|ft)\s*(?:and\s+)?(\d+(?:\.\d+)?)\s*(?:inches|inch|in)?\b/,
  );
  if (ftIn) {
    const ft = parseFloat(ftIn[1]);
    const inches = parseFloat(ftIn[2]);
    if (Number.isFinite(ft) && Number.isFinite(inches)) {
      return Math.round((ft + inches / 12) * 1000) / 1000;
    }
  }

  // 2. Inches only: "24 inches", "36 in"
  const inOnly = s.match(/^[^\d]*(\d+(?:\.\d+)?)\s*(?:inches|inch|in)\b/);
  if (inOnly) {
    const inches = parseFloat(inOnly[1]);
    if (Number.isFinite(inches) && inches > 0) {
      return Math.round((inches / 12) * 1000) / 1000;
    }
  }

  // 3. Feet only or bare number (treated as feet): "14.5 feet", "9"
  const ftOnly = s.match(/(\d+(?:\.\d+)?)\s*(?:feet|foot|ft)?\b/);
  if (ftOnly) {
    const ft = parseFloat(ftOnly[1]);
    if (Number.isFinite(ft) && ft > 0) {
      return Math.round(ft * 1000) / 1000;
    }
  }

  return null;
}

/** Format decimal feet as clean American imperial feet-inches (e.g. 14.5 -> 14' 6", 9 -> 9'). */
export function formatFeetInches(ft: number): string {
  if (!Number.isFinite(ft) || ft <= 0) return `0'`;
  const totalInches = Math.round(ft * 12 * 2) / 2; // nearest 1/2"
  const wholeFeet = Math.floor(totalInches / 12);
  const remInches = Math.round((totalInches - wholeFeet * 12) * 10) / 10;
  if (remInches === 0) return `${wholeFeet}'`;
  if (wholeFeet === 0) return `${remInches}"`;
  return `${wholeFeet}' ${remInches}"`;
}

function titleCase(str: string): string {
  return str
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Parse a spoken craftsman utterance from the AMES 60M site-walk workflow.
 */
export function parseVoiceUtterance(
  rawText: string,
  lockedHeightFt: number | null = null,
): ParsedVoiceAction {
  const cleaned = rawText.trim();
  if (!cleaned) {
    return { type: 'unparsed', raw: rawText, reason: 'Empty speech input' };
  }

  const normalized = normalizeSpokenNumbers(cleaned);

  // 1. Undo command
  if (/^(?:undo|remove last|delete last|cancel last|scratch that)\b/i.test(normalized)) {
    return { type: 'undo' };
  }

  // 2. Clear locked height
  if (/^(?:clear|unlock|reset|remove)\s+(?:ceiling\s+|wall\s+)?height\b/i.test(normalized)) {
    return { type: 'clear_height' };
  }

  // 3. Lock room ceiling height ("lock height 9 feet", "same height 9 foot 6", "ceiling height 10")
  const lockMatch = normalized.match(
    /^(?:lock|set|same|ceiling|wall)\s+(?:ceiling\s+|wall\s+)?height(?:\s+(?:to|at|is))?\s+(.+)$/i,
  );
  if (lockMatch) {
    const h = parseImperialLengthFt(lockMatch[1]);
    if (h && h > 0) {
      return { type: 'lock_height', heightFt: h };
    }
  }

  // 4. New area / room command ("new area Master Shower", "new room Fireplace", "start area Dining Room")
  const areaMatch = cleaned.match(/^(?:new|start|add|switch\s+to)\s+(?:area|room|zone|space)\s+(.+)$/i);
  if (areaMatch && areaMatch[1].trim()) {
    return { type: 'new_area', name: titleCase(areaMatch[1]) };
  }

  // 5. Deduction detection
  const isDeduct = /\b(?:minus|subtract|deduct|less|remove)\b/i.test(normalized);
  const withoutDeductWords = normalized
    .replace(/\b(?:minus|subtract|deduct|less|remove)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // 6. Two-dimension split ("by", "x", "×", "times")
  const splitMatch = withoutDeductWords.match(/^(.*?)\s+(?:by|x|×|times)\s+(.+)$/i);
  if (splitMatch) {
    const leftRaw = splitMatch[1].trim();
    const rightRaw = splitMatch[2].trim();

    // Separate leading surface label from first dimension (e.g. "north wall 14 feet 6 inches")
    const leftDimStart = leftRaw.search(/\d/);
    const labelPart = leftDimStart > 0 ? leftRaw.slice(0, leftDimStart).trim() : '';
    const firstDimPart = leftDimStart >= 0 ? leftRaw.slice(leftDimStart).trim() : leftRaw;

    // Also check for trailing label after second dimension ("4 by 5 window")
    const rightTrailingLabel = rightRaw
      .replace(
        /^(\d+(?:\.\d+)?(?:\s*(?:feet|foot|ft|'|\s+and)?\s*\d+(?:\.\d+)?\s*(?:inches|inch|in|")?|\s*(?:feet|foot|ft|inches|inch|in|'|"|))?)\s*/i,
        '',
      )
      .trim();

    const widthFt = parseImperialLengthFt(firstDimPart);
    const heightFt = parseImperialLengthFt(rightRaw);

    if (widthFt && heightFt && widthFt > 0 && heightFt > 0) {
      const rawLabel = labelPart || rightTrailingLabel || (isDeduct ? 'Opening Deduction' : 'Wall / Surface');
      const label = titleCase(rawLabel.replace(/^(?:a|an|the)\s+/i, ''));
      const kind: 'add' | 'deduct' = isDeduct ? 'deduct' : 'add';
      return {
        type: 'measurement',
        row: {
          label,
          widthFt,
          heightFt,
          kind,
          surface: inferSurfaceType(label, kind),
          source: 'voice',
          rawText: cleaned,
        },
      };
    }
  }

  // 7. Single-dimension fallback when room ceiling height is locked!
  if (lockedHeightFt && lockedHeightFt > 0) {
    const dimStart = withoutDeductWords.search(/\d/);
    if (dimStart >= 0) {
      const labelPart = dimStart > 0 ? withoutDeductWords.slice(0, dimStart).trim() : '';
      const widthPart = withoutDeductWords.slice(dimStart).trim();
      const widthFt = parseImperialLengthFt(widthPart);
      if (widthFt && widthFt > 0) {
        const label = titleCase(
          (labelPart || (isDeduct ? 'Opening Deduction' : 'Wall')).replace(/^(?:a|an|the)\s+/i, ''),
        );
        const kind: 'add' | 'deduct' = isDeduct ? 'deduct' : 'add';
        return {
          type: 'measurement',
          row: {
            label,
            widthFt,
            heightFt: lockedHeightFt,
            kind,
            surface: inferSurfaceType(label, kind),
            source: 'voice',
            rawText: cleaned,
          },
        };
      }
    }
  }

  return {
    type: 'unparsed',
    raw: cleaned,
    reason: lockedHeightFt
      ? `Say a width (using locked ${formatFeetInches(lockedHeightFt)} height) or "Width by Height" (e.g. "North wall 14 feet 6 inches by 9 feet").`
      : 'Say "Width by Height" (e.g. "North wall 14 feet 6 inches by 9 feet" or "Minus window 4 by 5").',
  };
}

export function rowSqFt(row: Pick<MeasurementRow, 'widthFt' | 'heightFt'>): number {
  const sf = Number(row.widthFt) * Number(row.heightFt);
  return Number.isFinite(sf) && sf > 0 ? Math.round(sf * 10) / 10 : 0;
}

export function computeAreaTotals(area: TakeoffArea): AreaTotals {
  let gross = 0;
  let deduct = 0;
  for (const r of area.rows) {
    const sf = rowSqFt(r);
    if (r.kind === 'deduct') deduct += sf;
    else gross += sf;
  }
  const grossSf = Math.round(gross * 10) / 10;
  const deductSf = Math.round(deduct * 10) / 10;
  const netSf = Math.max(0, Math.round((grossSf - deductSf) * 10) / 10);
  return {
    grossSf,
    deductSf,
    netSf,
    roundedNetSf: Math.round(netSf),
  };
}

export function computeTakeoffTotals(areas: TakeoffArea[]): TakeoffTotals {
  let gross = 0;
  let deduct = 0;
  let rowCount = 0;
  let wetArea = false;

  for (const a of areas) {
    const t = computeAreaTotals(a);
    gross += t.grossSf;
    deduct += t.deductSf;
    rowCount += a.rows.length;
    if (/shower|bath|wet|steam|tub|tadelakt/i.test(a.name)) {
      wetArea = true;
    }
  }

  const grossSf = Math.round(gross * 10) / 10;
  const deductSf = Math.round(deduct * 10) / 10;
  const netSf = Math.max(0, Math.round((grossSf - deductSf) * 10) / 10);
  const roundedNetSf = Math.round(netSf);

  const suggestedDuration = wetArea
    ? '7–10 days (Waterproof / Cure Cycle)'
    : roundedNetSf > 450
      ? '3–5 days (Multi-Wall / Full Room)'
      : '2.5–3 days (Feature Wall / Hood / Fireplace)';

  return {
    grossSf,
    deductSf,
    netSf,
    roundedNetSf,
    areaCount: areas.length,
    rowCount,
    exceedsSoloCapacity: roundedNetSf > 1200,
    suggestedDuration,
  };
}

/** Build a compact audit note for a single Estimate Area line item. */
export function buildAreaNote(area: TakeoffArea): string {
  const totals = computeAreaTotals(area);
  const parts = area.rows.map((r) => {
    const sign = r.kind === 'deduct' ? '−' : '+';
    return `${sign} ${r.label} (${formatFeetInches(r.widthFt)} × ${formatFeetInches(r.heightFt)} = ${rowSqFt(r)} sq ft)`;
  });
  return `Laser Takeoff: ${parts.join(', ')} → Net ${totals.roundedNetSf} sq ft (${totals.netSf} exact)`;
}

/** Build a clean, dated site-walk measurement block to append to project.notes. */
export function formatTakeoffForProjectNotes(areas: TakeoffArea[], dateLabel?: string): string {
  const totals = computeTakeoffTotals(areas);
  const dateStr = dateLabel || new Date().toLocaleDateString();
  const lines: string[] = [`--- Site-Walk Laser Takeoff (${dateStr}) ---`];

  for (const a of areas) {
    if (a.rows.length === 0) continue;
    const t = computeAreaTotals(a);
    lines.push(`${a.name}: ${t.roundedNetSf} sq ft net (Gross ${t.grossSf} − Deduct ${t.deductSf})`);
    for (const r of a.rows) {
      const sign = r.kind === 'deduct' ? '−' : '+';
      lines.push(`  ${sign} ${r.label}: ${formatFeetInches(r.widthFt)} × ${formatFeetInches(r.heightFt)} (${rowSqFt(r)} sq ft)`);
    }
  }

  lines.push(`Total Net Area: ${totals.roundedNetSf.toLocaleString()} sq ft (${totals.netSf} exact)`);
  if (totals.exceedsSoloCapacity) {
    lines.push(`! Solo capacity guardrail: >1,200 sq ft — plan additional crew.`);
  }
  return lines.join('\n');
}

/** Build EstimateCreate handoff payload with whole-number rounded Net SF per area. */
export function buildEstimateHandoff(areas: TakeoffArea[], projectId?: string): PendingTakeoffHandoff {
  const nonEmpty = areas.filter((a) => a.rows.length > 0 && computeAreaTotals(a).roundedNetSf > 0);
  const handoffAreas: PendingTakeoffAreaHandoff[] = nonEmpty.map((a) => {
    const t = computeAreaTotals(a);
    return {
      name: a.name,
      netSf: t.roundedNetSf,
      exactNetSf: t.netSf,
      note: buildAreaNote(a),
    };
  });
  const totalNetSf = handoffAreas.reduce((sum, a) => sum + a.netSf, 0);
  return {
    projectId,
    areas: handoffAreas,
    totalNetSf,
    createdAt: new Date().toISOString(),
  };
}

export function savePendingTakeoffHandoff(payload: PendingTakeoffHandoff): void {
  try {
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(HANDOFF_STORAGE_KEY, JSON.stringify(payload));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function consumePendingTakeoffHandoff(): PendingTakeoffHandoff | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.sessionStorage.getItem(HANDOFF_STORAGE_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(HANDOFF_STORAGE_KEY);
    const parsed = JSON.parse(raw) as PendingTakeoffHandoff;
    if (!parsed || !Array.isArray(parsed.areas) || parsed.areas.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveProjectTakeoffDraft(projectKey: string, areas: TakeoffArea[]): void {
  try {
    if (typeof window !== 'undefined' && projectKey) {
      window.localStorage.setItem(`${PROJECT_CACHE_PREFIX}${projectKey}`, JSON.stringify(areas));
    }
  } catch {
    // ignore
  }
}

export function loadProjectTakeoffDraft(projectKey: string): TakeoffArea[] | null {
  try {
    if (typeof window === 'undefined' || !projectKey) return null;
    const raw = window.localStorage.getItem(`${PROJECT_CACHE_PREFIX}${projectKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TakeoffArea[];
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}
