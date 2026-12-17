export interface StructuredSiteWalkNotes {
  cleanedText: string;
  systemsMentioned: string[];
  substratesMentioned: string[];
  measurements: string[];
  estimatedTotalSf: number | null;
  warnings: string[];
  actionItems: string[];
  formattedBlock: string;
}

const FINISH_SYSTEM_PATTERNS: Array<[RegExp, string]> = [
  [/\blimewash\b|\blime\s+wash\b/i, 'Limewash'],
  [/\bvenetian\b|\bmarmorino\b/i, 'Venetian Marmorino'],
  [/\btadelakt\b/i, 'Tadelakt'],
  [/\bmicrocement\b|\bmicro\s+cement\b/i, 'Microcement'],
  [/\bbiolime\b|\bbiocalce\b/i, 'Biolime / BioCalce'],
  [/\broman\s+clay\b/i, 'Roman Clay'],
  [/\btravertin[oe]\b/i, 'Travertino'],
  [/\bromabio\b/i, 'Romabio'],
  [/\bmeoded\b/i, 'Meoded'],
  [/\bvasari\b/i, 'Vasari'],
  [/\bsurecrete\b/i, 'SureCrete'],
];

const SUBSTRATE_PATTERNS: Array<[RegExp, string]> = [
  [/\blevel\s*[345]\b|\bdrywall\b|\bsheetrock\b/i, 'Drywall (verify Level 4 baseline)'],
  [/\bfireplace\b|\bhearth\b|\bchimney\b/i, 'Fireplace / Surround'],
  [/\brange\s*hood\b|\bvent\s*hood\b/i, 'Range Hood'],
  [/\bshower\b|\bwet\s*area\b|\bsteam\b|\btub\b/i, 'Wet Area / Shower (waterproofing + cure cycle)'],
  [/\bbrick\b|\bmasonry\b|\bstucco\b|\bstone\b/i, 'Masonry / Brick / Stone'],
  [/\btile\b|\bporcelain\b/i, 'Existing Tile'],
  [/\bcabinet|\bwood\b|\btrim\b|\bdoor\b/i, 'Wood / Millwork'],
  [/\bceiling\b/i, 'Ceiling'],
];

/** Strip SRT/WebVTT cue numbers, timecodes, and Scriptivox timestamp prefixes cleanly. */
export function cleanTranscriptText(raw: string): string {
  const lines = raw
    .replace(/\r\n/g, '\n')
    .replace(/^WEBVTT[^\n]*\n*/i, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => {
      if (!line) return false;
      // Skip numeric SRT cue indices
      if (/^\d+$/.test(line)) return false;
      // Skip SRT / VTT timestamp ranges
      if (/^\d{1,2}:\d{2}(:\d{2})?[.,]\d{3}\s*-->\s*\d{1,2}:\d{2}/.test(line)) return false;
      return true;
    })
    .map((line) =>
      // Strip inline Scriptivox timestamps like [00:01:24] or (01:24)
      line.replace(/^[\[(]\d{1,2}:\d{2}(?::\d{2})?[\])]\s*/, ''),
    );

  return lines.join('\n').trim();
}

/** Deterministically extract Organic Finishes LLC site-walk scope, measurements, and guardrails. */
export function structureSiteWalkTranscript(
  rawInput: string,
  options?: { sourceLabel?: string; dateLabel?: string },
): StructuredSiteWalkNotes {
  const cleanedText = cleanTranscriptText(rawInput);
  const systemsMentioned: string[] = [];
  for (const [rx, label] of FINISH_SYSTEM_PATTERNS) {
    if (rx.test(cleanedText) && !systemsMentioned.includes(label)) {
      systemsMentioned.push(label);
    }
  }

  const substratesMentioned: string[] = [];
  for (const [rx, label] of SUBSTRATE_PATTERNS) {
    if (rx.test(cleanedText) && !substratesMentioned.includes(label)) {
      substratesMentioned.push(label);
    }
  }

  // Extract imperial sq ft mentions & W x H foot dimensions
  const measurements: string[] = [];
  let totalSf = 0;
  let foundSf = false;

  const sfRegex = /(\d[\d,]*(?:\.\d+)?)\s*(?:sq\.?\s*ft\.?|square\s+feet|sqft|sf)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = sfRegex.exec(cleanedText)) !== null) {
    const val = parseFloat(m[1].replace(/,/g, ''));
    if (Number.isFinite(val) && val > 0) {
      measurements.push(`${val.toLocaleString()} sq ft`);
      totalSf += val;
      foundSf = true;
    }
  }

  const dimRegex = /(\d+(?:\.\d+)?)\s*(?:ft|feet|')?\s*(?:by|x|×)\s*(\d+(?:\.\d+)?)\s*(?:ft|feet|')/gi;
  while ((m = dimRegex.exec(cleanedText)) !== null) {
    const w = parseFloat(m[1]);
    const h = parseFloat(m[2]);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      const area = Math.round(w * h);
      measurements.push(`${w}' × ${h}' (~${area.toLocaleString()} sq ft)`);
      if (!foundSf) totalSf += area;
    }
  }

  const estimatedTotalSf = totalSf > 0 ? Math.round(totalSf) : null;

  // Canonical Organic Finishes LLC guardrails
  const warnings: string[] = [];
  if (estimatedTotalSf !== null && estimatedTotalSf > 1200) {
    warnings.push(
      `Solo capacity ceiling (>1,200 sq ft detected: ~${estimatedTotalSf.toLocaleString()} sq ft) — plan additional crew.`,
    );
  }
  if (/\blacquer\b|\boil[- ]based\b|\bconversion\s+varnish\b/i.test(cleanedText)) {
    warnings.push('Shop exclusion flagged: lacquer / oil-based coating mentioned (Organic Finishes LLC excludes lacquer & oil spraying).');
  }
  if (/\bsample\s*board|\bcolor\s*match|\bcustom\s*color/i.test(cleanedText)) {
    warnings.push('Policy reminder: custom color sample boards are fabricated only after 50% deposit is secured (+7–10 business days for custom drawdowns).');
  }

  // Action items from transcript sentences
  const actionItems: string[] = [];
  const sentences = cleanedText.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  for (const s of sentences) {
    if (/\b(need to|follow up|send|quote|estimate|schedule|check|confirm|measure|sample|deposit|order|call)\b/i.test(s)) {
      const compact = s.length > 140 ? `${s.slice(0, 137)}…` : s;
      if (!actionItems.includes(compact)) actionItems.push(compact);
      if (actionItems.length >= 5) break;
    }
  }

  const headerDate = options?.dateLabel || new Date().toLocaleDateString();
  const source = options?.sourceLabel || 'Scriptivox Voice / Call Notes';
  const blockLines: string[] = [`--- ${source} (${headerDate}) ---`];
  if (systemsMentioned.length) blockLines.push(`Finishes: ${systemsMentioned.join(', ')}`);
  if (substratesMentioned.length) blockLines.push(`Substrates/Areas: ${substratesMentioned.join(', ')}`);
  if (measurements.length) blockLines.push(`Measurements: ${measurements.join(' · ')}`);
  if (warnings.length) {
    blockLines.push('Studio Guardrails:');
    warnings.forEach((w) => blockLines.push(`  ! ${w}`));
  }
  if (actionItems.length) {
    blockLines.push('Action Items:');
    actionItems.forEach((a) => blockLines.push(`  • ${a}`));
  }
  const excerpt = cleanedText.length > 700 ? `${cleanedText.slice(0, 697)}…` : cleanedText;
  if (excerpt) {
    blockLines.push(`Transcript Excerpt:\n${excerpt}`);
  }

  return {
    cleanedText,
    systemsMentioned,
    substratesMentioned,
    measurements,
    estimatedTotalSf,
    warnings,
    actionItems,
    formattedBlock: blockLines.join('\n'),
  };
}

/** Append structured site-walk notes onto existing project.notes without losing prior notes. */
export function appendTranscriptNotesToProject(existingNotes: string | null | undefined, formattedBlock: string): string {
  const prev = (existingNotes ?? '').trim();
  if (!prev) return formattedBlock.trim();
  return `${prev}\n\n${formattedBlock.trim()}`;
}

/** Build a clean ?aiPrompt= handoff string for New Estimate from structured site-walk notes. */
export function buildEstimatePromptFromNotes(projectName: string, notes: StructuredSiteWalkNotes): string {
  const parts = [`Draft an estimate for "${projectName}" from site-walk notes:`];
  if (notes.systemsMentioned.length) parts.push(`Finishes: ${notes.systemsMentioned.join(', ')}.`);
  if (notes.substratesMentioned.length) parts.push(`Areas/Substrates: ${notes.substratesMentioned.join(', ')}.`);
  if (notes.measurements.length) parts.push(`Measurements: ${notes.measurements.join(', ')}.`);
  if (notes.cleanedText) {
    parts.push(`Details: ${notes.cleanedText.slice(0, 450)}`);
  }
  return parts.join(' ');
}
