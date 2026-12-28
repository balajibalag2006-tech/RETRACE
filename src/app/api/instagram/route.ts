/**
 * RETRACE Server-Side Instagram Metadata API Route
 *
 * Uses official Meta Graph API v22.0 `instagram_oembed` ONLY when server-side
 * Meta App credentials (`META_APP_ACCESS_TOKEN` or `META_APP_ID` + `META_APP_SECRET`)
 * and `meta_oembed_read` feature access are configured.
 *
 * Security & Honesty Guarantees:
 * - Zero secrets exposed to client browser.
 * - Zero scraping, zero session cookies, zero login bypass, zero fake metadata.
 * - Strictly rejects impersonating domains, unsafe URLs, and SSRF attempts.
 * - Note per current Meta documentation: `instagram_oembed` no longer returns
 *   `author_name`, `author_url`, or `thumbnail_url` / dimensions. Unavailable
 *   fields are omitted / marked UNKNOWN rather than fabricated.
 */

import { NextRequest, NextResponse } from 'next/server';
import { parseInstagramUrl } from '@/lib/connectors/social/platformDetector';

const META_SETUP_INSTRUCTIONS = [
  'Create a Meta App in the Meta for Developers portal (https://developers.facebook.com/).',
  'Request and enable the `meta_oembed_read` feature (which replaced legacy `oembed_read`).',
  'Generate an App Access Token (`APP_ID|APP_SECRET`) or compliant client access token.',
  'Set `META_APP_ACCESS_TOKEN` (or `META_APP_ID` and `META_APP_SECRET`) in `.env.local` (server-side only — never use NEXT_PUBLIC_).',
  'Restart RETRACE. Note: Meta oEmbed returns embed markup for public posts only; author_name, thumbnail_url, likes, comments, and views are NOT returned by oEmbed.',
];

function resolveServerMetaToken(): string | null {
  const direct = process.env.META_APP_ACCESS_TOKEN?.trim();
  if (direct) return direct;
  const appId = process.env.META_APP_ID?.trim();
  const appSecret = process.env.META_APP_SECRET?.trim();
  if (appId && appSecret) {
    return `${appId}|${appSecret}`;
  }
  return null;
}

export async function GET(req: NextRequest) {
  const rawUrl = new URL(req.url).searchParams.get('url') || '';
  const parsed = parseInstagramUrl(rawUrl);

  if (!parsed.valid || !parsed.canonicalUrl) {
    return NextResponse.json(
      {
        success: false,
        status: parsed.errorCode || 'INVALID_INSTAGRAM_URL',
        error: parsed.errorReason || 'Invalid Instagram URL.',
        urlAnalysis: parsed,
      },
      { status: 400 }
    );
  }

  const accessToken = resolveServerMetaToken();
  if (!accessToken) {
    return NextResponse.json({
      success: false,
      status: 'API_CONFIGURATION_REQUIRED',
      mode: 'URL_ONLY',
      error:
        'Official Meta Instagram oEmbed API credentials are not configured on the server. URL-only analysis and manual metadata import remain available free of charge.',
      urlAnalysis: parsed,
      setupInstructions: META_SETUP_INSTRUCTIONS,
      availableWithoutCredentials: [
        'Platform identification (Instagram)',
        'Validated & normalized URL (tracking params stripped)',
        'Post shortcode & URL-based media category',
        'Local capture timestamp & IndexedDB bookmark',
        'Open Original Post link',
        'User-provided metadata & engagement metric import',
      ],
    });
  }

  const endpoint = new URL('https://graph.facebook.com/v22.0/instagram_oembed');
  endpoint.searchParams.set('url', parsed.canonicalUrl);
  endpoint.searchParams.set('omitscript', 'true');
  endpoint.searchParams.set('access_token', accessToken);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(endpoint.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
      redirect: 'error',
    });

    if (res.status === 429) {
      return NextResponse.json(
        {
          success: false,
          status: 'RATE_LIMITED',
          error: 'Meta Graph API rate limit reached. Wait before retrying.',
          urlAnalysis: parsed,
        },
        { status: 429 }
      );
    }

    if (res.status === 401) {
      return NextResponse.json(
        {
          success: false,
          status: 'AUTHORIZATION_REQUIRED',
          error: 'Meta access token is missing, invalid, or expired.',
          urlAnalysis: parsed,
          setupInstructions: META_SETUP_INSTRUCTIONS,
        },
        { status: 401 }
      );
    }

    if (res.status === 403) {
      return NextResponse.json(
        {
          success: false,
          status: 'ACCESS_DENIED',
          error: 'Meta API denied access. Confirm `meta_oembed_read` is approved on your Meta App.',
          urlAnalysis: parsed,
          setupInstructions: META_SETUP_INSTRUCTIONS,
        },
        { status: 403 }
      );
    }

    if (res.status === 404) {
      return NextResponse.json(
        {
          success: false,
          status: 'CONTENT_UNAVAILABLE',
          error: 'Meta oEmbed returned 404: content was unavailable via the oEmbed endpoint.',
          urlAnalysis: parsed,
        },
        { status: 404 }
      );
    }

    const payload = (await res.json()) as {
      title?: string;
      html?: string;
      provider_name?: string;
      provider_url?: string;
      version?: string;
      type?: string;
      error?: { message?: string; code?: number; type?: string };
    };

    if (!res.ok || payload.error) {
      const code = payload.error?.code;
      const errMsg = payload.error?.message || `Meta API returned HTTP ${res.status}.`;
      const mappedStatus =
        code === 190
          ? 'AUTHORIZATION_REQUIRED'
          : code === 10 || code === 200
          ? 'ACCESS_DENIED'
          : code === 4 || code === 17 || code === 32
          ? 'RATE_LIMITED'
          : 'PUBLIC_METADATA_UNAVAILABLE';
      return NextResponse.json(
        {
          success: false,
          status: mappedStatus,
          error: errMsg,
          urlAnalysis: parsed,
        },
        { status: res.ok ? 400 : res.status }
      );
    }

    // Only populate fields actually returned by Meta oEmbed!
    const hashtags = typeof payload.title === 'string'
      ? Array.from(new Set(payload.title.match(/#[A-Za-z0-9_]+/g) || []))
      : [];

    return NextResponse.json({
      success: true,
      status: 'PARTIAL_DATA',
      mode: 'META_OEMBED',
      urlAnalysis: parsed,
      metadata: {
        providerName: payload.provider_name || 'Instagram',
        caption: typeof payload.title === 'string' && payload.title.trim() ? payload.title.trim() : null,
        hashtags,
        embedHtmlAvailable: Boolean(payload.html),
        mediaType: parsed.contentType || 'Unknown',
        shortcode: parsed.shortcode || null,
        originalUrl: parsed.canonicalUrl,
        // Explicitly null: Meta oEmbed no longer returns these fields
        username: null,
        thumbnailUrl: null,
        publishedAt: null,
        likes: null,
        comments: null,
        views: null,
      },
      notice:
        'Partial metadata retrieved via official Meta oEmbed. Per current Meta API rules, username, thumbnail, publish timestamp, likes, comments, and views are NOT returned by oEmbed and remain UNKNOWN unless imported from an authorized source.',
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return NextResponse.json(
      {
        success: false,
        status: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
        error: isAbort
          ? 'Meta Graph API request timed out after 8s.'
          : `Failed to reach Meta Graph API: ${err instanceof Error ? err.message : String(err)}`,
        urlAnalysis: parsed,
      },
      { status: isAbort ? 504 : 502 }
    );
  } finally {
    clearTimeout(timer);
  }
}
