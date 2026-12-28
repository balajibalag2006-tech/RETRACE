# RETRACE Browser Extension (Manifest V3)

Forensic page observation and metadata capture extension for Chromium-based browsers (Chrome, Edge, Brave, Opera).

## Architecture & Security Invariants

1. **Explicit User Trigger**:
   - Zero background surveillance or passive network sniffing.
   - Capture executes ONLY when the user clicks the RETRACE action button and confirms in the popup.
2. **Minimal Permissions**:
   - Declares `activeTab`, `scripting`, and `storage` only.
   - NO `<all_urls>` or wildcard host permissions.
3. **Forensic Metadata Extraction**:
   - Extracts ONLY public `<meta>` and `<link rel="canonical">` elements.
   - Strictly prohibits DOM body harvesting, cookies, credentials, passwords, or form entries.
4. **Epistemic Clarity**:
   - Labeled as user-triggered `OBSERVED` state at the moment of capture.
   - Never claims to prove event truth or page authenticity.

## Installation Instructions (Developer Mode / Unpacked)

1. Open Google Chrome or Microsoft Edge.
2. Navigate to `chrome://extensions/` (or `edge://extensions/`).
3. Toggle the **Developer mode** switch in the top-right corner to **ON**.
4. Click **Load unpacked** in the top-left toolbar.
5. In the file dialog, navigate to the RETRACE repository and select the directory:
   ```
   D:\RETRACE\extension\dist
   ```
6. The extension **RETRACE — Forensic Page Observation** is now installed.
7. Click the Extensions (puzzle piece) icon in your browser toolbar and pin RETRACE.

## Usage Workflow

1. Navigate to any public `http:` or `https:` web page (e.g. `https://en.wikipedia.org/wiki/Digital_forensics`).
2. Click the RETRACE extension icon in the toolbar.
3. Inspect the page domain and protocol.
4. Click **RETRACE THIS**.
5. Review the extracted metadata in the preview screen.
6. Click **Confirm & Review in RETRACE**.
7. Click **Open in RETRACE App** to finalize ingestion into the local Trace Ledger.
