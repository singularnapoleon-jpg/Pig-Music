import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  LogOut,
  ShieldCheck,
  Subtitles,
  X,
} from 'lucide-react';
import { clearUserScopedCaches } from '../lib/apiClient';
import { isTrustedOAuthOrigin } from '../lib/oauthOrigin';
import type { SpotifyAuthStatus } from '../types';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  autoSpectrumEnabled: boolean;
  onToggleAutoSpectrum: () => void;
  disableCaptionsByDefault: boolean;
  onToggleDisableCaptions: () => void;
  historyCount: number;
  onOpenHistory: () => void;
}

export function SettingsModal({
  open,
  onClose,
  autoSpectrumEnabled,
  onToggleAutoSpectrum,
  disableCaptionsByDefault,
  onToggleDisableCaptions,
  historyCount,
  onOpenHistory,
}: SettingsModalProps) {
  const [spAuth, setSpAuth] = useState<SpotifyAuthStatus | null>(null);
  const [spLoading, setSpLoading] = useState(false);
  const [spConnecting, setSpConnecting] = useState(false);
  const [spError, setSpError] = useState<string | null>(null);
  const [copiedUri, setCopiedUri] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const refreshSpotifyStatus = useCallback(async () => {
    setSpLoading(true);
    try {
      const r = await fetch('/api/auth/status', { credentials: 'include' });
      if (!r.ok) {
        setSpAuth({ configured: false, connected: false });
        return;
      }
      const data = (await r.json()) as SpotifyAuthStatus;
      setSpAuth(data);
    } catch {
      setSpAuth({ configured: false, connected: false });
    } finally {
      setSpLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void refreshSpotifyStatus();
  }, [open, refreshSpotifyStatus]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      const payload = event.data as { type?: string; error?: string } | null;
      if (!payload || typeof payload !== 'object') return;
      if (payload.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setSpConnecting(false);
        setSpError(null);
        void refreshSpotifyStatus();
      } else if (payload.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setSpConnecting(false);
        setSpError(payload.error || 'Spotify authorization could not be completed.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      stopPolling();
    };
  }, [refreshSpotifyStatus, stopPolling]);

  const handleConnectSpotify = async () => {
    setSpError(null);
    setSpConnecting(true);
    try {
      const r = await fetch('/api/auth/url', { credentials: 'include' });
      const data = (await r.json()) as { url?: string; error?: string };
      if (!r.ok || !data.url) {
        setSpConnecting(false);
        setSpError(data.error || 'Could not start Spotify sign-in.');
        return;
      }
      const popup = window.open(
        data.url,
        'spotify_oauth',
        'width=520,height=680,menubar=no,toolbar=no,location=yes',
      );
      if (!popup) {
        setSpConnecting(false);
        setSpError('Popup blocked. Please allow popups for this site and try again.');
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setSpConnecting(false);
        void refreshSpotifyStatus();
      }, 500);
    } catch {
      setSpConnecting(false);
      setSpError('Unable to reach server for Spotify sign-in.');
    }
  };

  const handleDisconnectSpotify = async () => {
    setSpError(null);
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'CANTO-App' },
      });
      clearUserScopedCaches();
      setSpAuth((prev) => (prev ? { ...prev, connected: false, user: undefined } : prev));
    } catch {
      setSpError('Failed to disconnect Spotify.');
    }
  };

  const handleCopy = async (uri: string) => {
    try {
      await navigator.clipboard.writeText(uri);
      setCopiedUri(uri);
      window.setTimeout(() => setCopiedUri((prev) => (prev === uri ? null : prev)), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  if (!open) return null;

  const devUri =
    spAuth?.devRedirectUri ||
    'https://ais-dev-l3zncrrl2xptorz4kkazor-895055117878.us-east1.run.app/auth/callback';
  const sharedUri =
    spAuth?.sharedRedirectUri ||
    'https://ais-pre-l3zncrrl2xptorz4kkazor-895055117878.us-east1.run.app/auth/callback';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="glass-drawer flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-white/[0.12] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <div>
            <h2 id="settings-modal-title" className="font-display text-xl font-bold text-[#FBF0F2]">
              Settings
            </h2>
            <p className="text-xs text-[#C2A6AB]">Playback, visualizer, captions & integrations</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#CDB3B8] transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Playback & Visualizer */}
          <section className="space-y-3">
            <h3 className="text-[11px] font-bold tracking-[0.14em] text-[#F28FB0] uppercase">
              Playback & Visualizer
            </h3>

            <div className="flex items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3.5">
              <div className="flex items-start gap-3">
                <AudioLines size={17} className="mt-0.5 shrink-0 text-[#F28FB0]" />
                <div>
                  <p className="text-sm font-semibold text-[#FBF0F2]">
                    Auto-enable Studio Spectrum
                  </p>
                  <p className="mt-0.5 text-xs text-[#C2A6AB]">
                    Automatically show the live frequency spectrum inside the bottom playback bar during music playback.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoSpectrumEnabled}
                onClick={onToggleAutoSpectrum}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                  autoSpectrumEnabled ? 'bg-[#F28FB0]' : 'bg-white/[0.16]'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-[#1A110E] transition-transform ${
                    autoSpectrumEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3.5">
              <div className="flex items-start gap-3">
                <Subtitles size={17} className="mt-0.5 shrink-0 text-[#C3CADB]" />
                <div>
                  <p className="text-sm font-semibold text-[#FBF0F2]">
                    Disable YouTube captions by default
                  </p>
                  <p className="mt-0.5 text-xs text-[#C2A6AB]">
                    Turns off automatic captions/subtitles on embedded videos without affecting SWINESONG Lyrics.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={disableCaptionsByDefault}
                onClick={onToggleDisableCaptions}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                  disableCaptionsByDefault ? 'bg-[#F28FB0]' : 'bg-white/[0.16]'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-[#1A110E] transition-transform ${
                    disableCaptionsByDefault ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </section>

          {/* Listening History shortcut */}
          <section className="space-y-3">
            <h3 className="text-[11px] font-bold tracking-[0.14em] text-[#F28FB0] uppercase">
              Listening History
            </h3>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenHistory();
              }}
              className="flex w-full items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3.5 text-left transition-colors hover:border-[#F28FB0]/35 hover:bg-white/[0.06]"
            >
              <div className="flex items-center gap-3">
                <Clock size={17} className="shrink-0 text-[#F28FB0]" />
                <div>
                  <p className="text-sm font-semibold text-[#FBF0F2]">Open Listening History</p>
                  <p className="text-xs text-[#C2A6AB] tabular-nums">
                    {historyCount} {historyCount === 1 ? 'session' : 'sessions'} saved on this browser
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-[#F28FB0]">View →</span>
            </button>
          </section>

          {/* Spotify Integration */}
          <section className="space-y-3">
            <h3 className="text-[11px] font-bold tracking-[0.14em] text-[#F28FB0] uppercase">
              Spotify Connection
            </h3>
            <div className="space-y-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  {spAuth?.connected && spAuth.user?.avatarUrl ? (
                    <img
                      src={spAuth.user.avatarUrl}
                      alt={spAuth.user.displayName}
                      className="h-9 w-9 shrink-0 rounded-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F28FB0]/14 text-[#F28FB0]">
                      <ShieldCheck size={17} />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#FBF0F2]">
                      {spLoading
                        ? 'Checking status...'
                        : spAuth?.connected
                          ? `Connected as ${spAuth.user?.displayName || 'Spotify Account'}`
                          : spAuth?.configured === false
                            ? 'Spotify credentials not configured'
                            : 'Spotify not connected'}
                    </p>
                    <p className="text-xs text-[#C2A6AB]">
                      {spAuth?.connected
                        ? 'Ready to browse and import playlists.'
                        : 'Link your account via official Spotify OAuth 2.0.'}
                    </p>
                  </div>
                </div>

                {spAuth?.connected ? (
                  <button
                    type="button"
                    onClick={() => void handleDisconnectSpotify()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.14] px-3 text-xs font-medium text-[#F2DFE2] hover:border-white/30 hover:text-white"
                  >
                    <LogOut size={13} />
                    <span>Disconnect</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={spConnecting || spLoading || spAuth?.configured === false}
                    onClick={() => void handleConnectSpotify()}
                    className="soundline-play-btn inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold disabled:opacity-45"
                  >
                    {spConnecting ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <ExternalLink size={13} />
                    )}
                    <span>{spConnecting ? 'Waiting...' : 'Connect'}</span>
                  </button>
                )}
              </div>

              {spError && (
                <p
                  role="alert"
                  className="rounded-lg border border-[#F28FB0]/30 bg-[#F28FB0]/10 px-3 py-2 text-xs text-[#FFE589]"
                >
                  {spError}
                </p>
              )}

              <div className="space-y-2 border-t border-white/[0.08] pt-3 text-[11px] text-[#CDB3B8]">
                <p>
                  If Spotify shows <span className="font-semibold text-[#F7E9EC]">redirect_uri: Not matching configuration</span>, add both exact URLs in your{' '}
                  <a
                    href="https://developer.spotify.com/dashboard"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#FFA6C4] underline hover:text-white"
                  >
                    Spotify Developer Dashboard
                  </a>{' '}
                  under <span className="text-[#F7E9EC]">Settings → Redirect URIs</span> and click Save:
                </p>
                {[
                  { label: 'Development', uri: devUri },
                  { label: 'Shared / Live', uri: sharedUri },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-black/50 px-2.5 py-1.5"
                  >
                    <span className="shrink-0 text-[10px] font-semibold text-[#F0A6BF] uppercase">
                      {row.label}
                    </span>
                    <code className="min-w-0 flex-1 truncate font-mono text-[10px] text-[#F2DFE2]">
                      {row.uri}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopy(row.uri)}
                      className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-[#F28FB0] hover:bg-white/[0.08]"
                    >
                      {copiedUri === row.uri ? <Check size={11} /> : <Copy size={11} />}
                      <span>{copiedUri === row.uri ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
