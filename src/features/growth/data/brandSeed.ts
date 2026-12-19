import type { AppSettings, SeoTopicIdea, VoiceProfile } from '../types/studio';

export const DEFAULT_SETTINGS: AppSettings = {
  aiProvider: 'openrouter',
  apiKey: '',
  model: 'deepseek/deepseek-v4.1-flash',
  imageModel: 'google/gemini-nano-banana-3',
  googleApiKey: '',
  googleClientId: '',
  driveConnected: false,
  driveAccessToken: '',
};

export interface VisualPreset {
  id: string;
  label: string;
  aspectRatio: '4:5' | '1:1' | '9:16' | '16:9';
  description: string;
  promptTemplate: string;
}

export const NANO_BANANA_PRESETS: VisualPreset[] = [
  {
    id: 'cleanup',
    label: 'Job-Site Clean-Up & Light Balance',
    aspectRatio: '4:5',
    description:
      'Removes ladders, masking tape, buckets, and drop cloths while keeping your real plaster trowel texture 100% authentic.',
    promptTemplate:
      'Edit this real job-site architectural plaster photo: remove construction clutter (ladders, plastic sheeting, tape, tools, buckets) and balance the natural raking daylight so the hand-troweled mineral texture looks crisp and editorial. Keep the exact plaster wall/ceiling finish, architectural lines, and color completely faithful and realistic.',
  },
  {
    id: 'reel_cover',
    label: 'IG Reel Cover Frame (9:16)',
    aspectRatio: '9:16',
    description:
      'Branded vertical Reel cover using your official #1a2332 slate, #49a33d green, and #e8e3d5 cream palette.',
    promptTemplate:
      'Create a clean 9:16 vertical Instagram Reel cover using this real Organic Finishes plaster photo as the main visual. Add a subtle dark slate (#1a2332) bottom gradient scrim with crisp, legible editorial headline text in warm limestone cream (#e8e3d5) and a thin organic green (#49a33d) accent line: "HAND-TROWELED ARCHITECTURAL PLASTER" with smaller subtitle "ORGANIC FINISHES LLC • OKLAHOMA". Clean, high-end architectural aesthetic, zero clutter.',
  },
  {
    id: 'carousel_slide',
    label: 'IG Carousel Title Slide (4:5)',
    aspectRatio: '4:5',
    description:
      'Editorial Slide 1 cover card for educational Instagram carousels.',
    promptTemplate:
      'Design a 4:5 Instagram Carousel Slide 1 cover card featuring this real plaster finish photo in the upper 70% and a refined deep slate (#1a2332) architectural footer bar with warm cream (#e8e3d5) serif headline "3 LAYERS BEHIND A SEAMLESS FINISH" and subtle organic green (#49a33d) swipe indicator "SWIPE →". Minimalist luxury trade craftsmanship look.',
  },
  {
    id: 'blog_diagram',
    label: 'SEO Blog Explainer Graphic (16:9)',
    aspectRatio: '16:9',
    description:
      'Clean architectural cross-section or hero graphic for Hostinger SEO blog posts.',
    promptTemplate:
      'Create a crisp, clean 16:9 architectural technical illustration on a deep slate (#1a2332) background showing a 5-layer seamless waterproof microcement system cutaway: 1. Existing Substrate / Tile, 2. Polymer Bonding Primer, 3. Waterproof Membrane & Fiberglass Mesh, 4. Hand-Troweled Mineral Microcement (2-3mm), 5. Matte 2K Polyurethane Topcoat. Use warm limestone cream (#e8e3d5) crisp labels and organic green (#49a33d) callout lines. Architectural drafting quality.',
  },
];

export const DEFAULT_VOICE_PROFILE: VoiceProfile = {
  ownerName: 'Shawn Reeder',
  businessName: 'Organic Finishes LLC',
  website: 'https://organicfinishesllc.org',
  instagramHandle: '@organic.finishes',
  phone: '405-816-0750',
  email: 'contact@organicfinishesllc.org',
  homeBase: 'Tulsa, OK (OKC, Edmond, Tulsa, Grand Lake)',
  serviceRadius: 'Oklahoma, Texas, Arkansas, Kansas & Missouri',
  toneTraits: [
    'Plainspoken, warm, practical Tulsa craftsperson',
    'Short, clear, polite, easy to read on a phone',
    'Natural contractions (I’m, don’t, we’ll, it’s)',
    'Periods over exclamation points (almost never use "!")',
    'Calm, matter-of-fact on technical issues — never pushy or salesy',
  ],
  signatureVocabulary: [
    'paint and plaster finishes',
    'natural plaster',
    'limewash',
    'waterproof plaster',
    'microcement',
    'hand-troweled',
    'Venetian plaster',
    'Tadelakt',
    'substrate prep',
    'HEPA dust-controlled',
    'sample boards',
    'Have the best day.',
    'Have the best weekend.',
  ],
  bannedPhrases: [
    'circle back',
    'touch base',
    'per our conversation',
    'I hope this email finds you well',
    'moving forward',
    'elevate your space',
    'bespoke',
    'transform',
    'stunning',
    'game-changer',
    'exclusive',
    'Let me know if you need anything else!',
    'unleash',
    'delve',
    'timeless elegance',
    'luxury meets functionality',
    'breathtaking',
    'look no further',
  ],
  writingRules:
    'Write like Shawn Reeder, a plainspoken, warm, practical Tulsa craftsperson and owner of Organic Finishes LLC. Keep messages short, clear, polite, and easy to read on a phone. 2 to 5 short sentences for most emails/replies, 1 to 3 sentences for texts. Get straight to the point, state the next step, and stop. Use natural contractions (I’m, don’t, we’ll, it’s) and favor periods over exclamation points (almost never use "!"). Describe services plainly (paint and plaster finishes, natural plaster, limewash, waterproof plaster, microcement). Own delays honestly ("Sorry for the delay" or "I need a little more time to look at..."). Keep links simple: organicfinishesllc.org and @organic.finishes on IG. No corporate jargon, no luxury buzzwords, no pushy CTAs, fake urgency, generic filler, or heavy bullet walls.',
  samples: [
    {
      id: 'seed-canonical-intro',
      source: 'Shawn — First-Time Intro & Sign-Off',
      text: 'Hello, my name is Shawn Reeder and I am the owner of Organic Finishes LLC, a paint and plaster company here in Tulsa, OK. I specialize in paint and plaster finishes, natural plaster, limewash, waterproof plaster, and microcement. Feel free to give me a call at your convenience and we can talk through the scope. Have the best day. Shawn Reeder, 405-816-0750 — organicfinishesllc.org and @organic.finishes on IG.',
    },
    {
      id: 'seed-canonical-reply',
      source: 'Shawn — Warm Reply / Follow-Up Style',
      text: 'Thanks for the update. I need a little more time to look at the scope so I make sure everything is accurate on prep and waterproofing. Feel free to give me a call at your convenience and we can walk through it. Have the best day. — SR, 405-816-0750',
    },
  ],
  analyzedFingerprint:
    'Plainspoken, warm, practical Tulsa craftsperson. Short sentences, natural contractions, periods instead of exclamation points. Straight to the point, states the next step, and stops. Warm greetings ("Hi [Name],", "Thank you [Name],", "Thanks for the update.") and signature close ("Have the best day." / "Have the best weekend." on Fridays, signed Shawn Reeder or SR, 405-816-0750). Plain craft language with zero corporate jargon or luxury hype.',
};

export const SEED_SEO_TOPICS: SeoTopicIdea[] = [
  {
    id: 'topic-microcement-ok',
    title: 'Microcement Showers vs. Tile in Oklahoma Custom Homes: Cost, Waterproofing & Maintenance',
    primaryKeyword: 'microcement shower Oklahoma',
    secondaryKeywords: [
      'seamless microcement bathroom Tulsa',
      'groutless shower Oklahoma City',
      'waterproof microcement cost',
    ],
    regionScope: 'Oklahoma Local',
    audience: 'Homeowner',
    searchIntent: 'Commercial investigation — homeowners and custom builders comparing grout-free showers to porcelain tile.',
    whyNow: 'High regional demand in Edmond, Nichols Hills, and South Tulsa luxury remodels tired of scrubbing stained grout.',
  },
  {
    id: 'topic-plaster-fireplace-tulsa',
    title: 'Hand-Troweled Limestone & Venetian Plaster Fireplaces: What Oklahoma Builders Need to Know About Substrate Prep',
    primaryKeyword: 'plaster fireplace Tulsa Oklahoma',
    secondaryKeywords: [
      'Venetian plaster range hood OKC',
      'lime plaster fireplace surround',
      'custom plaster fireplace prep',
    ],
    regionScope: 'Oklahoma Local',
    audience: 'Designer / Architect',
    searchIntent: 'Informational + local service intent from custom builders & designers specifying monolithic fireplaces.',
    whyNow: 'Plaster fireplaces and sculpted range hoods are the #1 requested focal point across Tulsa and OKC luxury builds.',
  },
  {
    id: 'topic-tadelakt-wet-rooms',
    title: 'Tadelakt vs. Microcement for Wet Rooms: Choosing the Right Waterproof Mineral Finish',
    primaryKeyword: 'Tadelakt vs microcement shower',
    secondaryKeywords: [
      'Moroccan lime plaster shower',
      'waterproof lime plaster applicator',
      'organic modern bathroom finishes',
    ],
    regionScope: 'National & Beyond',
    audience: 'Designer / Architect',
    searchIntent: 'High-volume national search query by designers comparing traditional soap-burnished Tadelakt to polymer microcement.',
    whyNow: 'Strong evergreen + rising organic-modern wellness architecture search traffic nationwide.',
  },
  {
    id: 'topic-commercial-microcement-5state',
    title: 'Zero-Demolition Commercial Microcement Over Existing Tile for Retail & Hospitality Spaces (OK, TX, AR, KS, MO)',
    primaryKeyword: 'commercial microcement flooring contractor',
    secondaryKeywords: [
      'microcement over existing tile retail',
      'HEPA dust-free commercial renovation',
      'Division 09 specialty plaster contractor',
    ],
    regionScope: '5-State Regional',
    audience: 'Commercial GC',
    searchIntent: 'B2B vendor search by commercial GCs, restaurant groups, and boutique retail managers needing fast off-hours turnarounds.',
    whyNow: 'Directly targets your 5-state commercial mobilization capability and HEPA off-hours advantage.',
  },
  {
    id: 'topic-limewash-vs-roman-clay',
    title: 'Slaked Limewash vs. Roman Clay vs. Burnished Marmorino: How to Pick the Right Wall Finish',
    primaryKeyword: 'limewash vs Venetian plaster',
    secondaryKeywords: [
      'slaked lime paint Oklahoma',
      'Marmorino plaster walls',
      'zero VOC mineral wall finish',
    ],
    regionScope: 'National & Beyond',
    audience: 'Homeowner',
    searchIntent: 'Top-of-funnel educational search comparing mineral wall finishes by sheen, movement, durability, and price.',
    whyNow: 'Captures both local Oklahoma searches and national traffic looking for real applicator advice (not DIY paint blogs).',
  },
];

export interface ReelsPlaybook {
  id: string;
  title: string;
  length: string;
  filmEffort: 'Zero filming (use Drive photos)' | '15-sec phone clip on site' | '30-sec shop/sample board';
  hookExample: string;
  whyItWorksOnIG: string;
  recommendedCategory: string;
}

export const REELS_STARTER_PLAYBOOKS: ReelsPlaybook[] = [
  {
    id: 'reels-photo-breakdown',
    title: '3-Photo Detail → Process → Wide Reveal Reel',
    length: '15–22 sec',
    filmEffort: 'Zero filming (use Drive photos)',
    hookExample: 'Everyone asks how we get a seamless fireplace with zero paint lines — here are the 3 layers.',
    whyItWorksOnIG:
      'Instagram Reels rewards quick 2–3 second visual cuts + a clear spoken explanation. Build this today from 3 existing Drive photos right inside the IG Reels editor.',
    recommendedCategory: 'fireplaces',
  },
  {
    id: 'reels-trowel-asmr',
    title: 'Real Trowel Pass + 1-Line Craft Fact',
    length: '12–18 sec',
    filmEffort: '15-sec phone clip on site',
    hookExample: 'Listen to the burnish pass — that steel trowel is what closes the pores in real lime plaster.',
    whyItWorksOnIG:
      'Satisfying trowel audio + authentic craftsmanship gets huge replay and save rates in the IG Reels tab without needing to talk on camera.',
    recommendedCategory: 'fieldwork',
  },
  {
    id: 'reels-sample-raking-light',
    title: 'Tilt a Sample Board in Natural Light',
    length: '15–25 sec',
    filmEffort: '30-sec shop/sample board',
    hookExample: 'Why flat paint never looks like real Marmorino — watch what happens when daylight hits it.',
    whyItWorksOnIG:
      'Shoot in your shop in 60 seconds. Tulsa & OKC interior designers save and share sample-board Reels directly to client mood boards.',
    recommendedCategory: 'samples',
  },
  {
    id: 'reels-myth-buster',
    title: 'Quick Trade Myth-Buster (Microcement / Grout / Prep)',
    length: '20–30 sec',
    filmEffort: 'Zero filming (use Drive photos)',
    hookExample: 'No, you do not have to jackhammer your old tile to get a seamless concrete-look shower.',
    whyItWorksOnIG:
      'Answering one real client question triggers comments and DMs from homeowners and custom builders actively planning a remodel.',
    recommendedCategory: 'walls',
  },
];
