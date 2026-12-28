/**
 * RETRACE Popup Controller
 * Implements "RETRACE THIS" forensic capture workflow.
 */

import { isSafeExtensionUrl } from '../utils/urlValidation';
import { createSanitizedCapturePayload } from '../utils/payloadValidation';
import { ExtensionCapturedMetadata, ExtensionCapturePayload } from '../types';

interface PopupState {
  currentTab?: chrome.tabs.Tab;
  extractedMetadata?: ExtensionCapturedMetadata;
  generatedPayload?: ExtensionCapturePayload;
}

const state: PopupState = {};

// DOM Elements
const targetTitle = document.getElementById('targetTitle') as HTMLElement;
const targetUrl = document.getElementById('targetUrl') as HTMLElement;
const targetProtocol = document.getElementById('targetProtocol') as HTMLElement;
const statusPill = document.getElementById('statusPill') as HTMLElement;
const statusText = document.getElementById('statusText') as HTMLElement;

const viewReady = document.getElementById('viewReady') as HTMLElement;
const viewPreview = document.getElementById('viewPreview') as HTMLElement;
const viewSuccess = document.getElementById('viewSuccess') as HTMLElement;
const viewError = document.getElementById('viewError') as HTMLElement;

const errorTitle = document.getElementById('errorTitle') as HTMLElement;
const errorMessage = document.getElementById('errorMessage') as HTMLElement;

const prevTitle = document.getElementById('prevTitle') as HTMLElement;
const prevUrl = document.getElementById('prevUrl') as HTMLElement;
const prevDesc = document.getElementById('prevDesc') as HTMLElement;
const prevTime = document.getElementById('prevTime') as HTMLElement;
const rowDesc = document.getElementById('rowDesc') as HTMLElement;

const receiptId = document.getElementById('receiptId') as HTMLElement;
const receiptDigest = document.getElementById('receiptDigest') as HTMLElement;

const btnRetraceThis = document.getElementById('btnRetraceThis') as HTMLButtonElement;
const btnCancelPreview = document.getElementById('btnCancelPreview') as HTMLButtonElement;
const btnConfirmSend = document.getElementById('btnConfirmSend') as HTMLButtonElement;
const btnOpenApp = document.getElementById('btnOpenApp') as HTMLButtonElement;
const btnDone = document.getElementById('btnDone') as HTMLButtonElement;
const btnDismissError = document.getElementById('btnDismissError') as HTMLButtonElement;
const linkRetraceHome = document.getElementById('linkRetraceHome') as HTMLAnchorElement;

function showView(view: HTMLElement) {
  [viewReady, viewPreview, viewSuccess, viewError].forEach((v) => {
    v.classList.add('hidden');
  });
  view.classList.remove('hidden');
}

function showError(title: string, msg: string) {
  errorTitle.textContent = title;
  errorMessage.textContent = msg;
  statusText.textContent = 'Blocked';
  const dot = statusPill.querySelector('.status-dot');
  if (dot) dot.classList.add('warning');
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
  } catch (err) {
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
        const canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
        const metaDescEl =
          document.querySelector<HTMLMetaElement>('meta[name="description"]') ||
          document.querySelector<HTMLMetaElement>('meta[property="og:description"]');
        const authorEl =
          document.querySelector<HTMLMetaElement>('meta[name="author"]') ||
          document.querySelector<HTMLMetaElement>('meta[property="article:author"]');
        const pubEl =
          document.querySelector<HTMLMetaElement>('meta[property="article:published_time"]') ||
          document.querySelector<HTMLMetaElement>('meta[name="pubdate"]');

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

    const metadata = injectionResults[0].result as ExtensionCapturedMetadata;
    state.extractedMetadata = metadata;

    // Populate Preview View
    prevTitle.textContent = metadata.title || 'Untitled';
    prevUrl.textContent = metadata.canonicalUrl || metadata.url;
    if (metadata.description) {
      prevDesc.textContent = metadata.description;
      rowDesc.classList.remove('hidden');
    } else {
      rowDesc.classList.add('hidden');
    }
    prevTime.textContent = new Date().toLocaleString();

    showView(viewPreview);
  } catch (err) {
    showError('Metadata Capture Failed', err instanceof Error ? err.message : String(err));
  } finally {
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
  } catch (err) {
    showError('Transfer Failed', err instanceof Error ? err.message : String(err));
  } finally {
    btnConfirmSend.disabled = false;
    btnConfirmSend.textContent = 'Confirm & Review in RETRACE';
  }
});

// Open RETRACE App with the captured payload for final review and ingestion
btnOpenApp.addEventListener('click', async () => {
  if (!state.generatedPayload) return;

  const payloadJson = encodeURIComponent(JSON.stringify(state.generatedPayload));
  const appTargetUrl = `http://localhost:3000/app/trace?import=extension&captureId=${encodeURIComponent(
    state.generatedPayload.captureId
  )}&data=${payloadJson}`;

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
