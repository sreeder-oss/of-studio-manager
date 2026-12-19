import React, { useState } from 'react';
import {
  Download,
  Image as ImageIcon,
  Layers,
  Send,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { NANO_BANANA_PRESETS, type VisualPreset } from '../data/brandSeed';
import type { DriveMediaItem } from '../data/driveCatalog';
import { generateVisualWithNanoBanana } from '../services/aiService';
import { fetchDriveImageAsDataUrl } from '../services/driveService';
import type { AppSettings, AspectRatio, VisualAsset } from '../types/studio';

interface VisualStudioProps {
  settings: AppSettings;
  mediaItems: DriveMediaItem[];
  selectedMediaIds: string[];
  onChangeSettings: (next: AppSettings) => void;
  onOpenMediaPicker: () => void;
  onOpenSettings: () => void;
  onAddGeneratedToMedia: (item: DriveMediaItem, goTo?: 'social' | 'blog') => void;
}

async function fetchLocalThumbAsDataUrl(url: string): Promise<string | null> {
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read image'));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export const VisualStudio: React.FC<VisualStudioProps> = ({
  settings,
  mediaItems,
  selectedMediaIds,
  onChangeSettings,
  onOpenMediaPicker,
  onOpenSettings,
  onAddGeneratedToMedia,
}) => {
  const [selectedPreset, setSelectedPreset] = useState<string>(NANO_BANANA_PRESETS[0].id);
  const [prompt, setPrompt] = useState<string>(NANO_BANANA_PRESETS[0].promptTemplate);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(NANO_BANANA_PRESETS[0].aspectRatio);
  const [refineNote, setRefineNote] = useState('');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState<VisualAsset[]>([]);
  const [activeVisual, setActiveVisual] = useState<VisualAsset | null>(null);

  const selectedMedia = mediaItems.filter((m) => selectedMediaIds.includes(m.id) && !m.isVideo);

  const applyPreset = (preset: VisualPreset) => {
    setSelectedPreset(preset.id);
    setPrompt(preset.promptTemplate);
    setAspectRatio(preset.aspectRatio);
  };

  const resolveReferenceImages = async (extraDataUrl?: string): Promise<string[]> => {
    const urls: string[] = [];
    if (extraDataUrl) urls.push(extraDataUrl);

    for (const m of selectedMedia.slice(0, 3)) {
      if (m.localDataUrl) {
        urls.push(m.localDataUrl);
      } else if (m.thumbnailUrl && m.thumbnailUrl.startsWith('/')) {
        const resolved = `${import.meta.env.BASE_URL}${m.thumbnailUrl.slice(1)}`;
        const dataUrl = await fetchLocalThumbAsDataUrl(resolved);
        if (dataUrl) urls.push(dataUrl);
      } else if (settings.driveConnected || settings.googleApiKey.trim()) {
        const dataUrl = await fetchDriveImageAsDataUrl(m.id, {
          accessToken: settings.driveAccessToken || undefined,
          apiKey: settings.googleApiKey.trim() || undefined,
        });
        if (dataUrl) urls.push(dataUrl);
      }
    }
    return urls;
  };

  const handleGenerate = async (isRefine = false) => {
    if (!settings.apiKey.trim()) {
      onOpenSettings();
      return;
    }
    setGenerating(true);
    setError('');
    try {
      const refUrls = await resolveReferenceImages(
        isRefine && activeVisual ? activeVisual.imageDataUrl : undefined
      );
      const effectivePrompt =
        isRefine && refineNote.trim()
          ? `Refine the provided generated image with this adjustment: ${refineNote.trim()}. Keep the Organic Finishes LLC aesthetic and plaster realism intact.`
          : prompt;

      const presetLabel =
        NANO_BANANA_PRESETS.find((p) => p.id === selectedPreset)?.label || 'Custom Visual';

      const asset = await generateVisualWithNanoBanana({
        settings,
        prompt: effectivePrompt,
        aspectRatio,
        referenceDataUrls: refUrls,
        sourceMediaNames: selectedMedia.map((m) => m.title),
        title: isRefine ? `Refined — ${presetLabel}` : presetLabel,
      });

      setActiveVisual(asset);
      setHistory((prev) => [asset, ...prev.slice(0, 11)]);
      if (isRefine) setRefineNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleDownload = (asset: VisualAsset) => {
    const a = document.createElement('a');
    a.href = asset.imageDataUrl;
    a.download = `OF_${asset.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${asset.aspectRatio.replace(':', 'x')}.png`;
    a.click();
  };

  const handlePromoteToMedia = (asset: VisualAsset, goTo?: 'social' | 'blog') => {
    const item: DriveMediaItem = {
      id: `local_${asset.id}`,
      name: `${asset.title}.png`,
      title: asset.title,
      category: 'nano-banana-studio',
      categoryLabel: 'Nano Banana 3 Studio',
      mimeType: 'image/png',
      isVideo: false,
      driveUrl: '',
      localDataUrl: asset.imageDataUrl,
    };
    onAddGeneratedToMedia(item, goTo);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Nano Banana 3 Visual Studio</h1>
          <p className="page-subtitle">
            Clean up job-site clutter, design branded IG Reel covers &amp; carousel title slides, or generate Hostinger blog diagrams directly from your Outreach photos.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            className="select mono"
            style={{ width: 'auto', minWidth: 250, padding: '8px 12px', fontSize: 12.5 }}
            value={settings.imageModel || 'google/gemini-nano-banana-3'}
            onChange={(e) => onChangeSettings({ ...settings, imageModel: e.target.value })}
          >
            {settings.aiProvider === 'openrouter' ? (
              <>
                <option value="google/gemini-nano-banana-3">Nano Banana 3 (Newest — Dec 2026)</option>
                <option value="google/gemini-nano-banana-2.1">Nano Banana 2.1 (Fast Flash)</option>
                <option value="google/gemini-3.1-flash-image">Nano Banana 2 (3.1 Flash Image)</option>
                <option value="google/gemini-3-pro-image">Nano Banana Pro (3 Pro Image)</option>
              </>
            ) : (
              <>
                <option value="gemini-nano-banana-3">gemini-nano-banana-3 (Newest)</option>
                <option value="gemini-nano-banana-2.1">gemini-nano-banana-2.1</option>
                <option value="gemini-3.1-flash-image">gemini-3.1-flash-image</option>
                <option value="gemini-3-pro-image">gemini-3-pro-image</option>
              </>
            )}
          </select>
        </div>
      </div>

      {!settings.apiKey.trim() && (
        <div className="notice-banner">
          <span>
            <strong>Connect your API key to run Nano Banana 3:</strong> Add your OpenRouter or Gemini API key in Settings (~$0.034 per 1K image).
          </span>
          <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
            Open Settings
          </button>
        </div>
      )}

      {/* 4 Craftsman Presets */}
      <div className="two-col-equal" style={{ marginBottom: 20 }}>
        {NANO_BANANA_PRESETS.map((preset) => (
          <div
            key={preset.id}
            className="surface-subtle"
            style={{
              cursor: 'pointer',
              borderColor:
                selectedPreset === preset.id ? 'var(--accent)' : 'var(--border-subtle)',
            }}
            onClick={() => applyPreset(preset)}
          >
            <div className="output-header" style={{ marginBottom: 4 }}>
              <strong style={{ fontSize: 14 }}>{preset.label}</strong>
              <span className="badge badge-accent mono">{preset.aspectRatio}</span>
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: 0 }}>
              {preset.description}
            </p>
          </div>
        ))}
      </div>

      <div className="two-col">
        {/* Left: Controls */}
        <div className="surface">
          <div className="output-header">
            <h2 className="surface-title" style={{ margin: 0 }}>
              1. Reference Photo(s)
            </h2>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenMediaPicker}>
              <ImageIcon size={14} /> Pick Outreach Photo ({mediaItems.length})
            </button>
          </div>

          {selectedMedia.length > 0 ? (
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
              {selectedMedia.slice(0, 3).map((m) => (
                <div
                  key={m.id}
                  className="surface-subtle"
                  style={{ display: 'flex', alignItems: 'center', gap: 9, padding: 8, flex: '1 1 180px' }}
                >
                  {(m.localDataUrl || m.thumbnailUrl) && (
                    <img
                      src={
                        m.localDataUrl ||
                        (m.thumbnailUrl?.startsWith('/')
                          ? `${import.meta.env.BASE_URL}${m.thumbnailUrl.slice(1)}`
                          : m.thumbnailUrl)
                      }
                      alt={m.title}
                      style={{ width: 46, height: 46, borderRadius: 7, objectFit: 'cover', flexShrink: 0 }}
                    />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {m.title}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {m.categoryLabel}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div
              className="surface-subtle"
              style={{ marginBottom: 14, fontSize: 13, color: 'var(--text-secondary)' }}
            >
              Optional — select 1–3 real photos from your Outreach folder (like Bentonville or Fireplaces) so Nano Banana 3 edits or builds directly from your actual work.
            </div>
          )}

          <div className="field">
            <label className="field-label">2. Aspect Ratio</label>
            <div className="segmented">
              {(['4:5', '1:1', '9:16', '16:9'] as AspectRatio[]).map((ar) => (
                <button
                  key={ar}
                  type="button"
                  className={`segmented-btn ${aspectRatio === ar ? 'active' : ''}`}
                  onClick={() => setAspectRatio(ar)}
                  style={{ padding: '6px 12px', fontSize: 12.5 }}
                >
                  {ar}{' '}
                  <span style={{ opacity: 0.75, fontSize: 11 }}>
                    {ar === '4:5'
                      ? 'IG Feed'
                      : ar === '1:1'
                        ? 'Square'
                        : ar === '9:16'
                          ? 'Reel/Story'
                          : 'Blog'}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label className="field-label">3. Creative / Edit Instruction</label>
            <textarea
              className="textarea"
              rows={5}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe what to clean up, edit, or design..."
            />
          </div>

          {error && (
            <div style={{ color: 'var(--crimson)', fontSize: 13, marginBottom: 12 }}>
              {error}
            </div>
          )}

          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', padding: '12px 16px' }}
            onClick={() => void handleGenerate(false)}
            disabled={generating || !prompt.trim()}
          >
            <Sparkles size={16} />
            {generating ? 'Rendering with Nano Banana 3...' : 'Generate Visual'}
          </button>
        </div>

        {/* Right: Preview + Refine + Export */}
        <div className="surface">
          {!activeVisual ? (
            <div style={{ textAlign: 'center', padding: '56px 20px', color: 'var(--text-muted)' }}>
              <Wand2 size={30} style={{ marginBottom: 10, opacity: 0.6 }} />
              <h3 className="surface-title" style={{ color: 'var(--text-primary)' }}>
                Nano Banana 3 Canvas Ready
              </h3>
              <p style={{ fontSize: 13.5, maxWidth: 420, margin: '6px auto 0' }}>
                Choose one of the 4 Organic Finishes presets above, pick a Bentonville or Fireplace reference photo, and hit Generate Visual.
              </p>
            </div>
          ) : (
            <div>
              <div className="output-header" style={{ marginBottom: 12 }}>
                <div>
                  <span className="badge badge-accent mono">{activeVisual.model}</span>{' '}
                  <span className="badge badge-neutral mono">{activeVisual.aspectRatio}</span>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleDownload(activeVisual)}
                  >
                    <Download size={14} /> Download PNG
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handlePromoteToMedia(activeVisual, 'social')}
                  >
                    <Send size={14} /> Use in IG Post/Reel
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handlePromoteToMedia(activeVisual, 'blog')}
                  >
                    <Layers size={14} /> Use in SEO Blog
                  </button>
                </div>
              </div>

              <div
                style={{
                  borderRadius: 12,
                  overflow: 'hidden',
                  border: '1px solid var(--border-strong)',
                  background: '#0f1520',
                  marginBottom: 14,
                }}
              >
                <img
                  src={activeVisual.imageDataUrl}
                  alt={activeVisual.title}
                  style={{ width: '100%', maxHeight: 540, objectFit: 'contain', display: 'block' }}
                />
              </div>

              {/* 1-Line Refine */}
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  value={refineNote}
                  onChange={(e) => setRefineNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && refineNote.trim() && !generating) {
                      e.preventDefault();
                      void handleGenerate(true);
                    }
                  }}
                  placeholder="1-line refine: e.g., make text slightly smaller, warm up the lighting..."
                />
                <button
                  type="button"
                  className="btn btn-ink"
                  onClick={() => void handleGenerate(true)}
                  disabled={generating || !refineNote.trim()}
                >
                  Refine
                </button>
              </div>

              {history.length > 1 && (
                <div style={{ marginTop: 16 }}>
                  <div className="field-label" style={{ marginBottom: 8 }}>
                    Session History ({history.length})
                  </div>
                  <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
                    {history.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveVisual(item)}
                        style={{
                          padding: 0,
                          border:
                            activeVisual.id === item.id
                              ? '2px solid var(--accent)'
                              : '1px solid var(--border-strong)',
                          borderRadius: 8,
                          overflow: 'hidden',
                          width: 64,
                          height: 64,
                          flexShrink: 0,
                          cursor: 'pointer',
                          background: 'transparent',
                        }}
                      >
                        <img
                          src={item.imageDataUrl}
                          alt={item.title}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
