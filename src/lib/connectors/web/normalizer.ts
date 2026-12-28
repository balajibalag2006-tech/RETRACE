/**
 * RETRACE Public Web HTML Metadata Normalizer
 *
 * Implements Section 14 & 15:
 * - Extracts title, description, Open Graph tags, canonical URL
 * - Strips all scripts and external HTML tags
 * - Sets missing fields strictly to 'UNKNOWN'
 */

import { WebRawMetadata, WebNormalizedMetadata } from './types';
import { sanitizeConnectorText } from '../core/connectorUtils';

export function normalizeWebMetadata(raw: WebRawMetadata, observedAt: string): WebNormalizedMetadata {
  const html = raw.rawHtml || '';

  // Extract <title>
  const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const rawTitle = titleMatch ? titleMatch[1] : '';
  const title = sanitizeConnectorText(rawTitle) || 'UNKNOWN';

  // Extract <meta name="description" content="...">
  const descMatch =
    html.match(/<meta\s+name=["']description["']\s+content=["']([^"']*)["']/i) ||
    html.match(/<meta\s+content=["']([^"']*)["']\s+name=["']description["']/i);
  const rawDesc = descMatch ? descMatch[1] : '';
  const description = sanitizeConnectorText(rawDesc) || 'UNKNOWN';

  // Extract Open Graph tags
  const ogTitleMatch = html.match(/<meta\s+property=["']og:title["']\s+content=["']([^"']*)["']/i);
  const ogDescMatch = html.match(/<meta\s+property=["']og:description["']\s+content=["']([^"']*)["']/i);
  const ogUrlMatch = html.match(/<meta\s+property=["']og:url["']\s+content=["']([^"']*)["']/i);
  const ogSiteNameMatch = html.match(/<meta\s+property=["']og:site_name["']\s+content=["']([^"']*)["']/i);
  const ogTypeMatch = html.match(/<meta\s+property=["']og:type["']\s+content=["']([^"']*)["']/i);

  // Extract canonical link
  const canonicalMatch = html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']*)["']/i);
  const canonicalUrl = canonicalMatch ? canonicalMatch[1].trim() : raw.finalUrl;

  let hostname = 'UNKNOWN';
  try {
    hostname = new URL(canonicalUrl).hostname;
  } catch {
    hostname = 'UNKNOWN';
  }

  return {
    canonicalUrl,
    hostname,
    title,
    description,
    openGraph: {
      title: ogTitleMatch ? sanitizeConnectorText(ogTitleMatch[1]) : undefined,
      description: ogDescMatch ? sanitizeConnectorText(ogDescMatch[1]) : undefined,
      url: ogUrlMatch ? ogUrlMatch[1].trim() : undefined,
      siteName: ogSiteNameMatch ? sanitizeConnectorText(ogSiteNameMatch[1]) : undefined,
      type: ogTypeMatch ? sanitizeConnectorText(ogTypeMatch[1]) : undefined,
    },
    httpStatus: raw.status,
    contentType: raw.contentType,
    etag: raw.headers['etag'],
    lastModified: raw.headers['last-modified'],
    observedAt,
  };
}
