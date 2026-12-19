import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FileText,
  FolderOpen,
  Mic,
  Settings,
  Wand2,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { getVisualizerOpenRouterKey } from '@/lib/finishVisualizer';
import { setStoredVisualizerKey } from '@/lib/aiModels';
import { SEED_DRIVE_MEDIA, type DriveMediaItem } from '@/features/growth/data/driveCatalog';
import { BlogStudio } from '@/features/growth/components/BlogStudio';
import { MediaBrowser } from '@/features/growth/components/MediaBrowser';
import { SettingsModal } from '@/features/growth/components/SettingsModal';
import { SocialStudio } from '@/features/growth/components/SocialStudio';
import { VisualStudio } from '@/features/growth/components/VisualStudio';
import { VoiceStudio } from '@/features/growth/components/VoiceStudio';
import { fetchLiveDriveMedia, requestDriveAccessToken } from '@/features/growth/services/driveService';
import {
  loadBlogDrafts,
  loadSettings,
  loadSocialDrafts,
  loadUsedMediaIds,
  loadVoiceProfile,
  saveBlogDrafts,
  saveSettings,
  saveSocialDrafts,
  saveUsedMediaIds,
  saveVoiceProfile,
} from '@/features/growth/services/storage';
import type {
  AppSettings,
  BlogDraft,
  SocialDraft,
  VoiceProfile,
} from '@/features/growth/types/studio';
import '@/features/growth/growth.css';

type GrowthTab = 'social' | 'visuals' | 'blog' | 'media' | 'voice';

function readStudioOpenRouterKeySafe(): string {
  try {
    return getVisualizerOpenRouterKey();
  } catch {
    return '';
  }
}

const GrowthStudio: React.FC = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<GrowthTab>('social');
  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved = loadSettings();
    const studioKey = readStudioOpenRouterKeySafe();
    if (!saved.apiKey && studioKey) {
      return { ...saved, aiProvider: 'openrouter', apiKey: studioKey };
    }
    return saved;
  });
  const [usingStudioKey, setUsingStudioKey] = useState<boolean>(() =>
    Boolean(readStudioOpenRouterKeySafe())
  );

  const [voice, setVoice] = useState<VoiceProfile>(() => loadVoiceProfile());
  const [mediaItems, setMediaItems] = useState<DriveMediaItem[]>(SEED_DRIVE_MEDIA);
  const [selectedMediaIds, setSelectedMediaIds] = useState<string[]>(
    [SEED_DRIVE_MEDIA[0]?.id || ''].filter(Boolean)
  );
  const [usedMediaIds, setUsedMediaIds] = useState<string[]>(() => loadUsedMediaIds());
  const [socialDrafts, setSocialDrafts] = useState<SocialDraft[]>(() => loadSocialDrafts());
  const [blogDrafts, setBlogDrafts] = useState<BlogDraft[]>(() => loadBlogDrafts());

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [syncingDrive, setSyncingDrive] = useState(false);
  const [driveError, setDriveError] = useState('');
  const [driveToast, setDriveToast] = useState('');

  // Auto-hydrate Shawn's saved OpenRouter key from OF Studio Manager / Supabase account
  useEffect(() => {
    const localKey = readStudioOpenRouterKeySafe();
    if (localKey) {
      setUsingStudioKey(true);
      setSettings((prev) =>
        prev.apiKey ? prev : { ...prev, aiProvider: 'openrouter', apiKey: localKey }
      );
      return;
    }

    if (user) {
      void supabase.auth.getUser().then(({ data: { user: freshUser } }) => {
        const meta = freshUser?.user_metadata as Record<string, unknown> | undefined;
        if (typeof meta?.visualizer_api_key === 'string' && meta.visualizer_api_key.trim()) {
          const syncedKey = meta.visualizer_api_key.trim();
          setStoredVisualizerKey(syncedKey);
          setUsingStudioKey(true);
          setSettings((prev) =>
            prev.apiKey ? prev : { ...prev, aiProvider: 'openrouter', apiKey: syncedKey }
          );
        }
      });
    }
  }, [user]);

  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => saveVoiceProfile(voice), [voice]);
  useEffect(() => saveUsedMediaIds(usedMediaIds), [usedMediaIds]);
  useEffect(() => saveSocialDrafts(socialDrafts), [socialDrafts]);
  useEffect(() => saveBlogDrafts(blogDrafts), [blogDrafts]);

  const handleToggleMediaSelect = (id: string) => {
    setSelectedMediaIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectByCategory = (category: string) => {
    const usedSet = new Set(usedMediaIds);
    const candidates = mediaItems.filter(
      (m) => m.category.includes(category) || m.categoryLabel.toLowerCase().includes(category)
    );
    const fresh = candidates.filter((m) => !usedSet.has(m.id));
    const pool = fresh.length > 0 ? fresh : candidates;
    if (pool.length > 0) {
      setSelectedMediaIds([pool[0].id]);
    }
  };

  const handleConnectDrive = async () => {
    const apiKey = settings.googleApiKey?.trim() || '';
    const clientId = settings.googleClientId?.trim() || '';

    if (!apiKey && !clientId) {
      setSettingsOpen(true);
      setDriveError(
        'Add a Google Drive API Key (Option A — easiest) or Google OAuth Client ID (Option B) below to pull newly added Drive photos live.'
      );
      return;
    }

    setSyncingDrive(true);
    setDriveError('');
    setDriveToast('');

    try {
      let liveItems: DriveMediaItem[] = [];
      let nextToken = settings.driveAccessToken;

      if (apiKey) {
        liveItems = await fetchLiveDriveMedia({ apiKey });
      } else {
        nextToken = await requestDriveAccessToken(clientId);
        liveItems = await fetchLiveDriveMedia({ accessToken: nextToken });
      }

      setSettings((prev) => ({
        ...prev,
        driveConnected: true,
        driveAccessToken: nextToken,
      }));

      if (liveItems.length > 0) {
        const bundledMap = new Map(
          SEED_DRIVE_MEDIA.filter((m) => m.thumbnailUrl).map((m) => [m.id, m.thumbnailUrl!])
        );
        const merged = liveItems.map((item) => ({
          ...item,
          thumbnailUrl: item.thumbnailUrl || bundledMap.get(item.id),
        }));

        setMediaItems((prev) => {
          const localUploads = prev.filter((m) => m.id.startsWith('local_'));
          return [...localUploads, ...merged];
        });
        setDriveToast(`Refreshed ${merged.length} files directly from Google Drive!`);
        setTimeout(() => setDriveToast(''), 4500);
      }
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Google Drive sync failed.');
      setSettingsOpen(true);
    } finally {
      setSyncingDrive(false);
    }
  };

  const handleDisconnectDrive = () => {
    setSettings((prev) => ({
      ...prev,
      driveConnected: false,
      driveAccessToken: '',
    }));
  };

  const handleSaveSocialDraft = (draft: SocialDraft) => {
    setSocialDrafts((prev) => [draft, ...prev.filter((d) => d.id !== draft.id)]);
  };

  const handleMarkSocialPosted = (draftId: string, mediaIds: string[]) => {
    setSocialDrafts((prev) =>
      prev.map((d) => (d.id === draftId ? { ...d, status: 'posted' } : d))
    );
    if (mediaIds.length > 0) {
      setUsedMediaIds((prev) => Array.from(new Set([...prev, ...mediaIds])));
    }
  };

  const handleSaveBlog = (blog: BlogDraft) => {
    setBlogDrafts((prev) => [blog, ...prev.filter((b) => b.id !== blog.id)]);
  };

  const handleSaveVoiceExample = (text: string, source: string) => {
    setVoice((prev) => ({
      ...prev,
      samples: [{ id: `sample_${Date.now()}`, source, text }, ...prev.samples],
    }));
  };

  const handleAddGeneratedVisual = (item: DriveMediaItem, goTo?: 'social' | 'blog') => {
    setMediaItems((prev) => [item, ...prev]);
    setSelectedMediaIds([item.id]);
    if (goTo) setActiveTab(goTo);
  };

  const tabs: Array<{ id: GrowthTab; label: string; icon: typeof Camera; badge?: string }> = [
    { id: 'social', label: 'IG Posts & Reels', icon: Camera },
    { id: 'visuals', label: 'Nano Banana 3', icon: Wand2, badge: 'NEW' },
    { id: 'blog', label: 'SEO Blog', icon: FileText },
    { id: 'media', label: 'Outreach Media', icon: FolderOpen, badge: `${mediaItems.length}` },
    { id: 'voice', label: 'Voice DNA', icon: Mic },
  ];

  return (
    <div className="of-growth-root">
      {/* Unified Studio Sub-Navigation Bar */}
      <div
        className="surface"
        style={{
          padding: '12px 16px',
          marginBottom: 20,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div className="segmented">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                className={`segmented-btn ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <Icon size={15} />
                <span>{tab.label}</span>
                {tab.badge && (
                  <span
                    className="mono"
                    style={{
                      fontSize: 10,
                      padding: '1px 6px',
                      borderRadius: 999,
                      background:
                        activeTab === tab.id ? 'rgba(0,0,0,0.22)' : 'rgba(232,227,213,0.1)',
                    }}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {settings.apiKey ? (
            <span className="badge badge-sage">
              <CheckCircle2 size={13} />
              {usingStudioKey ? 'Studio OpenRouter Key Synced' : 'Live AI + NB3 Ready'}
            </span>
          ) : (
            <span className="badge badge-amber">Preview Mode (Add Key)</span>
          )}

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setSettingsOpen(true)}
          >
            <Settings size={14} /> Drive &amp; Models
          </button>
        </div>
      </div>

      {driveToast && (
        <div
          className="notice-banner"
          style={{
            background: 'var(--sage-soft)',
            borderColor: 'var(--accent-border)',
            color: '#84d68c',
          }}
        >
          <strong>{driveToast}</strong>
        </div>
      )}

      {activeTab === 'social' && (
        <SocialStudio
          settings={settings}
          voice={voice}
          mediaItems={mediaItems}
          selectedMediaIds={selectedMediaIds}
          usedMediaIds={usedMediaIds}
          savedDrafts={socialDrafts}
          onSaveDraft={handleSaveSocialDraft}
          onDeleteDraft={(id) =>
            setSocialDrafts((prev) => prev.filter((d) => d.id !== id))
          }
          onMarkPosted={handleMarkSocialPosted}
          onOpenMediaPicker={() => setActiveTab('media')}
          onSelectMediaByCategory={handleSelectByCategory}
          onSaveVoiceExample={handleSaveVoiceExample}
        />
      )}

      {activeTab === 'visuals' && (
        <VisualStudio
          settings={settings}
          mediaItems={mediaItems}
          selectedMediaIds={selectedMediaIds}
          onChangeSettings={setSettings}
          onOpenMediaPicker={() => setActiveTab('media')}
          onOpenSettings={() => setSettingsOpen(true)}
          onAddGeneratedToMedia={handleAddGeneratedVisual}
        />
      )}

      {activeTab === 'blog' && (
        <BlogStudio
          settings={settings}
          voice={voice}
          mediaItems={mediaItems}
          selectedMediaIds={selectedMediaIds}
          savedBlogs={blogDrafts}
          onSaveBlog={handleSaveBlog}
          onDeleteBlog={(id) =>
            setBlogDrafts((prev) => prev.filter((b) => b.id !== id))
          }
          onOpenMediaPicker={() => setActiveTab('media')}
        />
      )}

      {activeTab === 'media' && (
        <div>
          <div className="page-header">
            <div>
              <h1 className="page-title">OF Outreach Media Library</h1>
              <p className="page-subtitle">
                Loaded recursively from your <code>04 - Images, Infographics &amp; Video</code> folder — including <code>Bentonville, AR Commission</code> and new root uploads.
              </p>
            </div>
          </div>
          <MediaBrowser
            mediaItems={mediaItems}
            selectedIds={selectedMediaIds}
            usedIds={usedMediaIds}
            driveConnected={settings.driveConnected}
            syncingDrive={syncingDrive}
            onToggleSelect={handleToggleMediaSelect}
            onClearSelection={() => setSelectedMediaIds([])}
            onMarkUsed={(ids) =>
              setUsedMediaIds((prev) => Array.from(new Set([...prev, ...ids])))
            }
            onMarkFresh={(ids) =>
              setUsedMediaIds((prev) => prev.filter((id) => !ids.includes(id)))
            }
            onSyncDrive={() => void handleConnectDrive()}
            onAddLocalMedia={(item) => setMediaItems((prev) => [item, ...prev])}
            onSendToSocial={() => setActiveTab('social')}
            onSendToVisuals={() => setActiveTab('visuals')}
            onSendToBlog={() => setActiveTab('blog')}
          />
        </div>
      )}

      {activeTab === 'voice' && (
        <VoiceStudio voice={voice} settings={settings} onChangeVoice={setVoice} />
      )}

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        driveError={driveError}
        connectingDrive={syncingDrive}
        onClose={() => setSettingsOpen(false)}
        onChangeSettings={setSettings}
        onConnectDrive={() => void handleConnectDrive()}
        onDisconnectDrive={handleDisconnectDrive}
      />
    </div>
  );
};

export default GrowthStudio;
