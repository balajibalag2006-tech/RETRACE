/**
 * RETRACE Background Service Worker (Manifest V3)
 *
 * Ephemeral background lifecycle.
 * State persisted strictly in chrome.storage.local.
 * Zero background surveillance.
 */
chrome.runtime.onInstalled.addListener(async () => {
    console.log('[RETRACE Extension] Installed successfully with minimal permissions.');
    await chrome.storage.local.set({
        extensionVersion: '1.0.0',
        installedAt: new Date().toISOString(),
        captureCount: 0,
    });
});
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    (async () => {
        try {
            if (message.action === 'GET_STATUS') {
                const stored = await chrome.storage.local.get(['captureCount', 'extensionVersion', 'lastCapture']);
                sendResponse({
                    success: true,
                    status: 'READY',
                    version: stored.extensionVersion || '1.0.0',
                    captureCount: stored.captureCount || 0,
                    lastCapture: stored.lastCapture || null,
                });
                return;
            }
            if (message.action === 'CONFIRM_AND_HANDOFF') {
                const payload = message.payload;
                if (!payload || !payload.captureId) {
                    sendResponse({ success: false, error: 'Invalid capture payload' });
                    return;
                }
                // Increment count and store last capture receipt
                const { captureCount = 0 } = await chrome.storage.local.get('captureCount');
                await chrome.storage.local.set({
                    captureCount: captureCount + 1,
                    lastCapture: {
                        captureId: payload.captureId,
                        url: payload.url,
                        capturedAt: payload.capturedAt,
                        metadataDigest: payload.metadataDigest,
                    },
                });
                // Set visual confirmation badge temporarily
                await chrome.action.setBadgeText({ text: '✓' });
                await chrome.action.setBadgeBackgroundColor({ color: '#10B981' });
                setTimeout(async () => {
                    await chrome.action.setBadgeText({ text: '' });
                }, 3000);
                sendResponse({
                    success: true,
                    captureId: payload.captureId,
                    metadataDigest: payload.metadataDigest,
                });
                return;
            }
            sendResponse({ success: false, error: `Unhandled action: ${message.action}` });
        }
        catch (err) {
            console.error('[RETRACE Extension] Error in service worker message listener:', err);
            sendResponse({ success: false, error: err instanceof Error ? err.message : String(err) });
        }
    })();
    return true; // Keep channel open for async response
});
