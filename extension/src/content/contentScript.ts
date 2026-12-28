/**
 * RETRACE Content Script — Minimal Metadata Extraction
 *
 * PRIVACY INVARIANT:
 * - Does NOT execute autonomously on page load.
 * - Runs ONLY when explicitly invoked by user action in the popup.
 * - Extracts ONLY public standard metadata tags.
 * - NEVER reads passwords, cookies, auth tokens, input values, or the DOM body.
 */

import { ExtensionCapturedMetadata, ExtensionMessage } from '../types';

function extractPermittedMetadata(): ExtensionCapturedMetadata {
  const url = window.location.href;

  // Canonical URL
  const canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  const canonicalUrl = canonicalEl && canonicalEl.href ? canonicalEl.href : undefined;

  // Title
  const title = document.title ? document.title.trim() : 'Untitled Page';

  // Meta description
  const metaDescEl =
    document.querySelector<HTMLMetaElement>('meta[name="description"]') ||
    document.querySelector<HTMLMetaElement>('meta[property="og:description"]');
  const description = metaDescEl && metaDescEl.content ? metaDescEl.content.trim() : undefined;

  // Author
  const authorEl =
    document.querySelector<HTMLMetaElement>('meta[name="author"]') ||
    document.querySelector<HTMLMetaElement>('meta[property="article:author"]');
  const author = authorEl && authorEl.content ? authorEl.content.trim() : undefined;

  // Published time
  const pubTimeEl =
    document.querySelector<HTMLMetaElement>('meta[property="article:published_time"]') ||
    document.querySelector<HTMLMetaElement>('meta[name="pubdate"]');
  const publishedTime = pubTimeEl && pubTimeEl.content ? pubTimeEl.content.trim() : undefined;

  // Language
  const language = document.documentElement.lang || undefined;

  return {
    url,
    canonicalUrl,
    title,
    description,
    author,
    publishedTime,
    language,
  };
}

// Listen for explicit capture message from the popup
if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
    if (message && message.action === 'CAPTURE_PAGE_METADATA') {
      try {
        const metadata = extractPermittedMetadata();
        sendResponse({ success: true, metadata });
      } catch (err) {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to extract metadata',
        });
      }
    }
    return true; // Keep message channel open for async response
  });
}
