import React from 'react';
import { CheckCircle2, Cloud, KeyRound, Sparkles, X } from 'lucide-react';
import type { AppSettings } from '../types/studio';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  driveError: string;
  connectingDrive: boolean;
  onClose: () => void;
  onChangeSettings: (next: AppSettings) => void;
  onConnectDrive: () => void;
  onDisconnectDrive: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  driveError,
  connectingDrive,
  onClose,
  onChangeSettings,
  onConnectDrive,
  onDisconnectDrive,
}) => {
  if (!open) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(10, 15, 24, 0.72)',
        display: 'grid',
        placeItems: 'center',
        zIndex: 100,
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        className="surface"
        style={{ width: '100%', maxWidth: 580, maxHeight: '90vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="output-header" style={{ marginBottom: 14 }}>
          <h2 className="surface-title" style={{ margin: 0 }}>
            Growth Studio — Models &amp; Drive Sync
          </h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {/* AI Engine — OpenRouter Unified */}
        <div className="surface-subtle" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <KeyRound size={16} color="var(--accent)" />
            <strong style={{ fontSize: 14.5 }}>OpenRouter AI Engine (Unified Studio Key)</strong>
          </div>

          <div className="field">
            <label className="field-label">
              OpenRouter API Key
              <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                Auto-synced from Studio Manager
              </span>
            </label>
            <input
              type="password"
              className="input mono"
              value={settings.apiKey}
              onChange={(e) =>
                onChangeSettings({
                  ...settings,
                  aiProvider: 'openrouter',
                  apiKey: e.target.value,
                })
              }
              placeholder="sk-or-v1-..."
            />
          </div>

          <div className="field">
            <label className="field-label">Text &amp; Vision Model (IG Posts, Reels &amp; SEO Blog)</label>
            <select
              className="select mono"
              value={settings.model || 'deepseek/deepseek-v4.1-flash'}
              onChange={(e) =>
                onChangeSettings({
                  ...settings,
                  aiProvider: 'openrouter',
                  model: e.target.value,
                })
              }
            >
              <option value="deepseek/deepseek-v4.1-flash">
                deepseek/deepseek-v4.1-flash (Primary — Fast + Vision)
              </option>
              <option value="google/gemini-3.8-flash">
                google/gemini-3.8-flash (Google Latest Flash + Vision)
              </option>
              <option value="google/gemma-4-31b-it">
                google/gemma-4-31b-it (Studio Backup + Vision)
              </option>
            </select>
          </div>

          <div
            className="output-block"
            style={{
              marginBottom: 0,
              padding: '10px 12px',
              borderColor: 'var(--accent-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12.5,
                  fontWeight: 700,
                }}
              >
                <Sparkles size={13} color="var(--accent)" />
                <span>Image Engine: Nano Banana 3</span>
              </div>
              <div className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                google/gemini-nano-banana-3 (~$0.034/image at 1K)
              </div>
            </div>
            <span className="badge badge-sage">Active</span>
          </div>
        </div>

        {/* Google Drive Live Refresh */}
        <div className="surface-subtle" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Cloud size={16} color="var(--accent)" />
            <strong style={{ fontSize: 14.5 }}>Google Drive Live Folder Refresh (Recursive)</strong>
          </div>
          <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: '0 0 12px' }}>
            Automatically scans <code>04 - Images, Infographics &amp; Video</code>, root uploads, AND any newly created job subfolders (like <code>06 - Bentonville</code>). Use either option below:
          </p>

          <div className="field">
            <label className="field-label">
              Option A: Google Drive API Key (Easiest — No Sign-In Popup)
            </label>
            <input
              type="password"
              className="input mono"
              value={settings.googleApiKey || ''}
              onChange={(e) =>
                onChangeSettings({ ...settings, googleApiKey: e.target.value })
              }
              placeholder="AIza... (works when 04 - Images is shared via link)"
            />
          </div>

          <div className="field">
            <label className="field-label">
              Option B: Google OAuth Web Client ID (Private Folder)
            </label>
            <input
              className="input mono"
              value={settings.googleClientId}
              onChange={(e) =>
                onChangeSettings({ ...settings, googleClientId: e.target.value })
              }
              placeholder="123456789-xxxx.apps.googleusercontent.com"
            />
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              Authorized JavaScript Origin: <code>{window.location.origin}</code>
            </span>
          </div>

          {driveError && (
            <div style={{ fontSize: 12.5, color: 'var(--crimson)', marginBottom: 10 }}>
              {driveError}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {settings.driveConnected ? (
              <>
                <span className="badge badge-sage">
                  <CheckCircle2 size={13} /> Live Drive Synced
                </span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={onConnectDrive}
                  disabled={connectingDrive}
                >
                  {connectingDrive ? 'Refreshing...' : 'Refresh New Photos Now'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={onDisconnectDrive}
                >
                  Disconnect
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onConnectDrive}
                disabled={
                  connectingDrive ||
                  (!settings.googleApiKey?.trim() && !settings.googleClientId.trim())
                }
              >
                {connectingDrive ? 'Syncing Drive...' : 'Sync Drive Folder Now'}
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
