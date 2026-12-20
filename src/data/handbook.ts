import type { DiagramId } from '@/components/handbook/HandbookDiagrams';

export type HandbookIconKey =
  | 'dashboard'
  | 'outreach'
  | 'projects'
  | 'visualizer'
  | 'pricebook'
  | 'estimates'
  | 'receipts'
  | 'settings';

export type CalloutTone = 'rule' | 'tip' | 'field';

export interface HandbookCallout {
  tone: CalloutTone;
  title: string;
  body: string;
}

export interface HandbookSection {
  id: string;
  heading: string;
  body: string;
  steps?: string[];
  bullets?: string[];
  callout?: HandbookCallout;
}

export interface HandbookChapter {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  route: string;
  routeLabel: string;
  iconKey: HandbookIconKey;
  tone: 'green' | 'gold';
  diagramId: DiagramId;
  summary: string;
  keywords: string[];
  sections: HandbookSection[];
}

export interface HandbookIndexEntry {
  term: string;
  chapterId: string;
  sectionId?: string;
  note: string;
}

export interface HandbookChangelogEntry {
  date: string;
  version: string;
  summary: string;
  chaptersUpdated: string[];
}

export const HANDBOOK_VERSION = 'v1.22';
export const HANDBOOK_LAST_UPDATED = 'December 20, 2026';

export const HANDBOOK_CHAPTERS: HandbookChapter[] = [
  {
    id: 'studio-overview',
    number: '01',
    title: 'Studio Overview & Setup',
    subtitle: 'How OF Studio Manager fits together — from first outreach to paid invoice',
    route: '/',
    routeLabel: 'Open Dashboard',
    iconKey: 'dashboard',
    tone: 'green',
    diagramId: 'studio-workflow',
    summary:
      'OF Studio Manager is the operating system for Organic Finishes LLC. Everything connects around five pillars: Outreach, Projects, Finish Visualizer, Estimates & Invoices, and Receipts & Tax.',
    keywords: [
      'dashboard',
      'overview',
      'workflow',
      'pwa',
      'brand',
      'navy',
      'settings',
      'minimums',
      'mobile',
      'studio icons',
    ],
    sections: [
      {
        id: 'daily-rhythm',
        heading: 'The 5-Stage Studio Workflow',
        body:
          'Every job follows a clean, predictable path so you never re-type client details or lose site-walk notes.',
        steps: [
          'Find and verify architect, designer, or GC leads in Outreach (/outreach) and send 1-tap Gmail introductions.',
          'Once a prospect replies, manage them as an active Client (/contacts) and open a Project (/projects) for the jobsite.',
          'On the site walk, capture wall photos in the AI Finish Visualizer (/visualizer) and save concepts right to the Project.',
          'Generate an auditable Estimate (/estimates/new) using your 2026–2027 Price Book and Systems Library.',
          'Convert approved estimates into Invoices (/invoices), log job Receipts (/receipts), and review Tax Summary (/reports/tax).',
        ],
      },
      {
        id: 'brand-and-settings',
        heading: 'Brand Identity & Studio Settings',
        body:
          'All client-facing outputs — Estimate PDFs, Invoice PDFs, Visualizer Concept Cards, and Outreach email signatures — share the Organic Finishes Darkest Navy Blue (#1a2332) brand board with Organic Green (#49a33d) and Gold (#d9a441) accents.',
        bullets: [
          'Configure studio minimums, default tax rate, and company profile in Settings (/settings).',
          'Desktop navigation splits into Operations (core daily workflow) and Catalog & Studio (reference & tools).',
          'On mobile PWA, use the bottom bar for Home, Estimates, Invoices, and Contacts, and tap More for Outreach, Finish Visualizer, Projects, Receipts, Price Book, Systems Library, Handbook, and Settings.',
        ],
        callout: {
          tone: 'field',
          title: 'Home Base & Travel Policy (Sand Springs / Tulsa, OK)',
          body: 'Day-commute radius is up to 1.5 hours from Sand Springs / Tulsa (profitable for short 1–2 day runs, up to ~5 days max). Jobs beyond 1.5 hours require hotel + food allowance in the estimate.',
        },
      },
    ],
  },
  {
    id: 'outreach-hub',
    number: '02',
    title: 'Outreach Hub & Lead Pipeline',
    subtitle: 'AI Lead Scout, Live DNS MX Verification, and 1-Tap Gmail Handoff',
    route: '/outreach',
    routeLabel: 'Open Outreach Hub',
    iconKey: 'outreach',
    tone: 'gold',
    diagramId: 'outreach-pipeline',
    summary:
      'Keep cold outreach prospects organized in their own dedicated workspace with live email domain checks, enrichment, and frictionless Gmail compose across Android, iOS, and Desktop.',
    keywords: [
      'outreach',
      'leads',
      'lead scout',
      'verify leads',
      'mx',
      'dns',
      'gmail',
      'instagram',
      'signature',
      'csv',
      'enrich',
      'clipboard',
      'copy to',
      'copy subject',
    ],
    sections: [
      {
        id: 'lead-scout-and-verifier',
        heading: 'Finding & Verifying Clean Leads',
        body:
          'Never waste outreach on dead domains or duplicate entries. Outreach includes both AI Lead Scout playbooks and a 2-tab Verify Leads modal.',
        steps: [
          'Click Lead Scout to run targeted playbooks (custom home builders, interior designers, architects) and use 1-tap Save All Verified Leads with built-in dedupe & junk filtering.',
          'Use Verify Leads → Paste from Gemini / Doc to bulk-paste raw lead tables and verify every domain against live Google DNS MX records.',
          'Use the clickable Leads KPI Strip or Enrich Missing (N) shortcut to fill missing emails with auto-save-as-you-go and an instant Stop button.',
          'Export clean, formula-safe spreadsheets anytime via Export CSV.',
        ],
      },
      {
        id: 'gmail-handoff',
        heading: '1-Tap Gmail Compose & Signature',
        body:
          'Every email-ready lead opens directly into Gmail with your Organic Finishes signature logo and Instagram link ready to go.',
        bullets: [
          'Android uses native Gmail intent targeting com.google.android.gm; iOS uses googlegmail:///co; Desktop opens standard Gmail web compose (view=cm&fs=1&tf=cm).',
          'Use the 1-tap Copy To and Copy Subject buttons if you prefer composing manually or if a long email body approaches URL length limits.',
          'Default Outreach Focus & 3-Touch Cadence: Seamless microcement bathroom walls and waterproof showers (solo specialist, zero grout lines, clean HEPA jobsite), proof links (@organic.finishes + organicfinishesllc.org), no PDF/guide attachments on cold Touch 1, Touch 2 (Day 4 physical sample-board offer), and Touch 3 (Day 10 one-line check-in).',
          'Sent-History & Same-Domain Stagger Guard: OutreachEmailModal displays prior sent dates and warns if another contact sharing the same company domain was already emailed today so you can stagger across different days.',
          'Once a lead replies, tap To Client to convert them in-place (preserving email history and moving them to /contacts), or tap Promote → Estimate to convert and jump straight into a new quote.',
        ],
        callout: {
          tone: 'field',
          title: 'Why Cold Leads Stay Out of Contacts',
          body: 'Cold leads live exclusively in /outreach so your active /contacts list and Estimate client picker stay clutter-free.',
        },
      },
    ],
  },
  {
    id: 'contacts-projects',
    number: '03',
    title: 'Contacts & Project Workspaces',
    subtitle: 'Active Clients, Vendors, and Centralized Jobsite Hubs',
    route: '/projects',
    routeLabel: 'Open Projects',
    iconKey: 'projects',
    tone: 'green',
    diagramId: 'contacts-projects',
    summary:
      'Track active clients and material vendors in Contacts, and organize every jobsite inside a Project Workspace that holds photos, visualizer concepts, estimates, change orders, and invoices.',
    keywords: [
      'contacts',
      'clients',
      'vendors',
      'projects',
      'jobsite',
      'change orders',
      'photos',
      'handoff',
      'projectId',
    ],
    sections: [
      {
        id: 'contacts-directory',
        heading: 'Contacts Directory (Clients, Middlemen & Vendors)',
        body:
          'Contacts (/contacts) focuses on people you actively work with — Homeowners, Interior Designers, Builders/GCs, Commercial accounts, and suppliers.',
        bullets: [
          'Bill-To vs. Middleman: On residential jobs, both the Homeowner and the Designer/Builder are your clients, but the Homeowner is usually the paying Bill-To client while the Designer/Builder acts as the middleman/specifier. Commercial jobs run differently since they draw from budgeted company funds.',
          'Click any contact to open Contact Detail (/contacts/:id) with their linked Projects, Estimates, Invoices, and quick Outreach route if applicable.',
          'When creating an Estimate, the client picker defaults to Active Clients only — flip the "Include Outreach Leads (N)" toggle if you want to quote a warm lead directly.',
        ],
      },
      {
        id: 'project-workspace',
        heading: 'Site-Walk Project Creation & Handoffs',
        body:
          'A Project (/projects/:id) is created the moment you are sent to look at a space for an estimate. If the job does not move forward, simply delete the Project while keeping the Contact on file.',
        steps: [
          'Launch Finish Visualizer directly from a Project so raw site-walk photos and generated concepts save automatically to that job.',
          'Click Create Estimate inside a Project to hand off the projectId and client automatically to /estimates/new.',
          'Log mid-job scope additions under the Change Orders tab so they merge cleanly into the final Invoice (and send any Change Order for formal DocuSign e-signature with 1 tap).',
        ],
      },
      {
        id: 'calendar-and-scriptivox',
        heading: 'Google Calendar Scheduling & Scriptivox Voice/Transcript Notes',
        body:
          'Every Project header now includes 1-tap actions for Google Calendar scheduling and Scriptivox site-walk voice memo / call transcript structuring.',
        bullets: [
          'Voice Laser Takeoff & 2D Architectural Sketch (AMES 60M / BLE-Ready): tap Laser Takeoff from Dashboard, Project Detail, or Estimate Create to snap up to 4 corner photos (with optional AI feature detection), lock ceiling height, add Ceilings (auto-filled from room dimensions or spoken), add/subtract Windows & Doors by voice or 1-tap chips, and view a live to-scale 2D Top-Down Floor Plan + Unfolded Wall Elevations SVG. Export or save the branded Sketch Card PNG directly to Project Photos, save notes to the Project, or push whole-number Net SF Areas into Estimate Create.',
          'Schedule to Calendar: create a 1-hour Site Walk, a Multi-Day Plaster/Cure Job Block (2–3d, 3–5d, or 7–10d waterproof presets), or a Proposal Follow-Up and open it directly in Google Calendar or download an .ics invite.',
          'Voice / Scriptivox Notes: dictate site-walk notes hands-free or paste/upload a Scriptivox transcript (.txt, .srt, .vtt) to extract finish systems, imperial sq ft, substrates, and canonical studio guardrails (>1,200 sq ft crew ceiling, no-lacquer/oil exclusion, 50% deposit sample board policy).',
          'Append structured notes right to the Project record or tap Draft Estimate from Scope to hand off the extracted scope straight to /estimates/new.',
        ],
      },
    ],
  },
  {
    id: 'finish-visualizer',
    number: '04',
    title: 'AI Finish Visualizer',
    subtitle: 'Site-Walk Capture, Organic Finishes Sample Boards & Before/After Concept Cards',
    route: '/visualizer',
    routeLabel: 'Open Finish Visualizer',
    iconKey: 'visualizer',
    tone: 'green',
    diagramId: 'visualizer-flow',
    summary:
      'Help clients picture Biolime, Venetian Marmorino, Limewash, Tadelakt, Microcement, Roman Clay, or Travertino on their actual walls during a site walk.',
    keywords: [
      'visualizer',
      'ai',
      'camera',
      'site walk',
      'sample board',
      'biolime',
      'venetian',
      'marmorino',
      'limewash',
      'tadelakt',
      'microcement',
      'roman clay',
      'travertino',
      'before after',
      'concept card',
      'refine',
    ],
    sections: [
      {
        id: 'site-walk-capture',
        heading: 'Capturing & Styling a Surface',
        body:
          'Open /visualizer on your phone during a walk-through (or from inside any Project) to turn a raw wall photo into a client-ready visual concept.',
        steps: [
          'Snap a photo with your rear camera or upload an existing room image. Tap Save Raw Photo to store the original in the project photo library.',
          'Choose one of the 4 real Organic Finishes sample/work presets (Limestone Plaster Fireplace, Charcoal Venetian Range Hood, Slaked Limewash Board, Metallic Copper-Bronze Board) or upload a Client Inspiration photo.',
          'Tap the craftsmanship finish pills (Biolime, Venetian Marmorino, Limewash, Tadelakt, Microcement, Roman Clay, Travertino) — then pick from 46 factory-approved swatches across Romabio, Meoded, Vasari, and SureCrete.',
          'Designer names a paint color on-site (e.g. "Shoji White" or "Swiss Coffee")? Either ask the AI Assistant for the closest 1–2 stock offerings and tap its Gold Visualize button, or type the paint name right into the Visualizer "Match paint name" box for instant CIELAB undertone & LRV matching.',
          'Use the 1-line Refine box to dial in sheen, warmth, mottling, or color depth without starting over.',
        ],
      },
      {
        id: 'presenting-concepts',
        heading: 'Presentation Mode & Concept Card Export',
        body:
          'Review concepts live with clients using the interactive Before/After drag slider or full-screen Presentation Mode.',
        bullets: [
          'Tap Save Concept to Project to attach the finished visual directly to the Project workspace.',
          'Tap Download Concept Card PNG for a Darkest Navy Blue (#1a2332) branded Before/After image ready to text or email to the client or designer.',
        ],
        callout: {
          tone: 'field',
          title: 'Best Lighting Tip on Site Walks',
          body: 'Shoot walls straight-on in even natural light and avoid heavy harsh shadows — the AI preserves architectural trim, sconces, and fireplace surrounds much more accurately.',
        },
      },
    ],
  },
  {
    id: 'pricing-and-systems',
    number: '05',
    title: 'Services, Systems & 2026–2027 Pricing',
    subtitle: 'Deterministic Client-Side Pricing, 15 Unified Services & 16 Manufacturer Systems',
    route: '/services',
    routeLabel: 'Open Price Book',
    iconKey: 'pricebook',
    tone: 'gold',
    diagramId: 'pricing-engine',
    summary:
      'Every dollar on an estimate is computed deterministically in src/lib/pricing.ts from your 2026–2027 regional Price Book and Systems Library — never guessed by AI.',
    keywords: [
      'pricing',
      'price book',
      'services',
      'systems',
      'systems library',
      'surecrete',
      'meoded',
      'vasari',
      'mineral',
      'rate card',
      'coverage',
      'coats',
      'waste',
      'minimums',
      'emit_scope',
      'deterministic',
    ],
    sections: [
      {
        id: 'deterministic-rule',
        heading: 'The Deterministic Pricing Rule',
        body:
          'OF Studio Manager enforces a strict boundary between AI scope extraction and financial math.',
        bullets: [
          'AI Assistant (ai-chat) runs at temperature 0 and only extracts structured scope (rooms, square footage, services) via the emit_scope tool.',
          'All pricing math runs client-side in src/lib/pricing.ts using your live Price Book and Systems Library.',
          'Labor is a flat rate per SF or per day from Services (profit is built into that rate). Materials pass through using Coverage × Coats × (1 + Waste Factor), plus a fair configurable Material Handling % (default 10%, below standard 20–30%).',
        ],
        callout: {
          tone: 'rule',
          title: 'Studio Rule: Auditable Numbers Only',
          body: 'If you ever update a rate in Price Book (/services) or coverage/cost in Systems Library (/systems), every new estimate immediately reflects that exact math with zero drift.',
        },
      },
      {
        id: 'catalog-structure',
        heading: 'Price Book & Systems Library',
        body:
          'Your 2026–2027 regional catalog is pre-aligned across both tables with duplicate seed protection.',
        bullets: [
          'Price Book (/services): 15 unified services covering lime plaster, Venetian plaster, limewash, tadelakt, microcement, specialty prep, and day-rate studio work.',
          'Systems Library (/systems): Manufacturer systems across SureCrete, Meoded, Romabio (MicroGrip, Classico Limewash, Lime Slurry, Venetian Glaze, Italian Slaked-Lime Plasters, Mineral Shield, Decorative Topcoat Flat), Vasari, and Mineral lines with coverage rates, coat counts, and unit costs.',
          'Job minimums are synced in Settings (/settings) so small accent walls or fireplace jobs never get underbid.',
        ],
      },
    ],
  },
  {
    id: 'estimates-invoices',
    number: '06',
    title: 'Estimates & Invoices',
    subtitle: 'Building Quotes, Branded Navy PDFs, and 1-Click Invoice Conversion',
    route: '/estimates',
    routeLabel: 'Open Estimates',
    iconKey: 'estimates',
    tone: 'green',
    diagramId: 'estimate-invoice',
    summary:
      'Create line-item estimates manually or from AI scope extraction, export polished Darkest Navy branded PDFs, and convert approved quotes straight into Invoices.',
    keywords: [
      'estimates',
      'invoices',
      'pdf',
      'quote',
      'proposal',
      'ai assistant',
      'convert',
      'payment',
      'status',
      'approved',
      'paid',
    ],
    sections: [
      {
        id: 'creating-estimates',
        heading: 'Creating & Sending an Estimate',
        body:
          'Start from /estimates/new, from a Project (auto-links projectId), or by describing the room to the Floating AI Assistant.',
        steps: [
          'Select the Client (and optional Project). Active Clients appear by default; toggle Include Outreach Leads if quoting a prospect.',
          'Add Service lines from your Price Book and pair Material Systems as needed — totals, waste, 10% Material Handling, minimums, and tax calculate live. If a designer insists on a custom SW/BM paint chip, tap Custom Paint Match (+$150) to add the lab fee, +7–10 day drawdown lead time, and signed Sample Board Approval disclaimer.',
          'Pick a Solo Craftsman Duration preset (2.5–3 days for Vent Hoods, 3–5 days for Feature Walls, 7–10 days for Waterproof Finishes) or type a custom timeline — it prints right on the Estimate PDF.',
          'Review the Estimate Detail (/estimates/:id) and export the Darkest Navy Blue (#1a2332) branded PDF to send to the client.',
        ],
      },
      {
        id: 'converting-to-invoices',
        heading: 'Converting Approved Estimates & Change Orders to Invoices',
        body:
          'Once a client approves an estimate, convert it into an Invoice (/invoices) in one click so line items, client info, and project links carry over intact. Approved Change Orders merge into the final Invoice rather than creating separate bills.',
        bullets: [
          'Every Estimate (/proposal/:token) and Invoice (/pay/:token) automatically gets a clean, branded Organic Finishes LLC Client Portal link — copy it for text or click Email to auto-include it in Gmail (no raw Stripe URLs, no client login required).',
          'Clients can review proposals and click Approve Proposal online, or view invoices, download branded PDFs, and click Pay Online Now to launch Stripe Checkout (ACH Bank Transfer or Card).',
          'Create standalone invoices directly from Invoices (/invoices → + New Invoice) without needing an estimate first — ideal for deposits, sample boards, touch-ups, or quick billing.',
          'Track invoice status (Draft, Sent, Paid, Overdue) from /invoices and the main Dashboard KPI cards.',
          'Cleared Stripe ACH and Card payments are recorded automatically via the stripe-webhook edge function into the invoice payment ledger, flipping the invoice to Partial or Paid with zero manual entry.',
          'DocuSign E-Signature: send any Estimate Proposal or Change Order for legally binding e-signature via the docusign-envelopes edge function (with duplicate-prevention transaction IDs, status refresh, and automatic Approved status sync via docusign-webhook). Test your DocuSign connection and copy the Connect 2.0 Webhook URL in Settings (/settings).',
        ],
      },
    ],
  },
  {
    id: 'receipts-tax',
    number: '07',
    title: 'Receipts & Tax Summary',
    subtitle: 'Expense Capture, Job Costing & Year-End Tax Preparation',
    route: '/receipts',
    routeLabel: 'Open Receipts',
    iconKey: 'receipts',
    tone: 'gold',
    diagramId: 'receipts-tax',
    summary:
      'Log material runs, specialty pigments, trowels, and studio expenses in seconds so your Tax Summary stays CPA-ready all year.',
    keywords: [
      'receipts',
      'expenses',
      'tax',
      'tax summary',
      'deductions',
      'schedule c',
      'materials',
      'job costing',
      'reports',
    ],
    sections: [
      {
        id: 'capturing-receipts',
        heading: 'Logging Material & Studio Receipts',
        body:
          'Snap or upload receipts right after a supply run in Receipts (/receipts) before they fade in the truck.',
        steps: [
          'Record vendor, date, total amount, and expense category (Materials, Tools, Fuel, Studio Overhead, etc.).',
          'Link job-specific material purchases to a Project so you can compare actual spend against estimated material cost.',
        ],
      },
      {
        id: 'tax-summary-report',
        heading: 'Reviewing Tax Summary',
        body:
          'Open Tax Summary (/reports/tax) anytime to see paid invoice revenue alongside categorized deductible expenses for the selected tax year.',
        callout: {
          tone: 'tip',
          title: 'Monthly 5-Minute Habit',
          body: 'Reconcile Receipts once a month against your business card statement so April tax prep is a single export instead of a weekend dig.',
        },
      },
    ],
  },
  {
    id: 'quick-reference',
    number: '08',
    title: 'Quick Reference & Living Docs',
    subtitle: 'Troubleshooting, Keyboard Tips & How This Handbook Stays Up to Date',
    route: '/settings',
    routeLabel: 'Open Settings',
    iconKey: 'settings',
    tone: 'gold',
    diagramId: 'quick-reference',
    summary:
      'Quick answers for field troubleshooting — PWA refreshes, Gmail compose fallbacks, and the living-documentation rule that keeps this Handbook current.',
    keywords: [
      'troubleshooting',
      'help',
      'faq',
      'pwa',
      'cache',
      'update',
      'gmail',
      'blocked',
      'handbook',
      'documentation',
      'changelog',
      'agents.md',
    ],
    sections: [
      {
        id: 'field-troubleshooting',
        heading: 'Common Field Fixes',
        body:
          'Fast checks if something behaves unexpectedly on phone or desktop:',
        bullets: [
          'Not seeing a brand-new update on mobile? Close and reopen the PWA (or pull-to-refresh once). skipWaiting + clientsClaim activates fresh builds automatically.',
          'Gmail compose tab looks truncated on a very long outreach draft? Tap Copy To and Copy Subject right inside the Outreach modal and paste into Gmail.',
          'Missing a lead in the Estimate client dropdown? Toggle "Include Outreach Leads" in the picker — cold leads are hidden by default to keep it clean.',
        ],
      },
      {
        id: 'living-handbook-rule',
        heading: 'How This Handbook Stays Updated',
        body:
          'Every time a new feature, route, workflow, or pricing rule is added to OF Studio Manager, the matching chapter and changelog in src/data/handbook.ts are updated in the same commit.',
        callout: {
          tone: 'rule',
          title: 'Zero-Drift Documentation Rule (AGENTS.md)',
          body: 'Documentation updates are built into the repo rules alongside deterministic pricing — whenever we ship something new, this Handbook updates right with it.',
        },
      },
    ],
  },
];

export const HANDBOOK_INDEX_TERMS: HandbookIndexEntry[] = [
  { term: 'AI Assistant (emit_scope)', chapterId: 'pricing-and-systems', sectionId: 'deterministic-rule', note: 'Extracts scope at temperature 0; never computes prices' },
  { term: 'AI Finish Visualizer', chapterId: 'finish-visualizer', sectionId: 'site-walk-capture', note: 'Site-walk photo to branded Before/After Concept Card' },
  { term: 'Before / After Slider', chapterId: 'finish-visualizer', sectionId: 'presenting-concepts', note: 'Interactive client presentation & PNG export' },
  { term: 'Biolime / Venetian / Tadelakt', chapterId: 'finish-visualizer', sectionId: 'site-walk-capture', note: 'Craftsmanship finish system presets in Visualizer' },
  { term: 'Brand Board (#1a2332)', chapterId: 'studio-overview', sectionId: 'brand-and-settings', note: 'Darkest Navy Blue across PDFs, cards, and UI' },
  { term: 'Bill-To vs. Middleman', chapterId: 'contacts-projects', sectionId: 'contacts-directory', note: 'Homeowner pays; Designer/Builder acts as specifier/middleman' },
  { term: 'Change Orders', chapterId: 'contacts-projects', sectionId: 'project-workspace', note: 'Track mid-job additions; merge into final Invoice' },
  { term: 'Contacts vs. Outreach Leads', chapterId: 'contacts-projects', sectionId: 'contacts-directory', note: 'Active clients live in /contacts; cold leads in /outreach' },
  { term: 'Copy To / Copy Subject', chapterId: 'outreach-hub', sectionId: 'gmail-handoff', note: '1-tap clipboard helpers in Outreach email modal' },
  { term: 'Custom Paint Match ($150)', chapterId: 'estimates-invoices', sectionId: 'creating-estimates', note: '1-tap lab fee + 7–10 day drawdown & signed board disclaimer' },
  { term: 'Deterministic Pricing (pricing.ts)', chapterId: 'pricing-and-systems', sectionId: 'deterministic-rule', note: 'Client-side labor + pass-through materials math' },
  { term: 'DNS MX Verification', chapterId: 'outreach-hub', sectionId: 'lead-scout-and-verifier', note: 'Live Google DNS MX checks in Verify Leads' },
  { term: 'Estimates → Invoices', chapterId: 'estimates-invoices', sectionId: 'converting-to-invoices', note: '1-click conversion from approved estimate to invoice' },
  { term: 'Gmail Handoff (Android / iOS / Web)', chapterId: 'outreach-hub', sectionId: 'gmail-handoff', note: 'Native mobile intents & desktop Gmail compose' },
  { term: 'Instagram Email Signature', chapterId: 'outreach-hub', sectionId: 'gmail-handoff', note: 'Organic Finishes logo & Instagram link in outreach emails' },
  { term: 'Lead Scout Playbooks', chapterId: 'outreach-hub', sectionId: 'lead-scout-and-verifier', note: 'Onboard AI lead discovery with dedupe & junk guard' },
  { term: 'Living Documentation Rule', chapterId: 'quick-reference', sectionId: 'living-handbook-rule', note: 'Handbook updates in the same PR as every feature' },
  { term: 'Manufacturer Color Catalog (46 Swatches)', chapterId: 'finish-visualizer', sectionId: 'site-walk-capture', note: 'Romabio, Meoded MC-Series, Vasari A-Series & SureCrete SC Color Packs' },
  { term: 'Material Handling (10%)', chapterId: 'pricing-and-systems', sectionId: 'deterministic-rule', note: 'Fair procurement fee on materials (Settings & EstimateCreate)' },
  { term: 'Minimums (2026–2027)', chapterId: 'pricing-and-systems', sectionId: 'catalog-structure', note: 'Synced job minimums in Settings & Price Book' },
  { term: 'Paint Fan-Deck Matcher (Shoji / Swiss Coffee)', chapterId: 'finish-visualizer', sectionId: 'site-walk-capture', note: 'Undertone + LRV cross-reference & 1-tap AI → Visualizer handoff' },
  { term: 'Price Book (15 Services)', chapterId: 'pricing-and-systems', sectionId: 'catalog-structure', note: 'Flat per-SF and day-rate services in /services' },
  { term: 'Project Handoff (projectId)', chapterId: 'contacts-projects', sectionId: 'project-workspace', note: 'Created at site walk; auto-links project & client' },
  { term: 'PWA Instant Updates', chapterId: 'quick-reference', sectionId: 'field-troubleshooting', note: 'skipWaiting & clientsClaim service-worker refresh' },
  { term: 'Receipts & Job Costing', chapterId: 'receipts-tax', sectionId: 'capturing-receipts', note: 'Snap & categorize receipts linked to projects' },
  { term: 'Romabio Systems (7 Lines)', chapterId: 'pricing-and-systems', sectionId: 'catalog-structure', note: 'MicroGrip, Classico, Slurry, Venetian Glaze, Slaked-Lime, Shield & Topcoat' },
  { term: 'Sample Board Presets', chapterId: 'finish-visualizer', sectionId: 'site-walk-capture', note: '4 real Organic Finishes boards built into Visualizer' },
  { term: 'Solo Duration Estimator', chapterId: 'estimates-invoices', sectionId: 'creating-estimates', note: '2.5–3d hoods, 3–5d walls, 7–10d waterproof printed on PDF' },
  { term: 'Stripe Online Payments (ACH & Card)', chapterId: 'estimates-invoices', sectionId: 'converting-to-invoices', note: 'Generate Bank Only ($5 max) or Bank + Card pay links with auto webhook ledger recording' },
  { term: 'Systems Library', chapterId: 'pricing-and-systems', sectionId: 'catalog-structure', note: 'SureCrete, Meoded, Romabio, Vasari & Mineral coverage/costs' },
  { term: 'Tax Summary (/reports/tax)', chapterId: 'receipts-tax', sectionId: 'tax-summary-report', note: 'Annual revenue vs. deductible expenses report' },
  { term: 'Growth Studio (/growth)', chapterId: 'outreach', sectionId: 'outreach-hub', note: 'IG Posts/Reels/Stories, Nano Banana 3 Visual Studio, Strict-SEO Hostinger Blog, Voice DNA & 100 Outreach photos sharing your Studio OpenRouter key' },
  { term: 'Travel Policy (1.5 hr Radius)', chapterId: 'studio-overview', sectionId: 'brand-and-settings', note: 'Sand Springs / Tulsa base; hotel + food beyond 1.5 hrs' },
];

export const HANDBOOK_CHANGELOG: HandbookChangelogEntry[] = [
  {
    date: '2026-12-20',
    version: 'v1.22',
    summary:
      'Growth Studio Media Sync (102 Assets): synced 2 new microcement assets from Organic Finishes - Outreach/ — the 7-Layer Microcement Shower Wall Assembly architectural infographic and the Seamless Microcement Shower vertical IG Story/Reel card — to the top of New / Root Uploads.',
    chaptersUpdated: ['02'],
  },
  {
    date: '2026-12-19',
    version: 'v1.21',
    summary:
      'Growth Studio Mobile QA Parity: fixed horizontal overflow after post generation on 360px/375px screens by enforcing min-width: 0 containment, overflow-wrap: anywhere on captions/hashtags, responsive mobile surface padding, 16px anti-zoom inputs, 44px touch targets, safe-area bottom clearance, and wrapped header action buttons.',
    chaptersUpdated: ['02'],
  },
  {
    date: '2026-12-19',
    version: 'v1.20',
    summary:
      'Growth Studio 1-Tap Post to Instagram: added Post to Instagram button in SocialStudio that copies Caption + Hashtags to clipboard and opens the native Share Sheet with the selected photo on mobile PWA (or downloads the photo and opens instagram.com on desktop) — zero IG password needed.',
    chaptersUpdated: ['02'],
  },
  {
    date: '2026-12-19',
    version: 'v1.19',
    summary:
      'Canonical Shawn Reeder Voice & Tone DNA: baked Shawn’s plainspoken Tulsa craftsperson voice block (2–5 short sentences, natural contractions, periods over exclamation points, "Have the best day/weekend." sign-off, plain trade wording, and full banned corporate/luxury buzzword list) into Growth Studio Voice DNA (auto-migrated to v2) and OutreachEmailModal instant drafts.',
    chaptersUpdated: ['02'],
  },
  {
    date: '2026-12-19',
    version: 'v1.18',
    summary:
      'Unified Nano Banana 3 Image Engine & Live OpenRouter Model Audit: removed all Seedream and retired Gemini 2.5 model clutter across Finish Visualizer and Growth Studio, standardized all image generation on Nano Banana 3 (google/gemini-nano-banana-3) via OpenRouter, upgraded Growth Studio copy/SEO defaults to live DeepSeek V4.1 Flash / Gemini 3.8 Flash / Gemma 4 31B, and added automatic localStorage migration for retired model IDs.',
    chaptersUpdated: ['02', '04'],
  },
  {
    date: '2026-12-19',
    version: 'v1.17',
    summary:
      'Growth Studio (/growth) Integration: brought IG Posts, IG Reels (+ Reels Launchpad), optional IG Stories, Nano Banana 3 Visual Studio (google/gemini-nano-banana-3), Strict-SEO Hostinger Blog Studio with live SEO/Voice Audit, Shawn’s Voice DNA, and 100 recursively synced Outreach Drive photos (including Bentonville, AR Commission) directly into OF Studio Manager — automatically sharing your saved Studio OpenRouter API key.',
    chaptersUpdated: ['02', '04'],
  },
  {
    date: '2026-12-18',
    version: 'v1.16',
    summary:
      'Lean Outreach Alignment & Supabase RLS Security Audit: aligned OutreachEmailModal defaults to seamless microcement bathroom walls & waterproof showers, 3-touch cadence (Day 0 no-attachment intro with @organic.finishes + organicfinishesllc.org proof links, Day 4 sample-board offer, Day 10 1-line check-in), and same-domain daily stagger warning. Audited and enabled Row-Level Security + owner-only policies on all 6 exposed public tables in Supabase project azqtcyjdqpqsiahplbya.',
    chaptersUpdated: ['02'],
  },
  {
    date: '2026-12-18',
    version: 'v1.15',
    summary:
      '2D Architectural Room Sketch, Corner Photos, Ceiling & Window/Door Controls: upgraded Voice Laser Takeoff with a live deterministic 2D Top-Down Floor Plan + Unfolded Wall Elevations SVG, 1-tap Ceiling auto-add (from room walls or voice), 1-tap Add/Subtract Window & Door controls with distinct architectural door/window cutouts, up to 4 corner reference photos with optional OpenRouter AI feature detection, and branded Sketch Card PNG export directly into Project Photos.',
    chaptersUpdated: ['03'],
  },
  {
    date: '2026-12-18',
    version: 'v1.14',
    summary:
      'Voice-First Laser Takeoff (AMES 60M → Bosch BLE Ready): added hands-free spoken imperial measurement parser (feet/inches, decimal feet, inches-only, deductions, ceiling height lock, multi-room areas, spoken read-back ON by default, >1,200 SF solo guardrail, live material container preview) with 1-tap launch from Dashboard, Project Detail (Save to Project Notes + Push to Estimate), and in-place inside Estimate Create (whole-number rounded Net SF + dimension audit notes).',
    chaptersUpdated: ['03', '06'],
  },
  {
    date: '2026-12-17',
    version: 'v1.13',
    summary:
      'Connected Studio Plugins Pack: added DocuSign E-Signatures on Proposals & Change Orders (docusign-envelopes + HMAC-verified docusign-webhook Edge Functions, SQL migration, duplicate-prevention transactionId, Settings connection tester), Google Calendar 1-tap Site Walk / Multi-Day Job Block / Follow-Up scheduling (+ .ics export) on Projects & Estimates, and Scriptivox Voice Memo / Call Transcript structuring with canonical guardrail detection inside Projects.',
    chaptersUpdated: ['03', '06'],
  },
  {
    date: '2026-12-17',
    version: 'v1.12',
    summary:
      'Added Division 09 Bid & Inquiry Triage inside Outreach Hub (/outreach → Bid Triage): paste PlanHub, BuildingConnected, GC invites, or client inquiries for instant DeepSeek V4.1 Flash / local rules scoring (1–5), relay-email stripping, canonical guardrails (>1,200 SF crew flag, lacquer/oil exclusion, night-shift HEPA advantage, travel >1.5 hr), 1-tap Save to Outreach / Create Bidding Project, and compliant draft-only Gmail replies.',
    chaptersUpdated: ['02'],
  },
  {
    date: '2026-12-13',
    version: 'v1.11',
    summary:
      'Upgrade 1 — Branded Client Proposal (/proposal/:token) & Invoice (/pay/:token) Portal Links: added public_token share links, public client-portal edge function, luxury branded Organic Finishes client views with 1-click Proposal Approval, Download PDF, and on-demand Stripe Pay Online Now, plus automatic clean link inclusion in Gmail drafts and PDFs.',
    chaptersUpdated: ['06'],
  },
  {
    date: '2026-12-13',
    version: 'v1.10',
    summary:
      'Added Direct Standalone Invoice creation (+ New Invoice on /invoices without requiring an estimate) and replaced raw client dropdowns in AI Estimate/Invoice/Scope previews with a searchable, scrollable Clients-only picker (filtering out Outreach Leads by default with an optional opt-in toggle).',
    chaptersUpdated: ['06'],
  },
  {
    date: '2026-12-13',
    version: 'v1.9',
    summary:
      'Added Stripe Online Payments (US Bank Transfer ACH with $5 max fee + optional Card): stripe-checkout and stripe-webhook Supabase Edge Functions, Invoice Detail Pay Link generator with fee preview, automatic Gmail & Invoice PDF link inclusion, public /payment-complete confirmation page, Settings connection checker + webhook URL helper, and automatic ledger recording.',
    chaptersUpdated: ['06'],
  },
  {
    date: '2026-11-29',
    version: 'v1.8',
    summary:
      'Phase 2 Impeccable Craft Polish: unified Dashboard Studio Modules with custom StudioIcons, added Visualizer & Handbook quick launch, enforced tabular-nums on financial figures, converted invoice alert rows to accessible buttons, and hardened BeforeAfterSlider touch-cancel & Escape exit.',
    chaptersUpdated: ['01', '04'],
  },
  {
    date: '2026-11-29',
    version: 'v1.7',
    summary:
      'Phase 1 Impeccable + Brand Ontology Audit fixes: restored Open Sans body typography, enabled viewport-fit=cover & pinch-zoom accessibility, added 16px mobile input anti-zoom rules, safe-area-inset-bottom padding on mobile nav & floating AI button, 44px mobile touch targets, and stacked mobile cards on EstimateDetail.',
    chaptersUpdated: ['01', '06'],
  },
  {
    date: '2026-11-27',
    version: 'v1.6',
    summary:
      'Added Designer Paint Fan-Deck Cross-Reference (31 popular SW/BM/Behr/DE/F&B colors including Swiss Coffee multi-brand trap & Shoji White) with CIELAB perceptual Delta-E matching in Finish Visualizer, plus AI Assistant color consultation with 1-tap Gold "Visualize on Surface" handoff buttons.',
    chaptersUpdated: ['04'],
  },
  {
    date: '2026-11-27',
    version: 'v1.5',
    summary:
      'Expanded Manufacturer Color Catalog to 46 official swatches across all 4 core brands — Meoded (MC-Series), Vasari (2026 A-Series), SureCrete (SC Color Packs), and Romabio — with brand filter pills in Finish Visualizer and automatic TDS palette previews in Systems Library.',
    chaptersUpdated: ['04', '05'],
  },
  {
    date: '2026-11-27',
    version: 'v1.4',
    summary:
      'Launched the Manufacturer Color & Finish Catalog starting with Romabio (12 stock mineral swatches with undertone, LRV, sheen behavior & tint-base limits) in Finish Visualizer & Systems Library, plus the 1-tap $150 Custom Paint Match (SW/BM) guardrail in Estimates.',
    chaptersUpdated: ['04', '05', '06'],
  },
  {
    date: '2026-11-27',
    version: 'v1.3',
    summary:
      'Added 7 Romabio systems (MicroGrip Primer, Classico Limewash, Lime Slurry, Venetian Glaze, Italian Slaked-Lime Plasters, Mineral Shield, Decorative Topcoat Flat) to Systems Library with a dedicated Romabio filter tab.',
    chaptersUpdated: ['05'],
  },
  {
    date: '2026-11-27',
    version: 'v1.2',
    summary:
      'Shipped Solo Craftsman Duration Estimator (2.5–3d, 3–5d, 7–10d presets printed on PDF), configurable Fair Material Handling % (default 10% in Settings & EstimateCreate), and 1-click To Client in-place conversion in Outreach.',
    chaptersUpdated: ['02', '05', '06'],
  },
  {
    date: '2026-11-27',
    version: 'v1.1',
    summary:
      'Codified Organic Finishes LLC operating rules: Sand Springs/Tulsa home base & 1.5-hour travel/hotel policy, Site-Walk Project creation, Bill-To Homeowner vs. Designer/Builder middleman, Commercial vs. Residential, and Change Orders merging into the final Invoice.',
    chaptersUpdated: ['01', '03', '06'],
  },
  {
    date: '2026-11-26',
    version: 'v1.0',
    summary:
      'Launched the in-app OF Studio Manager Handbook (/handbook) with 8 chapters, clean studio blueprint diagrams, instant full-text search, A–Z index, and the zero-drift AGENTS.md update rule.',
    chaptersUpdated: ['01', '02', '03', '04', '05', '06', '07', '08'],
  },
  {
    date: '2026-11-26',
    version: 'baseline',
    summary:
      'Documented Darkest Navy Blue (#1a2332) brand alignment, 12+ custom StudioIcons, projectId estimate handoff, Outreach Gmail + Instagram signature, AI Finish Visualizer, and 2026–2027 regional rate card.',
    chaptersUpdated: ['01', '02', '03', '04', '05', '06'],
  },
];
