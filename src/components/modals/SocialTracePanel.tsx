'use client';

import React, { useState, useRef } from 'react';
import {
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Bookmark,
  Upload,
  Link2,
  RotateCcw,
  XCircle,
  Lock,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { TraceObject } from '@/types';
import {
  detectSocialPlatform,
  SocialUrlDetectionResult,
} from '@/lib/connectors/social/platformDetector';
import {
  instagramConnector,
  InstagramAnalyzeResponse,
} from '@/lib/connectors/social/instagramConnector';

interface SocialTracePanelProps {
  initialUrl?: string;
  onTraceCreated?: (trace: TraceObject) => void;
  onClose?: () => void;
}

export function SocialTracePanel({
  initialUrl = '',
  onTraceCreated,
  onClose,
}: SocialTracePanelProps) {
  const [urlInput, setUrlInput] = useState(initialUrl);
  const [detection, setDetection] = useState<SocialUrlDetectionResult | null>(() =>
    initialUrl.trim() ? detectSocialPlatform(initialUrl) : null
  );
  const [isLoading, setIsLoading] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<InstagramAnalyzeResponse | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ kind: 'success' | 'error' | 'warning'; title: string; detail: string } | null>(null);
  const [showConnectInfo, setShowConnectInfo] = useState(false);
  const [showImportForm, setShowImportForm] = useState(false);
  const [savedTrace, setSavedTrace] = useState<TraceObject | null>(null);

  // User-provided metadata import state
  const [importUsername, setImportUsername] = useState('');
  const [importCaption, setImportCaption] = useState('');
  const [importPublishedAt, setImportPublishedAt] = useState('');
  const [importLikes, setImportLikes] = useState('');
  const [importComments, setImportComments] = useState('');
  const [importViews, setImportViews] = useState('');
  const [importHashtags, setImportHashtags] = useState('');

  const abortRef = useRef<AbortController | null>(null);

  const handleUrlChange = (val: string) => {
    setUrlInput(val);
    setAnalysisResult(null);
    setStatusMessage(null);
    setSavedTrace(null);
    if (!val.trim()) {
      setDetection(null);
      return;
    }
    setDetection(detectSocialPlatform(val));
  };

  const isInstagram = detection?.platform === 'instagram';
  const isValidInstagram = Boolean(isInstagram && detection?.valid && detection?.canonicalUrl);

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsLoading(false);
    setStatusMessage({
      kind: 'warning',
      title: 'Cancelled',
      detail: 'Operation cancelled. No changes were saved.',
    });
  };

  const handleAnalyzePost = async () => {
    if (!urlInput.trim()) return;
    if (!isInstagram) {
      setStatusMessage({
        kind: 'warning',
        title: 'CONNECTOR_NOT_IMPLEMENTED',
        detail: detection?.detected
          ? `A dedicated live connector for ${detection.platformLabel} is not yet configured. Switch to official API configuration or save a local bookmark.`
          : 'Enter a valid Instagram post or reel URL.',
      });
      return;
    }
    if (!isValidInstagram) {
      setStatusMessage({
        kind: 'error',
        title: detection?.errorCode || 'INVALID_INSTAGRAM_URL',
        detail: detection?.errorReason || 'Invalid Instagram URL.',
      });
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setStatusMessage(null);

    try {
      const res = await instagramConnector.analyzePost(detection!.canonicalUrl!, controller.signal);
      setAnalysisResult(res);

      if (res.success && res.mode === 'META_OEMBED') {
        const saved = await instagramConnector.saveUrlOnlyObservation(detection!.canonicalUrl!, {
          mode: 'META_OEMBED',
          oembedCaption: res.metadata?.caption,
          oembedHashtags: res.metadata?.hashtags,
        });
        if (saved.success && saved.data?.traceObject) {
          setSavedTrace(saved.data.traceObject);
          onTraceCreated?.(saved.data.traceObject);
        }
        setStatusMessage({
          kind: 'success',
          title: res.status,
          detail: res.notice || 'Partial official Meta oEmbed metadata saved locally.',
        });
      } else {
        setStatusMessage({
          kind: res.status === 'API_CONFIGURATION_REQUIRED' ? 'warning' : 'error',
          title: res.status,
          detail: res.error || 'Could not retrieve metadata from Meta API.',
        });
      }
    } finally {
      setIsLoading(false);
      abortRef.current = null;
    }
  };

  const handleSaveUrlOnly = async () => {
    if (!isValidInstagram || !detection?.canonicalUrl) return;
    setIsLoading(true);
    setStatusMessage(null);
    try {
      const res = await instagramConnector.saveUrlOnlyObservation(detection.canonicalUrl, {
        mode: 'URL_ONLY',
      });
      if (res.success && res.data?.traceObject) {
        setSavedTrace(res.data.traceObject);
        onTraceCreated?.(res.data.traceObject);
        setStatusMessage({
          kind: 'success',
          title: 'URL_ONLY_SAVED',
          detail: 'Saved as a local URL-only observation. No post content or metrics were fetched.',
        });
      } else {
        setStatusMessage({
          kind: res.errorCode === 'PARTIAL_DATA' ? 'warning' : 'error',
          title: res.errorCode || 'FAILED',
          detail: res.error || 'Could not save Instagram URL observation.',
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidInstagram || !detection?.canonicalUrl) return;
    setIsLoading(true);
    setStatusMessage(null);
    try {
      const tags = importHashtags
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => (t.startsWith('#') ? t : `#${t}`));

      const res = await instagramConnector.importUserProvidedMetadata(detection.canonicalUrl, {
        username: importUsername.trim() || undefined,
        caption: importCaption.trim() || undefined,
        publishedAt: importPublishedAt ? new Date(importPublishedAt).toISOString() : undefined,
        likes: importLikes !== '' ? Number(importLikes) : null,
        comments: importComments !== '' ? Number(importComments) : null,
        views: importViews !== '' ? Number(importViews) : null,
        hashtags: tags.length ? tags : undefined,
      });
      if (res.success && res.data?.traceObject) {
        setSavedTrace(res.data.traceObject);
        onTraceCreated?.(res.data.traceObject);
        setShowImportForm(false);
        setStatusMessage({
          kind: 'success',
          title: 'OBSERVATION_IMPORTED',
          detail: 'User-provided Instagram metadata saved as an OBSERVED record in your local vault.',
        });
      } else {
        setStatusMessage({
          kind: 'error',
          title: res.errorCode || 'IMPORT_FAILED',
          detail: res.error || 'Failed to import metadata.',
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* URL Input */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="text-xs font-medium text-zinc-300">
            Social Media Post URL (Instagram, Facebook, YouTube, X, LinkedIn, Reddit)
          </label>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded border text-pink-400 bg-pink-500/10 border-pink-500/20">
            SOCIAL_PLATFORM
          </span>
        </div>
        <input
          type="url"
          value={urlInput}
          onChange={(e) => handleUrlChange(e.target.value)}
          placeholder="https://www.instagram.com/p/SHORTCODE/ or /reel/SHORTCODE/"
          className="w-full bg-zinc-900/90 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-pink-500/60 font-mono"
        />
      </div>

      {/* Automatic Platform Detection Preview */}
      {detection && (
        <div
          className={`rounded-xl border p-4 space-y-2.5 text-xs ${
            detection.isImpersonationAttempt || (!detection.valid && detection.detected)
              ? 'bg-rose-500/5 border-rose-500/30'
              : 'bg-zinc-900/60 border-white/10'
          }`}
        >
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
            <div>
              <div className="text-[10px] text-zinc-500">PLATFORM</div>
              <div className="text-white font-semibold">{detection.platformLabel || 'Unrecognized'}</div>
            </div>
            <div>
              <div className="text-[10px] text-zinc-500">CONTENT TYPE</div>
              <div className="text-cyan-300 font-semibold">{detection.contentType || 'Unknown'}</div>
            </div>
            <div>
              <div className="text-[10px] text-zinc-500">ACCESS</div>
              <div className="text-amber-300 font-semibold">
                {isInstagram ? 'URL-only / Authorized' : 'API Required'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-zinc-500">SHORTCODE / ID</div>
              <div className="text-zinc-200 truncate">{detection.shortcode || 'UNKNOWN'}</div>
            </div>
          </div>

          {detection.canonicalUrl && (
            <div className="text-[11px] font-mono text-zinc-400 break-all pt-1 border-t border-white/5">
              <span className="text-zinc-500">Normalized URL: </span>
              <span className="text-emerald-400">{detection.canonicalUrl}</span>
              {detection.strippedTrackingParams.length > 0 && (
                <span className="ml-2 text-[10px] text-zinc-500">
                  (stripped: {detection.strippedTrackingParams.join(', ')})
                </span>
              )}
            </div>
          )}

          {detection.errorReason && (
            <div className="text-rose-300 flex items-start gap-2 pt-1">
              <XCircle size={14} className="shrink-0 mt-0.5" />
              <span>
                <strong className="font-mono">{detection.errorCode}:</strong> {detection.errorReason}
              </span>
            </div>
          )}

          {isValidInstagram && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-white/5 text-[11px]">
              <div>
                <div className="font-mono text-[10px] text-emerald-400 uppercase mb-1">Available Without Credentials</div>
                <ul className="text-zinc-300 space-y-0.5 list-disc list-inside">
                  <li>URL-only validation &amp; tracking strip</li>
                  <li>Shortcode &amp; Post/Reel classification</li>
                  <li>Local bookmark &amp; timestamped observation</li>
                  <li>Manual metadata &amp; metrics import</li>
                </ul>
              </div>
              <div>
                <div className="font-mono text-[10px] text-amber-400 uppercase mb-1">Required Permissions / Config</div>
                <ul className="text-zinc-400 space-y-0.5 list-disc list-inside">
                  <li>Local URL-only observation (consent)</li>
                  <li>Meta oEmbed API requires <code className="text-zinc-200">meta_oembed_read</code></li>
                  <li>Likes, views, username &amp; thumbnails are NOT returned by oEmbed</li>
                </ul>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          size="sm"
          onClick={handleAnalyzePost}
          disabled={isLoading || !detection?.detected}
          className="gap-1.5"
        >
          {isLoading ? <Loader2 size={13} className="animate-spin" /> : <Link2 size={13} />}
          <span>Analyze Post</span>
        </Button>

        <Button
          variant="secondary"
          size="sm"
          onClick={handleSaveUrlOnly}
          disabled={isLoading || !isValidInstagram}
          className="gap-1.5"
        >
          <Bookmark size={13} />
          <span>Save URL Only</span>
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowImportForm((v) => !v)}
          disabled={isLoading || !isValidInstagram}
          className="gap-1.5"
        >
          <Upload size={13} />
          <span>Import Available Data</span>
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowConnectInfo((v) => !v)}
          className="gap-1.5"
        >
          <Lock size={13} />
          <span>Connect Instagram</span>
        </Button>

        {detection?.canonicalUrl && detection.valid && (
          <a
            href={detection.canonicalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 border border-white/10 text-zinc-200 text-xs hover:text-white"
          >
            <span>Open Original Post</span>
            <ExternalLink size={12} />
          </a>
        )}

        {isLoading && (
          <Button variant="ghost" size="sm" onClick={handleCancel}>
            Cancel
          </Button>
        )}

        {!isLoading && statusMessage?.kind === 'error' && (
          <Button variant="ghost" size="sm" onClick={handleAnalyzePost} className="gap-1">
            <RotateCcw size={12} /> Retry
          </Button>
        )}
      </div>

      {/* Status / Error Banner */}
      {statusMessage && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
            statusMessage.kind === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : statusMessage.kind === 'warning'
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          {statusMessage.kind === 'success' ? (
            <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-400" />
          ) : (
            <AlertTriangle size={15} className="shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <div className="font-mono font-semibold text-[11px]">{statusMessage.title}</div>
            <div>{statusMessage.detail}</div>
            {analysisResult?.setupInstructions && (
              <ol className="list-decimal list-inside pt-1 space-y-0.5 text-[11px] opacity-90">
                {analysisResult.setupInstructions.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}

      {/* Connect Instagram Instructions */}
      {showConnectInfo && (
        <div className="p-4 rounded-xl border border-white/10 bg-zinc-950/70 space-y-2 text-xs text-zinc-300">
          <div className="font-mono text-[11px] text-amber-300">
            API_CONFIGURATION_REQUIRED — Official Meta oEmbed Setup
          </div>
          <ol className="list-decimal list-inside space-y-1 text-[11px]">
            <li>Create a Meta App in Meta for Developers (https://developers.facebook.com/).</li>
            <li>Enable the <code className="text-white">meta_oembed_read</code> feature (replaced legacy oembed_read).</li>
            <li>Add <code className="text-white">META_APP_ACCESS_TOKEN</code> (or <code className="text-white">META_APP_ID</code> &amp; <code className="text-white">META_APP_SECRET</code>) to <code className="text-white">.env.local</code> (server-side only).</li>
            <li>Restart RETRACE. RETRACE never requests Instagram passwords or session cookies.</li>
          </ol>
        </div>
      )}

      {/* Manual Metadata & Engagement Import Form */}
      {showImportForm && isValidInstagram && (
        <form
          onSubmit={handleImportSubmit}
          className="p-4 rounded-xl border border-white/10 bg-zinc-950/70 space-y-3 text-xs"
        >
          <div className="font-mono text-[11px] text-sky-400">
            IMPORT USER-PROVIDED OBSERVATION (Labeled OBSERVED — Never Fabricated)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Public username (optional)"
              value={importUsername}
              onChange={(e) => setImportUsername(e.target.value)}
              className="rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-white"
            />
            <input
              type="datetime-local"
              value={importPublishedAt}
              onChange={(e) => setImportPublishedAt(e.target.value)}
              className="rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-white"
            />
            <input
              type="number"
              min={0}
              placeholder="Likes (if known)"
              value={importLikes}
              onChange={(e) => setImportLikes(e.target.value)}
              className="rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-white"
            />
            <input
              type="number"
              min={0}
              placeholder="Comments (if known)"
              value={importComments}
              onChange={(e) => setImportComments(e.target.value)}
              className="rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-white"
            />
            <input
              type="number"
              min={0}
              placeholder="Views (if known)"
              value={importViews}
              onChange={(e) => setImportViews(e.target.value)}
              className="rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-white"
            />
            <input
              type="text"
              placeholder="Hashtags (e.g. #forensics #osint)"
              value={importHashtags}
              onChange={(e) => setImportHashtags(e.target.value)}
              className="rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-white"
            />
          </div>
          <textarea
            rows={2}
            placeholder="Caption (optional)"
            value={importCaption}
            onChange={(e) => setImportCaption(e.target.value)}
            className="w-full rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-white"
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" type="button" onClick={() => setShowImportForm(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" disabled={isLoading}>
              Save Observation
            </Button>
          </div>
        </form>
      )}

      {savedTrace && onClose && (
        <div className="flex justify-end">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      )}
    </div>
  );
}
