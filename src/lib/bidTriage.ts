import {
  DEFAULT_AI_MODEL_ID,
  BACKUP_AI_MODEL_ID,
  getStoredDeepSeekKey,
  getStoredBackupKey,
} from '@/lib/aiModels';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

export type TriageCategory =
  | 'GC_BID_INVITE'
  | 'NEW_PROJECT_INQUIRY'
  | 'ACTIVE_PROJECT_OR_SUBMITTAL'
  | 'INVOICE_OR_FOLLOWUP'
  | 'NOISE_OR_VENDOR_SPAM';

export type TriageVerdict = 'PURSUE' | 'REVIEW' | 'PASS';

export interface BidTriageFlags {
  crew_needed: boolean;
  lacquer_or_oil_warning: boolean;
  night_shift_hepa: boolean;
  travel_over_90m: boolean;
}

export interface BidTriageResult {
  category: TriageCategory;
  verdict: TriageVerdict;
  fit_score: number;
  project_name: string | null;
  gc_or_client_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  city_state: string | null;
  bid_due_date: string | null;
  division_09_scopes: string[];
  estimated_sf: number | null;
  flags: BidTriageFlags;
  summary: string;
  reply_subject: string;
  reply_draft: string;
  engine: 'ai' | 'local';
}

export const SAMPLE_PLANHUB_ITB = `From: PlanHub Notifications <notifications@planhub.com>
Subject: Invitation to Bid: Utica Square Boutique Hotel Lobby & Wine Bar — Tulsa, OK

General Contractor: Crossland Construction (Tulsa Office)
Estimator: Sarah Jenkins — sjenkins@crossland.com | (918) 555-0194
Project: Utica Square Boutique Hotel Lobby & Wine Bar Renovation
Location: Tulsa, OK (6 miles from 74135)
Bid Due Date: 2027-01-14

CSI Division 09 Scopes Requested:
- 09 24 00 Cement Plastering — Microcement bar front & restroom walls (~850 SF)
- 09 94 00 Decorative Finishing — Venetian Marmorino plaster fireplace feature & arched alcove
- Note: Occupied adjacent retail spaces require night-shift scheduling and HEPA dust-controlled sanding.

Please reply with your bidding intent and let us know if you need the drawings or finish schedule.`;

const RELAY_DOMAINS = [
  'planhub.com',
  'message.planhub.com',
  'buildingconnected.com',
  'isqft.com',
  'smartbidnet.com',
  'procore.com',
  'pipelinesuites.com',
  'constructconnect.com',
];

const LOCAL_TULSA_CITIES = [
  'tulsa',
  'sand springs',
  'broken arrow',
  'bixby',
  'jenks',
  'owasso',
  'sapulpa',
  'claremore',
  'catoosa',
  'glenpool',
  'collinsville',
  'coweta',
  'bartlesville',
  'muskogee',
  'stillwater',
  'edmond',
  'oklahoma city',
  'okc',
  'norman',
  'bentonville',
  'fayetteville',
  'rogers',
];

export const CANONICAL_SIGN_OFF = `Best regards,

Shawn Reeder
Organic Finishes LLC
(405) 816-0750 | contact@organicfinishesllc.org
organicfinishesllc.org | @organic.finishes`;

/** Returns true if an email is a bid-platform relay or noreply address (never the real GC contact). */
export function isRelayEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const lower = email.trim().toLowerCase();
  if (/^(no-?reply|donotreply|notifications?|mailer|alerts?|info@planhub)@/i.test(lower)) {
    return true;
  }
  const domain = lower.split('@')[1] || '';
  return RELAY_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`));
}

/** Extract the first non-relay email from raw text. */
export function extractRealContactEmail(raw: string): string | null {
  const matches = raw.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
  for (const m of matches) {
    if (!isRelayEmail(m)) return m.trim();
  }
  return null;
}

function extractPhone(raw: string): string | null {
  const m = raw.match(/(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/);
  return m ? m[0].trim() : null;
}

function extractEstimatedSf(raw: string): number | null {
  const m = raw.match(/(\d{1,3}(?:,\d{3})+|\d{2,6})\s*(?:sq\.?\s*ft\.?|sqft|sf)\b/i);
  if (!m) return null;
  const n = parseInt(m[1].replace(/,/g, ''), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function extractBidDueDate(raw: string): string | null {
  const labeled = raw.match(/(?:bid\s*due(?:\s*date)?|due\s*date|bids?\s*due|due)\s*[:-]?\s*([A-Za-z0-9,/\-\s]{6,22})/i);
  if (labeled) {
    const candidate = labeled[1].trim().split(/\n|\|/)[0].trim();
    const iso = candidate.match(/\d{4}-\d{2}-\d{2}/);
    if (iso) return iso[0];
    const mdy = candidate.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
    if (mdy) {
      const y = mdy[3].length === 2 ? `20${mdy[3]}` : mdy[3];
      return `${y}-${mdy[1].padStart(2, '0')}-${mdy[2].padStart(2, '0')}`;
    }
    if (candidate.length <= 20) return candidate;
  }
  return null;
}

function extractCityState(raw: string): string | null {
  const labeled = raw.match(/(?:location|city|address)\s*[:-]\s*([A-Za-z\s.'-]+,\s*[A-Z]{2})/i);
  if (labeled) return labeled[1].trim();
  const general = raw.match(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?,\s*(?:OK|KS|MO|AR|TX|CO|TN|NE|IA|LA|NM|AZ|CA|FL|NY|IL|GA|NC|SC|VA|WA|OR))\b/);
  return general ? general[1].trim() : null;
}

function detectDivision09Scopes(raw: string): string[] {
  const scopes: string[] = [];
  const checks: [RegExp, string][] = [
    [/09\s*24\s*00|cement\s+plaster/i, '09 24 00 Cement Plastering'],
    [/09\s*29\s*00|gypsum\s+board|level\s*[45]\s*drywall|skim\s*coat/i, '09 29 00 Gypsum / Skim Coat'],
    [/09\s*91\s*00|\bpainting\b/i, '09 91 00 Painting'],
    [/09\s*94\s*00|decorative\s+finish/i, '09 94 00 Decorative Finishing'],
    [/venetian|marmorino/i, 'Venetian / Marmorino Plaster'],
    [/lime\s*plaster|limewash|slaked\s*lime|biolime/i, 'Lime Plaster / Limewash'],
    [/microcement|micro-cement|micro\s*topping/i, 'Microcement'],
    [/tadelakt/i, 'Tadelakt'],
    [/clay\s*plaster|roman\s*clay/i, 'Clay Plaster'],
    [/acoustic\s*plaster/i, 'Acoustic Plaster'],
    [/travertino|limestone\s*plaster/i, 'Travertino / Limestone Plaster'],
  ];
  for (const [re, label] of checks) {
    if (re.test(raw)) scopes.push(label);
  }
  return scopes;
}

function computeGuardrailFlags(raw: string, estimatedSf: number | null, cityState: string | null): BidTriageFlags {
  const crew_needed =
    (estimatedSf !== null && estimatedSf > 1200) ||
    /\b(?:multi-?family|apartment\s+complex|high-?rise|tower|hospital|school\s+district)\b/i.test(raw);

  const lacquer_or_oil_warning =
    /\b(?:lacquer|conversion\s+varnish|oil-?based|alkyd\s+enamel|solvent-?based\s+spray)\b/i.test(raw);

  const night_shift_hepa =
    /\b(?:night\s*shift|after\s*hours|occupied\s+space|hepa|dust-?control|dustless|mall\s+hours)\b/i.test(raw);

  let travel_over_90m = false;
  const milesMatch = raw.match(/(\d{2,4})\s*mi(?:les)?\b/i);
  if (milesMatch && parseInt(milesMatch[1], 10) > 95) {
    travel_over_90m = true;
  } else if (cityState) {
    const lowerCity = cityState.toLowerCase();
    const isLocal = LOCAL_TULSA_CITIES.some((c) => lowerCity.includes(c));
    if (!isLocal) travel_over_90m = true;
  }

  return {
    crew_needed,
    lacquer_or_oil_warning,
    night_shift_hepa,
    travel_over_90m,
  };
}

function buildCompliantDraft(params: {
  category: TriageCategory;
  projectName: string | null;
  gcOrClientName: string | null;
  scopes: string[];
  flags: BidTriageFlags;
}): { subject: string; body: string } {
  const greetingName = params.gcOrClientName ? params.gcOrClientName.split(/[\s—–-]/)[0] : 'there';
  const proj = params.projectName || 'your project';
  const scopeText =
    params.scopes.length > 0
      ? params.scopes.slice(0, 3).join(', ')
      : 'architectural mineral plaster & specialty finishes';

  if (params.category === 'GC_BID_INVITE') {
    const subject = `Re: Bidding Inquiry — ${proj} (Organic Finishes LLC)`;
    const extraNotes: string[] = [];
    if (params.flags.night_shift_hepa) {
      extraNotes.push(
        'We are equipped for occupied spaces with HEPA dust-controlled prep and off-hours / night-shift scheduling when required.',
      );
    }
    if (params.flags.lacquer_or_oil_warning) {
      extraNotes.push(
        'Please note that Organic Finishes LLC specializes exclusively in architectural mineral plasters and water-based specialty finishes — we do not spray lacquer or oil-based coatings.',
      );
    }
    const body = [
      `Hi ${greetingName},`,
      '',
      `Thank you for reaching out regarding ${proj}. Organic Finishes LLC specializes in ${scopeText}, and we would be glad to review the finish schedule and architectural drawings for this scope.`,
      ...(extraNotes.length ? ['', ...extraNotes] : []),
      '',
      'Could you share the Division 09 specification sheets, finish schedule, and reflected ceiling / wall elevations so we can confirm substrate readiness and prepare a formal proposal?',
      '',
      CANONICAL_SIGN_OFF,
    ].join('\n');
    return { subject, body };
  }

  const subject = `Re: ${proj} — Organic Finishes LLC`;
  const body = [
    `Hi ${greetingName},`,
    '',
    `Thank you for contacting Organic Finishes LLC regarding ${proj}. We would love to learn more about your space and discuss the best mineral finish approach for ${scopeText}.`,
    '',
    'For our first onsite walkthrough, I bring general texture and aggregate reference boards so we can review movement and sheen in your actual lighting. Once a project moves forward with a 50% scheduling deposit, we fabricate custom color-matched project sample boards for your signed approval before installation begins.',
    '',
    'Could you share a few photos of the space, approximate dimensions, and your target timeframe so we can schedule a walkthrough?',
    '',
    CANONICAL_SIGN_OFF,
  ].join('\n');
  return { subject, body };
}

/** Deterministic local fallback parser (works offline / without API key). */
export function triageLocally(rawText: string): BidTriageResult {
  const text = rawText.trim();
  const scopes = detectDivision09Scopes(text);
  const estimated_sf = extractEstimatedSf(text);
  const city_state = extractCityState(text);
  const bid_due_date = extractBidDueDate(text);
  const contact_email = extractRealContactEmail(text);
  const contact_phone = extractPhone(text);
  const flags = computeGuardrailFlags(text, estimated_sf, city_state);

  const isBidInvite =
    /\b(?:invitation\s+to\s+bid|\bitb\b|planhub|buildingconnected|isqft|procore|bid\s+due|general\s+contractor|csi|division\s*0?9|addendum|planroom)\b/i.test(
      text,
    );
  const isSubmittal = /\b(?:submittal|tds|sds|schedule|walkthrough|sample\s+board|rfi)\b/i.test(text) && !isBidInvite;
  const isFollowUp = /\b(?:invoice|payment|follow\s*up|quote|estimate\s+status)\b/i.test(text) && !isBidInvite;
  const isNoise =
    /\b(?:unsubscribe|seo\s+services|lead\s+generation|web\s+design|cold\s+offer|marketing\s+agency|crypto)\b/i.test(
      text,
    );

  const category: TriageCategory = isNoise
    ? 'NOISE_OR_VENDOR_SPAM'
    : isBidInvite
      ? 'GC_BID_INVITE'
      : isSubmittal
        ? 'ACTIVE_PROJECT_OR_SUBMITTAL'
        : isFollowUp
          ? 'INVOICE_OR_FOLLOWUP'
          : 'NEW_PROJECT_INQUIRY';

  const projMatch = text.match(/(?:project(?:\s+name)?|subject|re)\s*[:-]\s*(?:invitation\s+to\s+bid\s*[:-]\s*)?([^\n]{4,110})/i);
  const gcMatch = text.match(/(?:general\s+contractor|gc|company|estimator|from)\s*[:-]\s*([^\n<]{3,80})/i);
  const rawGc = gcMatch ? gcMatch[1].trim() : null;
  const gc_or_client_name =
    rawGc && !/planhub|buildingconnected|notifications/i.test(rawGc) ? rawGc : null;
  const project_name = projMatch ? projMatch[1].trim() : null;

  // Score 1–5 based on specialty plaster fit & exclusions
  let score = 2;
  const hasSpecialtyPlaster = scopes.some((s) =>
    /Venetian|Lime|Microcement|Tadelakt|Clay|Acoustic|Travertino|09 94 00|09 24 00/i.test(s),
  );
  if (hasSpecialtyPlaster) score += 2;
  else if (scopes.length > 0) score += 1;
  if (flags.night_shift_hepa) score += 1;
  if (flags.lacquer_or_oil_warning) score -= 2;
  if (flags.crew_needed && !hasSpecialtyPlaster) score -= 1;
  if (category === 'NOISE_OR_VENDOR_SPAM') score = 1;
  const fit_score = Math.max(1, Math.min(5, score));

  const verdict: TriageVerdict =
    category === 'NOISE_OR_VENDOR_SPAM' || fit_score <= 2
      ? 'PASS'
      : fit_score >= 4 && !flags.lacquer_or_oil_warning
        ? 'PURSUE'
        : 'REVIEW';

  const summaryParts: string[] = [];
  if (hasSpecialtyPlaster) {
    summaryParts.push(`Matches specialty mineral plaster/finish scope (${scopes.slice(0, 3).join(', ')}).`);
  } else if (scopes.length > 0) {
    summaryParts.push(`General Division 09 scope detected (${scopes.join(', ')}) — confirm if specialty plaster is specified.`);
  } else {
    summaryParts.push('No explicit Division 09 specialty plaster keywords detected yet — verify scope before investing takeoff time.');
  }
  if (flags.lacquer_or_oil_warning) {
    summaryParts.push('Warning: mentions lacquer or oil-based coating (strict shop exclusion).');
  }
  if (flags.crew_needed) {
    summaryParts.push('Large area (>1,200 SF or multi-family) — would require additional crew beyond solo capacity.');
  }

  const draft = buildCompliantDraft({
    category,
    projectName: project_name,
    gcOrClientName: gc_or_client_name,
    scopes,
    flags,
  });

  return {
    category,
    verdict,
    fit_score,
    project_name,
    gc_or_client_name,
    contact_email,
    contact_phone,
    city_state,
    bid_due_date,
    division_09_scopes: scopes,
    estimated_sf,
    flags,
    summary: summaryParts.join(' '),
    reply_subject: draft.subject,
    reply_draft: draft.body,
    engine: 'local',
  };
}

const SYSTEM_PROMPT = `You are the Operations & Bid Triage Assistant for Organic Finishes LLC (Principal Artisan: Shawn Reeder, based in Sand Springs / Tulsa, OK; nationwide US domestic travel).

STRICT STUDIO RULES:
1. Core specialty: Architectural mineral plasters (Venetian Marmorino, Limewash, Lime Plaster, Biolime, Microcement, Tadelakt, Roman Clay, Travertino) and selective decorative finishes (CSI Division 09: 09 24 00, 09 29 00, 09 91 00, 09 94 00).
2. NEVER include dollar figures, day rates, or ballpark pricing in reply_draft. All pricing is computed separately in the studio's price book after scope review.
3. Strict exclusions & capacity flags:
   - lacquer_or_oil_warning = true if text asks for sprayed lacquer, conversion varnish, or oil-based/alkyd coatings (we NEVER spray lacquer or oil-based coatings).
   - crew_needed = true if scope exceeds 1,200 sq ft or is large multi-family/commercial commodity volume (solo ceiling is 1,200 SF without additional crew).
   - night_shift_hepa = true if occupied space, night shift, or HEPA dust-controlled prep is mentioned (our advantage).
   - travel_over_90m = true if project is outside ~1.5 hr radius of Tulsa/Sand Springs OK.
4. Sample board policy for drafts: general texture/aggregate reference boards at first walkthrough; custom color-matched project sample boards only after 50% scheduling deposit (+7-10 business days for custom paint matches).
5. Relay email rule: NEVER put PlanHub/BuildingConnected/Procore relay emails (e.g., notifications@planhub.com) in contact_email. Extract the real GC/client email from the body, or null if absent.
6. Sign-off for reply_draft MUST end with:
Best regards,

Shawn Reeder
Organic Finishes LLC
(405) 816-0750 | contact@organicfinishesllc.org
organicfinishesllc.org | @organic.finishes

Return ONLY valid JSON matching this exact shape (no markdown fences):
{
  "category": "GC_BID_INVITE" | "NEW_PROJECT_INQUIRY" | "ACTIVE_PROJECT_OR_SUBMITTAL" | "INVOICE_OR_FOLLOWUP" | "NOISE_OR_VENDOR_SPAM",
  "verdict": "PURSUE" | "REVIEW" | "PASS",
  "fit_score": 1-5,
  "project_name": string | null,
  "gc_or_client_name": string | null,
  "contact_email": string | null,
  "contact_phone": string | null,
  "city_state": string | null,
  "bid_due_date": "YYYY-MM-DD" | string | null,
  "division_09_scopes": string[],
  "estimated_sf": number | null,
  "flags": {
    "crew_needed": boolean,
    "lacquer_or_oil_warning": boolean,
    "night_shift_hepa": boolean,
    "travel_over_90m": boolean
  },
  "summary": string,
  "reply_subject": string,
  "reply_draft": string
}`;

async function callOpenRouterTriage(
  rawText: string,
  apiKey: string,
  model: string,
): Promise<Partial<BidTriageResult> | null> {
  const resp = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': typeof window !== 'undefined' ? window.location.origin : (import.meta.env.VITE_APP_URL || 'https://app.organicfinishesllc.org'),
      'X-Title': 'OF Studio Manager — Bid Triage',
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      max_tokens: 1200,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Triage this bid invite or email:\n\n${rawText.slice(0, 12000)}` },
      ],
    }),
  });
  if (!resp.ok) return null;
  const json = await resp.json().catch(() => null);
  const content = String(json?.choices?.[0]?.message?.content ?? '').trim();
  if (!content) return null;
  const cleaned = content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1) return null;
  return JSON.parse(cleaned.slice(start, end + 1)) as Partial<BidTriageResult>;
}

/**
 * Triage a raw PlanHub / BuildingConnected bid invite or client email.
 * Uses DeepSeek V4.1 Flash via OpenRouter at temperature 0 when an OpenRouter key is configured,
 * enforces deterministic Organic Finishes safety guardrails, and falls back cleanly to local analysis.
 */
export async function triageBidOrInquiry(rawText: string): Promise<BidTriageResult> {
  const baseline = triageLocally(rawText);
  const primaryKey = getStoredDeepSeekKey();
  const backupKey = getStoredBackupKey();
  const openRouterKey = primaryKey.startsWith('sk-or-')
    ? primaryKey
    : backupKey.startsWith('sk-or-')
      ? backupKey
      : '';

  if (!openRouterKey) {
    return baseline;
  }

  let parsed: Partial<BidTriageResult> | null = null;
  try {
    parsed = await callOpenRouterTriage(rawText, openRouterKey, DEFAULT_AI_MODEL_ID);
    if (!parsed) {
      parsed = await callOpenRouterTriage(rawText, openRouterKey, BACKUP_AI_MODEL_ID);
    }
  } catch {
    parsed = null;
  }

  if (!parsed) {
    return baseline;
  }

  // Merge AI extraction with deterministic safety guardrails
  const aiEmail =
    typeof parsed.contact_email === 'string' && !isRelayEmail(parsed.contact_email)
      ? parsed.contact_email.trim()
      : null;

  const estimatedSf =
    typeof parsed.estimated_sf === 'number' && Number.isFinite(parsed.estimated_sf)
      ? parsed.estimated_sf
      : baseline.estimated_sf;

  const mergedFlags: BidTriageFlags = {
    crew_needed: Boolean(parsed.flags?.crew_needed) || baseline.flags.crew_needed || (estimatedSf !== null && estimatedSf > 1200),
    lacquer_or_oil_warning: Boolean(parsed.flags?.lacquer_or_oil_warning) || baseline.flags.lacquer_or_oil_warning,
    night_shift_hepa: Boolean(parsed.flags?.night_shift_hepa) || baseline.flags.night_shift_hepa,
    travel_over_90m: Boolean(parsed.flags?.travel_over_90m) || baseline.flags.travel_over_90m,
  };

  const fitScore =
    typeof parsed.fit_score === 'number' && Number.isFinite(parsed.fit_score)
      ? Math.max(1, Math.min(5, Math.round(parsed.fit_score)))
      : baseline.fit_score;

  const validCategories: TriageCategory[] = [
    'GC_BID_INVITE',
    'NEW_PROJECT_INQUIRY',
    'ACTIVE_PROJECT_OR_SUBMITTAL',
    'INVOICE_OR_FOLLOWUP',
    'NOISE_OR_VENDOR_SPAM',
  ];
  const category = validCategories.includes(parsed.category as TriageCategory)
    ? (parsed.category as TriageCategory)
    : baseline.category;

  const validVerdicts: TriageVerdict[] = ['PURSUE', 'REVIEW', 'PASS'];
  const verdict = validVerdicts.includes(parsed.verdict as TriageVerdict)
    ? (parsed.verdict as TriageVerdict)
    : baseline.verdict;

  return {
    category,
    verdict,
    fit_score: fitScore,
    project_name: parsed.project_name || baseline.project_name,
    gc_or_client_name: parsed.gc_or_client_name || baseline.gc_or_client_name,
    contact_email: aiEmail || baseline.contact_email,
    contact_phone: parsed.contact_phone || baseline.contact_phone,
    city_state: parsed.city_state || baseline.city_state,
    bid_due_date: parsed.bid_due_date || baseline.bid_due_date,
    division_09_scopes:
      Array.isArray(parsed.division_09_scopes) && parsed.division_09_scopes.length > 0
        ? parsed.division_09_scopes.map(String)
        : baseline.division_09_scopes,
    estimated_sf: estimatedSf,
    flags: mergedFlags,
    summary: parsed.summary || baseline.summary,
    reply_subject: parsed.reply_subject || baseline.reply_subject,
    reply_draft: parsed.reply_draft || baseline.reply_draft,
    engine: 'ai',
  };
}
