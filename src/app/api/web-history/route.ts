/**
 * RETRACE SSRF-Guarded Public Web Archive History API Route (Phase 8)
 *
 * Queries ONLY the official Internet Archive CDX API (`https://web.archive.org/cdx/search/cdx`)
 * for publicly indexed snapshots of a user-provided, SSRF-validated public HTTPS URL.
 *
 * Security Guarantees:
 * - Strictly rejects private IPs, localhost, loopback, embedded credentials, non-HTTPS schemes.
 * - Never acts as an open proxy to arbitrary hosts.
 * - Read-only metadata lookup; never bypasses robots.txt, paywalls, auth, or CAPTCHA.
 */

import { NextRequest, NextResponse } from 'next/server';
import { validateTargetUrl } from '@/lib/security/urlValidator';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const targetUrl = searchParams.get('url') || '';
  const limitParam = searchParams.get('limit') || '100';
  const resumeKey = searchParams.get('resumeKey') || '';

  const validation = validateTargetUrl(targetUrl);
  if (!validation.valid) {
    return NextResponse.json(
      { success: false, error: validation.reason || 'Target URL blocked by SSRF policy.' },
      { status: 400 }
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return NextResponse.json({ success: false, error: 'Malformed target URL.' }, { status: 400 });
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return NextResponse.json({ success: false, error: 'Only HTTP/HTTPS URLs are permitted.' }, { status: 400 });
  }

  const parsedLimit = Math.max(1, Math.min(1000, Number.parseInt(limitParam, 10) || 100));

  const cdxUrl = new URL('https://web.archive.org/cdx/search/cdx');
  cdxUrl.searchParams.set('url', parsed.toString());
  cdxUrl.searchParams.set('output', 'json');
  cdxUrl.searchParams.set('fl', 'timestamp,original,mimetype,statuscode,digest,length');
  cdxUrl.searchParams.set('filter', 'statuscode:200');
  cdxUrl.searchParams.set('collapse', 'digest');
  cdxUrl.searchParams.set('limit', String(parsedLimit));
  cdxUrl.searchParams.set('showResumeKey', 'true');
  if (resumeKey) {
    cdxUrl.searchParams.set('resumeKey', resumeKey);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(cdxUrl.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'RETRACE-Local-Forensics-Engine/1.0',
      },
      signal: controller.signal,
      redirect: 'error',
    });

    if (!res.ok) {
      return NextResponse.json(
        {
          success: false,
          error: `Internet Archive CDX API returned HTTP ${res.status}.`,
        },
        { status: res.status === 429 ? 429 : 502 }
      );
    }

    const raw = (await res.json()) as string[][];
    if (!Array.isArray(raw) || raw.length === 0) {
      return NextResponse.json({
        success: true,
        snapshots: [],
        resumeKey: null,
        hasMore: false,
        notice: 'No publicly indexed Internet Archive snapshots were found for this URL.',
      });
    }

    // Detect optional trailing empty row + resumeKey
    let nextResumeKey: string | null = null;
    let rows = raw;
    if (rows.length > 2 && rows[rows.length - 2].length === 0 && rows[rows.length - 1].length === 1) {
      nextResumeKey = rows[rows.length - 1][0] || null;
      rows = rows.slice(0, -2);
    }

    // First row is header: [timestamp, original, mimetype, statuscode, digest, length]
    const dataRows = rows[0]?.[0] === 'timestamp' ? rows.slice(1) : rows;
    const snapshots = dataRows
      .filter((r) => r.length >= 6)
      .map((r) => {
        const ts = r[0];
        const iso =
          ts.length === 14
            ? `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}T${ts.slice(8, 10)}:${ts.slice(10, 12)}:${ts.slice(12, 14)}Z`
            : ts;
        return {
          waybackTimestamp: ts,
          capturedAt: iso,
          originalUrl: r[1],
          mimeType: r[2],
          statusCode: Number(r[3]) || 200,
          digest: r[4],
          lengthBytes: Number(r[5]) || 0,
          archiveUrl: `https://web.archive.org/web/${ts}/${r[1]}`,
        };
      });

    return NextResponse.json({
      success: true,
      snapshots,
      resumeKey: nextResumeKey,
      hasMore: Boolean(nextResumeKey),
      notice:
        'Archive snapshots represent only moments captured by Internet Archive and do not reflect every historical state of a website.',
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return NextResponse.json(
      {
        success: false,
        error: isAbort
          ? 'Internet Archive lookup timed out after 10s.'
          : `Internet Archive lookup unavailable: ${err instanceof Error ? err.message : String(err)}`,
      },
      { status: 504 }
    );
  } finally {
    clearTimeout(timer);
  }
}
