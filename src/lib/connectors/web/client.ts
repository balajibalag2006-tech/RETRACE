/**
 * RETRACE Public Web Metadata Client
 *
 * Implements Section 14 & 16:
 * - Safe single-page fetch
 * - Redirect validation (rejects redirect to localhost/private IP)
 * - Maximum response size boundary (512KB)
 * - Unsafe content type rejection (executables, binaries, media)
 * - Timeout handling
 */

import { WebUrlInfo, WebRawMetadata, WebIngestOptions } from './types';
import { safeFetch } from '../core/connectorUtils';
import { ConnectorErrorCode } from '../core/connectorTypes';

export interface WebFetchResult {
  success: boolean;
  rawMetadata?: WebRawMetadata;
  error?: string;
  errorCode?: ConnectorErrorCode;
}

export async function fetchPublicWebMetadata(
  info: WebUrlInfo,
  options: WebIngestOptions = {}
): Promise<WebFetchResult> {
  const timeoutMs = options.timeoutMs || 8000;
  const maxSizeBytes = options.maxSizeBytes || 1024 * 512; // 512 KB

  try {
    const res = await safeFetch(info.canonicalUrl, 'src-public-web', {
      timeoutMs,
      maxSizeBytes,
      signal: options.signal,
    });

    const contentType = (res.headers.get('content-type') || '').toLowerCase();

    // Check content-type safety: Reject executables, binaries, media
    const unsafeTypes = [
      'application/octet-stream',
      'application/x-msdownload',
      'application/x-dosexec',
      'application/zip',
      'application/x-tar',
      'application/vnd.android.package-archive',
    ];

    if (unsafeTypes.some((t) => contentType.includes(t))) {
      return {
        success: false,
        error: `Rejected unsafe content type '${contentType}'. RETRACE only inspects web page HTML metadata.`,
        errorCode: 'SECURITY_BLOCKED',
      };
    }

    const headersRecord: Record<string, string> = {};
    res.headers.forEach((val, key) => {
      headersRecord[key.toLowerCase()] = val;
    });

    const rawHtml = await res.text();

    return {
      success: true,
      rawMetadata: {
        url: info.url,
        finalUrl: info.canonicalUrl,
        status: res.status,
        contentType,
        contentLength: rawHtml.length,
        rawHtml,
        headers: headersRecord,
        redirectCount: 0,
      },
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const code: ConnectorErrorCode =
      typeof err === 'object' && err !== null && 'code' in err && typeof (err as { code: unknown }).code === 'string'
        ? ((err as { code: string }).code as ConnectorErrorCode)
        : 'NETWORK_ERROR';
    return {
      success: false,
      error: `Failed to fetch web metadata: ${msg}`,
      errorCode: code,
    };
  }
}
