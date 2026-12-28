// --- Inlined urlValidation ---
/**
 * RETRACE Extension URL Safety Validator
 * Strictly prevents execution on unsafe protocols and browser internal pages.
 */
const DISALLOWED_SCHEMES = [
    'chrome:',
    'chrome-extension:',
    'edge:',
    'about:',
    'file:',
    'javascript:',
    'data:',
    'blob:',
    'view-source:',
    'devtools:',
    'brave:',
    'opera:',
    'moz-extension:',
];
function isSafeExtensionUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.trim() === '') {
        return { valid: false, reason: 'URL cannot be empty' };
    }
    let parsed;
    try {
        parsed = new URL(rawUrl.trim());
    }
    catch {
        return { valid: false, reason: 'Malformed URL structure' };
    }
    const scheme = parsed.protocol.toLowerCase();
    if (DISALLOWED_SCHEMES.includes(scheme)) {
        return {
            valid: false,
            scheme,
            reason: `Capture unsupported on browser internal or unsafe protocol '${scheme}'`,
        };
    }
    if (scheme !== 'http:' && scheme !== 'https:') {
        return {
            valid: false,
            scheme,
            reason: `Protocol '${scheme}' not supported. Only http: and https: are allowed.`,
        };
    }
    // Reject embedded credentials in URLs (e.g. https://user:pass@example.com)
    if (parsed.username || parsed.password) {
        return {
            valid: false,
            scheme,
            reason: 'URLs with embedded credentials are prohibited.',
        };
    }
    return {
        valid: true,
        scheme,
        domain: parsed.hostname,
    };
}
// --- Inlined payloadValidation ---
/**
 * RETRACE Extension Payload Sanitizer and Validator
 */
const MAX_PAYLOAD_SIZE_BYTES = 64 * 1024; // 64 KB limit
const MAX_TITLE_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 500;
const MAX_AUTHOR_LENGTH = 100;
/**
 * Strips HTML markup, script tags, and non-printable control characters.
 */
function sanitizeString(input, maxLength) {
    if (!input || typeof input !== 'string')
        return '';
    // Remove script tags and contents
    let clean = input.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
    // Strip any remaining HTML tags
    clean = clean.replace(/<[^>]+>/g, '');
    // Remove non-printable control characters (except standard whitespace)
    clean = clean.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
    // Normalize whitespace
    clean = clean.trim();
    if (maxLength && clean.length > maxLength) {
        clean = clean.slice(0, maxLength).trim();
    }
    return clean;
}
/**
 * Computes a SHA-256 digest of arbitrary UTF-8 text using browser SubtleCrypto.
 */
async function computeBrowserSha256(text) {
    const enc = new TextEncoder();
    const data = enc.encode(text);
    if (typeof crypto !== 'undefined' && crypto.subtle) {
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    // Fallback for non-subtle crypto environments (e.g. testing)
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
        hash = (hash << 5) - hash + text.charCodeAt(i);
        hash |= 0;
    }
    return Math.abs(hash).toString(16).padStart(64, '0');
}
/**
 * Creates and sanitizes a complete ExtensionCapturePayload.
 */
async function createSanitizedCapturePayload(metadata, userConfirmed) {
    if (!userConfirmed) {
        return { error: 'User confirmation is required before generating capture payload' };
    }
    const cleanTitle = sanitizeString(metadata.title, MAX_TITLE_LENGTH) || 'Untitled Page';
    const cleanDescription = sanitizeString(metadata.description, MAX_DESCRIPTION_LENGTH);
    const cleanAuthor = sanitizeString(metadata.author, MAX_AUTHOR_LENGTH);
    const capturedAt = new Date().toISOString();
    const nonce = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID().slice(0, 8)
        : Math.random().toString(36).substring(2, 10);
    const captureId = `cap-ext-${nonce}`;
    // Canonical serialization for digest calculation
    const canonicalString = JSON.stringify({
        url: metadata.url,
        canonicalUrl: metadata.canonicalUrl || null,
        title: cleanTitle,
        description: cleanDescription || null,
        author: cleanAuthor || null,
        capturedAt,
    });
    const metadataDigest = await computeBrowserSha256(canonicalString);
    const payload = {
        version: '1.0.0',
        captureId,
        capturedAt,
        url: metadata.url,
        canonicalUrl: metadata.canonicalUrl,
        title: cleanTitle,
        description: cleanDescription || undefined,
        author: cleanAuthor || undefined,
        publishedTime: metadata.publishedTime,
        language: metadata.language,
        sourceId: 'src-extension',
        sourceName: 'RETRACE Browser Extension',
        metadataDigest,
        provenance: {
            extensionVersion: '1.0.0',
            captureTrigger: 'USER_EXPLICIT_POPUP_CLICK',
            userConfirmed: true,
            clientEnvironment: typeof navigator !== 'undefined' ? navigator.userAgent : 'Browser Client',
        },
    };
    const serialized = JSON.stringify(payload);
    if (new TextEncoder().encode(serialized).length > MAX_PAYLOAD_SIZE_BYTES) {
        return { error: 'Payload exceeds maximum permitted size of 64 KB' };
    }
    return { payload };
}
const state = {};
// DOM Elements
const targetTitle = document.getElementById('targetTitle');
const targetUrl = document.getElementById('targetUrl');
const targetProtocol = document.getElementById('targetProtocol');
const statusPill = document.getElementById('statusPill');
const statusText = document.getElementById('statusText');
const viewReady = document.getElementById('viewReady');
const viewPreview = document.getElementById('viewPreview');
const viewSuccess = document.getElementById('viewSuccess');
const viewError = document.getElementById('viewError');
const errorTitle = document.getElementById('errorTitle');
const errorMessage = document.getElementById('errorMessage');
const prevTitle = document.getElementById('prevTitle');
const prevUrl = document.getElementById('prevUrl');
const prevDesc = document.getElementById('prevDesc');
const prevTime = document.getElementById('prevTime');
const rowDesc = document.getElementById('rowDesc');
const receiptId = document.getElementById('receiptId');
const receiptDigest = document.getElementById('receiptDigest');
const btnRetraceThis = document.getElementById('btnRetraceThis');
const btnCancelPreview = document.getElementById('btnCancelPreview');
const btnConfirmSend = document.getElementById('btnConfirmSend');
const btnOpenApp = document.getElementById('btnOpenApp');
const btnDone = document.getElementById('btnDone');
const btnDismissError = document.getElementById('btnDismissError');
const linkRetraceHome = document.getElementById('linkRetraceHome');
function showView(view) {
    [viewReady, viewPreview, viewSuccess, viewError].forEach((v) => {
        v.classList.add('hidden');
    });
    view.classList.remove('hidden');
}
function showError(title, msg) {
    errorTitle.textContent = title;
    errorMessage.textContent = msg;
    statusText.textContent = 'Blocked';
    const dot = statusPill.querySelector('.status-dot');
    if (dot)
        dot.classList.add('warning');
    showView(viewError);
}
// Inspect active tab on popup launch
async function inspectActiveTab() {
    try {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tabs || tabs.length === 0 || !tabs[0].url) {
            showError('No Active Tab', 'Cannot detect an active browser page.');
            return;
        }
        const tab = tabs[0];
        state.currentTab = tab;
        const validation = isSafeExtensionUrl(tab.url);
        if (!validation.valid) {
            targetTitle.textContent = tab.title || 'Unsupported page';
            targetUrl.textContent = tab.url;
            showError('Unsupported Page Scheme', validation.reason || 'This URL scheme cannot be captured.');
            return;
        }
        // Populate active tab details
        targetTitle.textContent = tab.title || 'Untitled Page';
        targetUrl.textContent = tab.url;
        targetProtocol.textContent = (validation.scheme || 'https:').replace(':', '').toUpperCase();
        statusText.textContent = 'Active';
        showView(viewReady);
    }
    catch (err) {
        showError('Inspection Failed', err instanceof Error ? err.message : String(err));
    }
}
// User clicks "RETRACE THIS"
btnRetraceThis.addEventListener('click', async () => {
    if (!state.currentTab || !state.currentTab.id) {
        showError('No Target Tab', 'Please select a valid web page.');
        return;
    }
    btnRetraceThis.disabled = true;
    btnRetraceThis.innerHTML = '<span>Extracting...</span>';
    try {
        // Execute explicit content metadata extraction
        const injectionResults = await chrome.scripting.executeScript({
            target: { tabId: state.currentTab.id },
            func: () => {
                const canonicalEl = document.querySelector('link[rel="canonical"]');
                const metaDescEl = document.querySelector('meta[name="description"]') ||
                    document.querySelector('meta[property="og:description"]');
                const authorEl = document.querySelector('meta[name="author"]') ||
                    document.querySelector('meta[property="article:author"]');
                const pubEl = document.querySelector('meta[property="article:published_time"]') ||
                    document.querySelector('meta[name="pubdate"]');
                return {
                    url: window.location.href,
                    canonicalUrl: canonicalEl && canonicalEl.href ? canonicalEl.href : undefined,
                    title: document.title || 'Untitled',
                    description: metaDescEl && metaDescEl.content ? metaDescEl.content : undefined,
                    author: authorEl && authorEl.content ? authorEl.content : undefined,
                    publishedTime: pubEl && pubEl.content ? pubEl.content : undefined,
                    language: document.documentElement.lang || undefined,
                };
            },
        });
        if (!injectionResults || injectionResults.length === 0 || !injectionResults[0].result) {
            throw new Error('No page metadata returned from tab.');
        }
        const metadata = injectionResults[0].result;
        state.extractedMetadata = metadata;
        // Populate Preview View
        prevTitle.textContent = metadata.title || 'Untitled';
        prevUrl.textContent = metadata.canonicalUrl || metadata.url;
        if (metadata.description) {
            prevDesc.textContent = metadata.description;
            rowDesc.classList.remove('hidden');
        }
        else {
            rowDesc.classList.add('hidden');
        }
        prevTime.textContent = new Date().toLocaleString();
        showView(viewPreview);
    }
    catch (err) {
        showError('Metadata Capture Failed', err instanceof Error ? err.message : String(err));
    }
    finally {
        btnRetraceThis.disabled = false;
        btnRetraceThis.innerHTML = `
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="10"/>
        <path d="M12 8v8"/>
        <path d="M8 12h8"/>
      </svg>
      <span>RETRACE THIS</span>
    `;
    }
});
// User cancels preview
btnCancelPreview.addEventListener('click', () => {
    state.extractedMetadata = undefined;
    showView(viewReady);
});
// User confirms and sends to RETRACE
btnConfirmSend.addEventListener('click', async () => {
    if (!state.extractedMetadata) {
        showError('Missing Data', 'No metadata available to submit.');
        return;
    }
    btnConfirmSend.disabled = true;
    btnConfirmSend.textContent = 'Sealing & Transferring...';
    try {
        const { payload, error } = await createSanitizedCapturePayload(state.extractedMetadata, true);
        if (error || !payload) {
            throw new Error(error || 'Failed to create sanitized payload.');
        }
        state.generatedPayload = payload;
        // Inform background service worker
        await chrome.runtime.sendMessage({
            action: 'CONFIRM_AND_HANDOFF',
            payload,
            timestamp: new Date().toISOString(),
            sender: 'popup',
        });
        // Save handoff payload to local extension storage for persistence
        await chrome.storage.local.set({
            latestHandoff: payload,
        });
        // Populate Success Receipt
        receiptId.textContent = payload.captureId;
        receiptDigest.textContent = payload.metadataDigest;
        showView(viewSuccess);
    }
    catch (err) {
        showError('Transfer Failed', err instanceof Error ? err.message : String(err));
    }
    finally {
        btnConfirmSend.disabled = false;
        btnConfirmSend.textContent = 'Confirm & Review in RETRACE';
    }
});
// Open RETRACE App with the captured payload for final review and ingestion
btnOpenApp.addEventListener('click', async () => {
    if (!state.generatedPayload)
        return;
    const payloadJson = encodeURIComponent(JSON.stringify(state.generatedPayload));
    const appTargetUrl = `http://localhost:3000/app/trace?import=extension&captureId=${encodeURIComponent(state.generatedPayload.captureId)}&data=${payloadJson}`;
    await chrome.tabs.create({ url: appTargetUrl });
    window.close();
});
btnDone.addEventListener('click', () => {
    window.close();
});
btnDismissError.addEventListener('click', () => {
    inspectActiveTab();
});
// Initialize on DOM load
document.addEventListener('DOMContentLoaded', () => {
    inspectActiveTab();
});
