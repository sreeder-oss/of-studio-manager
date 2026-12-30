import {
  getStoredBackupKey,
  getStoredDeepSeekKey,
  getStoredVisualizerKey,
} from '@/lib/aiModels';

export interface RoomPhotoScanResult {
  roomType: string;
  suggestedWalls: string[];
  detectedOpenings: string[];
  substrateNotes: string;
  ceilingNote: string;
}

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

function resolveOpenRouterKey(): string {
  const candidates = [getStoredBackupKey(), getStoredDeepSeekKey(), getStoredVisualizerKey()];
  for (const k of candidates) {
    const cleaned = (k || '').replace(/^Bearer\s+/i, '').trim();
    if (cleaned.startsWith('sk-or-')) return cleaned;
  }
  return '';
}

/** Resize a corner photo to max 960px JPEG data URL for fast, low-cost vision scanning. */
export async function fileToCompactDataUrl(file: File, maxDim = 960): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read photo'));
      el.src = objectUrl;
    });
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Optionally scan 1–4 corner site-walk photos via OpenRouter vision to identify
 * wall names, visible doors/windows/vanities/niches, and substrate notes.
 * Never invents measurements — measurements always come from the AMES 60M laser.
 */
export async function scanCornerPhotosForFeatures(
  photoDataUrls: string[],
): Promise<RoomPhotoScanResult> {
  if (photoDataUrls.length === 0) {
    throw new Error('Add at least one corner photo first.');
  }
  const apiKey = resolveOpenRouterKey();
  if (!apiKey) {
    throw new Error(
      'Add an OpenRouter key (sk-or-...) in Settings to enable AI photo feature detection. Your 2D Sketch & Voice Laser Takeoff still work 100% without it.',
    );
  }

  const content: Array<Record<string, unknown>> = [
    {
      type: 'text',
      text: `You are assisting an architectural plaster & mineral finish craftsman (Organic Finishes LLC) on a site walk.
Inspect these corner photos of a room and return STRICT JSON ONLY (no markdown fences) with this schema:
{
  "roomType": "Short room name (e.g. Master Bathroom, Powder Room, Fireplace Living Room)",
  "suggestedWalls": ["Up to 4 short wall labels going around the room, e.g. Vanity Wall, Shower Wall, Window Wall, Entry Door Wall"],
  "detectedOpenings": ["Short list of visible openings/fixtures to deduct or note, e.g. Entry Door, Window, Vanity & Mirror, Shower Niche"],
  "substrateNotes": "1-sentence observation of visible substrates (drywall, tile, wet-area waterproofing, texture)",
  "ceilingNote": "Short ceiling description (e.g. Flat drywall ceiling, Vaulted ceiling, Shower soffit)"
}
Do NOT guess numeric square footage or dimensions — the craftsman measures exact dimensions with a laser.`,
    },
    ...photoDataUrls.slice(0, 4).map((url) => ({
      type: 'image_url',
      image_url: { url },
    })),
  ];

  const resp = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': typeof window !== 'undefined' ? window.location.origin : (import.meta.env.VITE_APP_URL || 'https://app.organicfinishesllc.org'),
      'X-Title': 'OF Studio Manager',
    },
    body: JSON.stringify({
      model: 'google/gemma-4-31b-it',
      temperature: 0,
      max_tokens: 450,
      messages: [{ role: 'user', content }],
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Photo scan failed (${resp.status}): ${errText.slice(0, 140) || 'check OpenRouter key'}`);
  }

  const data = await resp.json();
  const raw = String(data?.choices?.[0]?.message?.content ?? '').trim();
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error('Could not parse feature list from photo scan');
  }

  const parsed = JSON.parse(jsonMatch[0]) as Partial<RoomPhotoScanResult>;
  return {
    roomType: String(parsed.roomType || 'Room'),
    suggestedWalls: Array.isArray(parsed.suggestedWalls)
      ? parsed.suggestedWalls.map((s) => String(s)).filter(Boolean).slice(0, 4)
      : [],
    detectedOpenings: Array.isArray(parsed.detectedOpenings)
      ? parsed.detectedOpenings.map((s) => String(s)).filter(Boolean).slice(0, 8)
      : [],
    substrateNotes: String(parsed.substrateNotes || 'Inspect substrate for Level 4 drywall baseline.'),
    ceilingNote: String(parsed.ceilingNote || 'Standard flat ceiling'),
  };
}
