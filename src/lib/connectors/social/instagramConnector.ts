/**
 * RETRACE Dedicated Instagram Connector
 *
 * Implements the TraceConnector contract for Instagram post/reel/IGTV URLs.
 * - Registered in `connectorRegistry` as `'instagram_public'` so Instagram URLs
 *   NEVER fall through to the generic Public Web fetcher.
 * - Free URL-only analysis works with ZERO API credentials.
 * - Official Meta oEmbed v22.0 runs strictly server-side via `/api/instagram`
 *   when `META_APP_ACCESS_TOKEN` (or `META_APP_ID` + `META_APP_SECRET`) is set.
 * - Supports user-provided metadata/engagement observation import integrated
 *   with the Universal History Engine.
 * - Zero scraping, zero cookies, zero password collection, zero fabricated data.
 */

import {
  ConnectorErrorCode,
  ConnectorResult,
  ConnectorTraceOptions,
  PermissionRequest,
  TraceConnector,
  ValidationResult,
} from '../core/connectorTypes';
import { connectorRegistry } from '../core/connectorRegistry';
import { CONNECTOR_SCOPES, permissionEngine } from '@/lib/security/permissionEngine';
import { auditLog } from '@/lib/security/auditLog';
import { generateSecureRandomId } from '@/lib/security/crypto';
import { traceStore } from '@/lib/storage/traceStore';
import { EvidenceItem, Observation, TraceEvent, TraceObject } from '@/types';
import { parseInstagramUrl, SocialUrlDetectionResult } from './platformDetector';

export type InstagramStatusCode =
  | 'INVALID_INSTAGRAM_URL'
  | 'CONNECTOR_NOT_IMPLEMENTED'
  | 'API_CONFIGURATION_REQUIRED'
  | 'AUTHORIZATION_REQUIRED'
  | 'PUBLIC_METADATA_UNAVAILABLE'
  | 'CONTENT_UNAVAILABLE'
  | 'ACCESS_DENIED'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'PARTIAL_DATA'
  | 'SUCCESS';

export interface InstagramUserMetadataInput {
  username?: string;
  caption?: string;
  publishedAt?: string;
  likes?: number | null;
  comments?: number | null;
  views?: number | null;
  hashtags?: string[];
  notes?: string;
}

export interface InstagramAnalyzeResponse {
  success: boolean;
  status: InstagramStatusCode;
  mode?: 'URL_ONLY' | 'META_OEMBED';
  urlAnalysis: SocialUrlDetectionResult;
  metadata?: {
    providerName?: string;
    caption?: string | null;
    hashtags?: string[];
    embedHtmlAvailable?: boolean;
    mediaType?: string;
    shortcode?: string | null;
    originalUrl?: string;
    username?: string | null;
    thumbnailUrl?: string | null;
    publishedAt?: string | null;
    likes?: number | null;
    comments?: number | null;
    views?: number | null;
  };
  setupInstructions?: string[];
  availableWithoutCredentials?: string[];
  notice?: string;
  error?: string;
}

function buildCanonicalInstagramIdentity(parsed: SocialUrlDetectionResult): string {
  if (parsed.shortcode) {
    return `instagram.com/${parsed.contentType?.toLowerCase() || 'post'}/${parsed.shortcode}`;
  }
  return (parsed.canonicalUrl || parsed.originalUrl).toLowerCase();
}

export class InstagramConnector implements TraceConnector<string> {
  public readonly id = 'instagram_public';
  public readonly name = 'Instagram Post Connector';
  public readonly description =
    'Validates Instagram post/reel/IGTV URLs, strips tracking parameters, supports free URL-only observation, optional server-side Meta oEmbed v22.0, and user-provided metadata import.';
  public readonly sourceType = 'SOCIAL_PLATFORM' as const;
  public readonly accessModel = 'PUBLIC' as const;
  public readonly capabilities = [
    'READ_METADATA',
    'READ_IDENTIFIERS',
  ] as const;
  public readonly requiredScopes = CONNECTOR_SCOPES['src-instagram'] || [];

  public readonly limitations = [
    'Arbitrary public Instagram posts do not expose likes, comments, views, thumbnails, or usernames through unauthenticated requests.',
    'Browser direct fetch to instagram.com is blocked by CORS/CSP and platform policies; RETRACE never bypasses these restrictions.',
    'Without Meta API credentials, only URL-only analysis and user-provided metadata import are performed (zero post content fetched).',
    'Live oEmbed integration requires server-side META_APP_ACCESS_TOKEN with `meta_oembed_read` approved.',
    'Never scrapes private accounts, extracts cookies, or asks for passwords.',
  ];

  public canHandle(input: unknown): boolean {
    if (typeof input !== 'string') return false;
    const clean = input.trim().toLowerCase();
    return clean.includes('instagram.com');
  }

  public validate(input: unknown): ValidationResult<string> {
    if (typeof input !== 'string') {
      return { valid: false, reason: 'Input must be an Instagram URL string.', blockedType: 'malformed' };
    }
    const parsed = parseInstagramUrl(input);
    if (!parsed.valid || !parsed.canonicalUrl) {
      return {
        valid: false,
        reason: parsed.errorReason || 'Invalid Instagram URL.',
        blockedType: parsed.errorCode === 'SECURITY_BLOCKED' ? 'host' : 'malformed',
      };
    }
    return {
      valid: true,
      normalizedInput: parsed.canonicalUrl,
    };
  }

  public requestPermission(): PermissionRequest {
    return {
      sourceId: 'src-instagram',
      sourceName: 'Instagram Post Observer',
      accessModel: 'PUBLIC',
      requiredScopes: this.requiredScopes.filter((s) => s.required),
      optionalScopes: this.requiredScopes.filter((s) => !s.required),
      userConsentPrompt:
        'RETRACE will normalize and save this Instagram URL locally as an OBSERVED record. If server-side Meta oEmbed credentials are configured, it may optionally request public oEmbed metadata via /api/instagram.',
      whatWillBeAccessed: [
        'Normalized Instagram URL, media category (Post/Reel/IGTV), and shortcode',
        'Local observation capture timestamp',
        'Optional: Official Meta oEmbed fields ONLY if server-side credentials exist',
      ],
      whatWillNotBeAccessed: [
        'Instagram account passwords or session cookies',
        'Private accounts, DMs, or followers lists',
        'Unrestricted background scraping',
      ],
    };
  }

  /**
   * Calls the server-side `/api/instagram` route (never fetches instagram.com directly from browser).
   */
  public async analyzePost(
    rawUrl: string,
    signal?: AbortSignal
  ): Promise<InstagramAnalyzeResponse> {
    const parsed = parseInstagramUrl(rawUrl);
    if (!parsed.valid || !parsed.canonicalUrl) {
      return {
        success: false,
        status: parsed.errorCode === 'SECURITY_BLOCKED' ? 'ACCESS_DENIED' : 'INVALID_INSTAGRAM_URL',
        urlAnalysis: parsed,
        error: parsed.errorReason || 'Invalid Instagram URL.',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const onExternalAbort = () => controller.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const res = await fetch(`/api/instagram?url=${encodeURIComponent(parsed.canonicalUrl)}`, {
        method: 'GET',
        signal: controller.signal,
      });
      const data = (await res.json()) as InstagramAnalyzeResponse;
      return {
        ...data,
        urlAnalysis: data.urlAnalysis || parsed,
      };
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return {
        success: false,
        status: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
        urlAnalysis: parsed,
        error: isAbort
          ? 'Instagram metadata request timed out after 10s.'
          : `Unable to reach RETRACE Instagram API endpoint: ${err instanceof Error ? err.message : String(err)}`,
      };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  /**
   * Free, zero-credential URL-only analysis & local observation persistence.
   * Explicitly marks unavailable post fields as UNKNOWN (never pretends content was fetched).
   */
  public async saveUrlOnlyObservation(
    rawUrl: string,
    options?: {
      mode?: 'URL_ONLY' | 'META_OEMBED';
      oembedCaption?: string | null;
      oembedHashtags?: string[];
    }
  ): Promise<ConnectorResult> {
    const start = new Date().toISOString();
    const parsed = parseInstagramUrl(rawUrl);
    if (!parsed.valid || !parsed.canonicalUrl) {
      return {
        success: false,
        state: 'INVALID_INPUT',
        error: parsed.errorReason || 'Invalid Instagram URL.',
        errorCode: 'INVALID_INSTAGRAM_URL',
        timestamp: start,
      };
    }

    const canonicalIdentity = buildCanonicalInstagramIdentity(parsed);
    const existing = await traceStore.findTraceByCanonicalIdentity(canonicalIdentity);
    if (existing) {
      return {
        success: false,
        state: 'FAILED',
        error: `Existing Instagram trace already saved for ${parsed.shortcode || parsed.canonicalUrl} (${existing.displayName || existing.name}).`,
        errorCode: 'PARTIAL_DATA',
        data: {
          traceObject: existing,
          evidenceItems: [],
          timelineEvents: [],
        },
        timestamp: start,
      };
    }

    const capturedAt = new Date().toISOString();
    const mode = options?.mode || 'URL_ONLY';
    const label = `Instagram ${parsed.contentType || 'Post'}${parsed.shortcode ? ` (${parsed.shortcode})` : ''}`;
    const traceId = `trace-ig-${generateSecureRandomId(6)}`;
    const evId = `EV-IG-${generateSecureRandomId(4).toUpperCase()}`;
    const evtId = `evt-ig-${generateSecureRandomId(6)}`;

    const captionVal = options?.oembedCaption?.trim() || 'UNKNOWN';
    const hashtagsVal =
      options?.oembedHashtags && options.oembedHashtags.length > 0
        ? options.oembedHashtags.join(' ')
        : 'UNKNOWN';

    const traceObject: TraceObject = {
      id: traceId,
      name: label,
      displayName: label,
      objectType: 'SOCIAL_POST',
      type: 'url',
      canonicalUrl: parsed.canonicalUrl,
      canonicalIdentity,
      identityFingerprint: `instagram:${parsed.contentType?.toLowerCase() || 'unknown'}:${parsed.shortcode || 'url'}`,
      identityStatus: parsed.shortcode ? 'RESOLVED' : 'UNRESOLVED',
      externalId: parsed.shortcode,
      externalIdentifiers: {
        platform: 'instagram',
        mediaType: parsed.contentType || 'Unknown',
        ...(parsed.shortcode ? { shortcode: parsed.shortcode } : {}),
      },
      sourceId: mode === 'META_OEMBED' ? 'INSTAGRAM_META_OEMBED' : 'INSTAGRAM_URL_ONLY',
      sourceIds: [mode === 'META_OEMBED' ? 'INSTAGRAM_META_OEMBED' : 'INSTAGRAM_URL_ONLY'],
      originSourceId: mode === 'META_OEMBED' ? 'INSTAGRAM_META_OEMBED' : 'INSTAGRAM_URL_ONLY',
      createdAt: 'UNKNOWN', // Publication timestamp not retrieved from URL-only analysis
      capturedAt,
      firstObservedAt: capturedAt,
      lastObservedAt: capturedAt,
      epistemicState: 'OBSERVED',
      verificationStatus: 'observed',
      isDemo: false,
      eventCount: 1,
      evidenceCount: 1,
      observationCount: 1,
      metadata: {
        'Analysis Mode': mode === 'META_OEMBED' ? 'Official Meta oEmbed (Partial)' : 'URL-ONLY ANALYSIS (No post content fetched)',
        Platform: 'Instagram',
        'Media Category': parsed.contentType || 'Unknown',
        Shortcode: parsed.shortcode || 'UNKNOWN',
        'Normalized URL': parsed.canonicalUrl,
        'Stripped Tracking Params': parsed.strippedTrackingParams.length > 0 ? parsed.strippedTrackingParams.join(', ') : 'None',
        Username: 'UNKNOWN',
        Caption: captionVal,
        Hashtags: hashtagsVal,
        'Publication Timestamp': 'UNKNOWN',
        Likes: 'UNKNOWN',
        Comments: 'UNKNOWN',
        Views: 'UNKNOWN',
        Thumbnail: 'UNKNOWN',
      },
    };

    const evidenceItem: EvidenceItem = {
      id: evId,
      traceObjectId: traceId,
      sourceId: traceObject.sourceId!,
      sourceName: mode === 'META_OEMBED' ? 'Instagram (Meta oEmbed)' : 'Instagram (URL-Only Bookmark)',
      capturedAt,
      eventTime: null,
      evidenceType: 'web_page_metadata',
      uri: parsed.canonicalUrl,
      verificationStatus: 'observed',
      epistemicState: 'OBSERVED',
      rawPayloadSummary:
        mode === 'META_OEMBED'
          ? `Partial official Meta oEmbed metadata recorded for ${parsed.canonicalUrl}. Unavailable fields remain UNKNOWN.`
          : `URL-ONLY ANALYSIS saved for ${parsed.canonicalUrl}. Post content, author, and metrics were NOT retrieved.`,
      provenanceChain: [
        'User-provided Instagram URL',
        'RETRACE platformDetector normalization',
        mode === 'META_OEMBED' ? 'Server-side Meta Graph API v22.0 instagram_oembed' : 'Local IndexedDB bookmark (no external request)',
      ],
      integrityStatus: 'URL validated & normalized',
      integrityNotice:
        mode === 'META_OEMBED'
          ? 'Partial oEmbed metadata only; does not establish engagement history or unreturned fields.'
          : 'URL-only observation: NO post content or engagement metrics were fetched.',
      isDemo: false,
    };

    const timelineEvent: TraceEvent = {
      id: evtId,
      objectId: traceId,
      lifecycle: 'captured',
      title: mode === 'META_OEMBED' ? 'INSTAGRAM OEMBED CAPTURED (PARTIAL)' : 'INSTAGRAM URL BOOKMARKED (URL-ONLY)',
      description:
        mode === 'META_OEMBED'
          ? `Recorded partial Meta oEmbed observation for ${parsed.contentType || 'Post'} ${parsed.shortcode || ''}.`
          : `Saved validated Instagram ${parsed.contentType || 'Post'} URL (${parsed.canonicalUrl}). Content and metrics were NOT fetched.`,
      timestamp: capturedAt,
      observedAt: capturedAt,
      sourceId: traceObject.sourceId!,
      sourceName: evidenceItem.sourceName,
      verificationStatus: 'observed',
      epistemicState: 'OBSERVED',
      actorOrOrigin: 'Local User Session',
      evidenceIds: [evId],
      isDemo: false,
    };

    await traceStore.saveWikipediaTraceBundle({
      trace: traceObject,
      evidence: [evidenceItem],
      events: [timelineEvent],
    });

    auditLog.recordEvent({
      action: 'connector_evidence_ingested',
      sourceId: 'src-instagram',
      sourceName: 'Instagram Post Observer',
      targetResourceId: traceId,
      dataClassification: 'USER_PROVIDED',
      description: `Saved Instagram ${mode === 'META_OEMBED' ? 'partial oEmbed' : 'URL-only'} observation for ${parsed.canonicalUrl}.`,
      metadata: {
        mode,
        shortcode: parsed.shortcode || 'UNKNOWN',
        mediaType: parsed.contentType || 'Unknown',
      },
      status: 'success',
    });

    return {
      success: true,
      state: mode === 'META_OEMBED' ? 'PARTIAL' : 'READY',
      data: {
        traceObject,
        evidenceItems: [evidenceItem],
        timelineEvents: [timelineEvent],
        sourceMetadata: traceObject.metadata,
        isPartialHistory: true,
      },
      isPartialHistory: true,
      timestamp: start,
    };
  }

  /**
   * Imports user-provided metadata/engagement metrics as a timestamped OBSERVED record
   * integrated with Universal History Engine, Timeline, and Analytics.
   */
  public async importUserProvidedMetadata(
    rawUrl: string,
    input: InstagramUserMetadataInput
  ): Promise<ConnectorResult> {
    const start = new Date().toISOString();
    const parsed = parseInstagramUrl(rawUrl);
    if (!parsed.valid || !parsed.canonicalUrl) {
      return {
        success: false,
        state: 'INVALID_INPUT',
        error: parsed.errorReason || 'Invalid Instagram URL.',
        errorCode: 'INVALID_INSTAGRAM_URL',
        timestamp: start,
      };
    }

    const canonicalIdentity = buildCanonicalInstagramIdentity(parsed);
    let trace = await traceStore.findTraceByCanonicalIdentity(canonicalIdentity);
    if (!trace) {
      const created = await this.saveUrlOnlyObservation(rawUrl, { mode: 'URL_ONLY' });
      if (!created.success || !created.data) return created;
      trace = created.data.traceObject;
    }

    const observedAt = new Date().toISOString();
    const evId = `EV-IG-OBS-${generateSecureRandomId(4).toUpperCase()}`;
    const evtId = `evt-ig-obs-${generateSecureRandomId(6)}`;
    const obsId = `obs-ig-${generateSecureRandomId(6)}`;

    const metricsSummary = [
      input.username ? `User: ${input.username}` : null,
      input.likes !== null && input.likes !== undefined ? `Likes: ${input.likes}` : null,
      input.comments !== null && input.comments !== undefined ? `Comments: ${input.comments}` : null,
      input.views !== null && input.views !== undefined ? `Views: ${input.views}` : null,
      input.hashtags?.length ? `Hashtags: ${input.hashtags.join(' ')}` : null,
    ].filter(Boolean).join(' | ') || 'User-provided observation metadata';

    const evidenceItem: EvidenceItem = {
      id: evId,
      traceObjectId: trace.id,
      sourceId: 'USER_PROVIDED',
      sourceName: 'User-Provided Instagram Data',
      capturedAt: observedAt,
      eventTime: input.publishedAt || null,
      evidenceType: 'user_file_observation',
      author: input.username || undefined,
      uri: parsed.canonicalUrl,
      verificationStatus: 'observed',
      epistemicState: 'OBSERVED',
      rawPayloadSummary: `User-imported Instagram metadata: ${metricsSummary}${input.caption ? ` — "${input.caption.slice(0, 120)}"` : ''}`,
      provenanceChain: ['User-provided Instagram export / manual observation', 'RETRACE local vault'],
      integrityStatus: 'User-asserted observation',
      integrityNotice: 'Values were provided manually by the user and NOT independently fetched from Meta APIs.',
      isDemo: false,
    };

    const timelineEvent: TraceEvent = {
      id: evtId,
      objectId: trace.id,
      lifecycle: 'modified',
      title: 'INSTAGRAM OBSERVATION RECORDED',
      description: metricsSummary,
      timestamp: observedAt,
      historicalTimestamp: input.publishedAt || undefined,
      observedAt,
      author: input.username || 'UNKNOWN',
      sourceId: 'USER_PROVIDED',
      sourceName: 'User-Provided Instagram Data',
      verificationStatus: 'observed',
      epistemicState: 'OBSERVED',
      actorOrOrigin: 'User Import',
      evidenceIds: [evId],
      metadata: {
        likes: input.likes ?? null,
        comments: input.comments ?? null,
        views: input.views ?? null,
        hashtags: input.hashtags?.join(' ') || null,
        caption: input.caption || null,
        notes: input.notes || null,
      },
      isDemo: false,
    };

    const observation: Observation = {
      id: obsId,
      traceObjectId: trace.id,
      sourceId: 'USER_PROVIDED',
      sourceName: 'User-Provided Instagram Data',
      capturedAt: observedAt,
      sourceEventTime: input.publishedAt || null,
      evidenceIds: [evId],
      epistemicState: 'OBSERVED',
      status: 'ACTIVE',
      metadata: {
        username: input.username || null,
        caption: input.caption || null,
        likes: input.likes ?? null,
        comments: input.comments ?? null,
        views: input.views ?? null,
        hashtags: input.hashtags?.join(' ') || null,
      },
    };

    const updated = await traceStore.addObservationToTrace(
      trace.id,
      observation,
      [evidenceItem],
      [timelineEvent]
    );

    return {
      success: true,
      state: 'READY',
      data: {
        traceObject: updated || trace,
        evidenceItems: [evidenceItem],
        timelineEvents: [timelineEvent],
        isPartialHistory: true,
      },
      isPartialHistory: true,
      timestamp: start,
    };
  }

  public async trace(
    url: string,
    options?: ConnectorTraceOptions
  ): Promise<ConnectorResult> {
    const start = new Date().toISOString();
    const val = this.validate(url);
    if (!val.valid || !val.normalizedInput) {
      return {
        success: false,
        state: 'INVALID_INPUT',
        error: val.reason || 'Invalid Instagram URL.',
        errorCode: 'INVALID_INSTAGRAM_URL',
        timestamp: start,
      };
    }

    // Check explicit permission grant
    try {
      permissionEngine.verifyAccess('src-instagram', 'instagram:url_only_observe');
    } catch (err) {
      return {
        success: false,
        state: 'ACCESS_DENIED',
        error: err instanceof Error ? err.message : 'Explicit permission required for Instagram connector.',
        errorCode: 'PERMISSION_DENIED',
        timestamp: start,
      };
    }

    const analysis = await this.analyzePost(val.normalizedInput, options?.signal);
    if (analysis.success && analysis.mode === 'META_OEMBED') {
      return this.saveUrlOnlyObservation(val.normalizedInput, {
        mode: 'META_OEMBED',
        oembedCaption: analysis.metadata?.caption,
        oembedHashtags: analysis.metadata?.hashtags,
      });
    }

    if (analysis.status === 'API_CONFIGURATION_REQUIRED') {
      return {
        success: false,
        state: 'PARTIAL',
        error: analysis.error,
        errorCode: 'API_CONFIGURATION_REQUIRED',
        timestamp: start,
      };
    }

    return {
      success: false,
      state: analysis.status === 'RATE_LIMITED' ? 'RATE_LIMITED' : 'FAILED',
      error: analysis.error || 'Instagram metadata could not be retrieved.',
      errorCode: (analysis.status as ConnectorErrorCode) || 'PUBLIC_METADATA_UNAVAILABLE',
      timestamp: start,
    };
  }
}

export const instagramConnector = new InstagramConnector();

try {
  if (!connectorRegistry.getConnector(instagramConnector.id)) {
    connectorRegistry.registerConnector(instagramConnector);
  }
} catch {
  // Defensive guard during HMR / tests
}
