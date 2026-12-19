import { DEFAULT_SETTINGS, DEFAULT_VOICE_PROFILE } from '../data/brandSeed';
import type { AppSettings, BlogDraft, SocialDraft, VoiceProfile } from '../types/studio';

const KEYS = {
  settings: 'of_growth_settings_v1',
  voice: 'of_growth_voice_v2',
  voiceLegacy: 'of_growth_voice_v1',
  usedMedia: 'of_growth_used_media_v1',
  socialDrafts: 'of_growth_social_drafts_v1',
  blogDrafts: 'of_growth_blog_drafts_v1',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

function readArray<T>(key: string, fallback: T[] = []): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function loadSettings(): AppSettings {
  const loaded = readJson(KEYS.settings, DEFAULT_SETTINGS);
  // Auto-migrate retired Gemini 2.5 models that return 404 on OpenRouter
  const model =
    !loaded.model || /gemini-2\.5/i.test(loaded.model)
      ? DEFAULT_SETTINGS.model
      : loaded.model;
  return {
    ...loaded,
    aiProvider: 'openrouter',
    model,
    imageModel: 'google/gemini-nano-banana-3',
  };
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem(KEYS.settings, JSON.stringify(settings));
}

export function loadVoiceProfile(): VoiceProfile {
  try {
    const rawV2 = localStorage.getItem(KEYS.voice);
    if (rawV2) {
      return { ...DEFAULT_VOICE_PROFILE, ...JSON.parse(rawV2) };
    }
    const rawV1 = localStorage.getItem(KEYS.voiceLegacy);
    if (rawV1) {
      const legacy = JSON.parse(rawV1) as Partial<VoiceProfile>;
      const customSamples = (legacy.samples || []).filter((s) => !s.id.startsWith('seed-'));
      return {
        ...DEFAULT_VOICE_PROFILE,
        samples: [...customSamples, ...DEFAULT_VOICE_PROFILE.samples],
      };
    }
  } catch {
    // fall through
  }
  return DEFAULT_VOICE_PROFILE;
}

export function saveVoiceProfile(profile: VoiceProfile): void {
  localStorage.setItem(KEYS.voice, JSON.stringify(profile));
}

export function loadUsedMediaIds(): string[] {
  return readArray<string>(KEYS.usedMedia, []);
}

export function saveUsedMediaIds(ids: string[]): void {
  localStorage.setItem(KEYS.usedMedia, JSON.stringify(Array.from(new Set(ids))));
}

export function loadSocialDrafts(): SocialDraft[] {
  return readArray<SocialDraft>(KEYS.socialDrafts, []);
}

export function saveSocialDrafts(drafts: SocialDraft[]): void {
  localStorage.setItem(KEYS.socialDrafts, JSON.stringify(drafts));
}

export function loadBlogDrafts(): BlogDraft[] {
  return readArray<BlogDraft>(KEYS.blogDrafts, []);
}

export function saveBlogDrafts(drafts: BlogDraft[]): void {
  localStorage.setItem(KEYS.blogDrafts, JSON.stringify(drafts));
}
