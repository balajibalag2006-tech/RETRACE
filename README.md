# RETRACE — Universal Digital Trace & History Intelligence Platform

> **"Reconstruct what happened."**  
> *Secondary Tagline: "Every trace tells a story."*

RETRACE is a local-first, privacy-engineered digital forensics and trace intelligence platform. It provides deterministic historical reconstruction, cryptographic integrity verification, multi-source provenance tracking, timeline time travel, relational graph visualization, and evidence-grounded AI investigations without centralized surveillance or cloud lock-in.

---

## 🏛 System Architecture (Steps 0–10)

1. **Step 0: Foundation & Forensic UI** — Next.js, React, Tailwind CSS dark forensic intelligence design tokens, unified modal architecture, and state-of-the-art visual telemetry.
2. **Step 1: Local-first Trace Engine** — In-browser file parsing (PDF, images, logs), magic-byte classification, Web Crypto SHA-256 hashing, quarantine sandbox, and cascade deletion.
3. **Step 2: Wikipedia Historical Connector** — Direct MediaWiki API connector capturing immutable article revision trees, editor pseudonyms, cryptographic change digests, and provenance records.
4. **Step 3: Trace Graph & Relational Intelligence** — Graph database and canvas visualizer mapping relationships (`derived_from`, `references`, `supersedes`, `same_identity_as`, `conflicts_with`) across evidence items.
5. **Step 4: Multi-Source Connector Framework** — Pluggable connector registry supporting Wikipedia, GitHub, and public HTTP/HTTPS resources under strict permission consent.
6. **Step 5: Universal Trace Object & Identity Intelligence** — Unified entity models, multi-factor identity fingerprinting, automated conflict detection, and deterministic local search.
7. **Step 6: Timeline & Time Machine Engine** — Multi-source chronological alignment, temporal zoom levels (hours to years), difference replay, and forensic snapshot inspection.
8. **Step 7: Evidence Vault & Investigation Cases** — Formal forensic evidence ledger, 5-part epistemic taxonomy (`OBSERVED`, `SOURCE_REPORTED`, `USER_ASSERTED`, `SYSTEM_DERIVED`, `UNKNOWN`), claims ledger, and conflict arbitration.
9. **Step 8: AI Investigator & Reasoning Engine** — 7 deterministic reasoning modes, server-side proxy isolation, prompt injection defenses, XML boundary encapsulation, citation grounding, and strict offline fallback.
10. **Step 9: Browser Extension & Progressive Web App (PWA)** — Manifest V3 Chromium extension with minimal permissions (`activeTab`, `scripting`, `storage`) for user-confirmed page observation, and standalone installable PWA with versioned offline shell (`retrace-shell-v1`) and IndexedDB access.
11. **Step 10: Final Security, Performance & Hardening** — SSRF redirect prevention, dangerous port blocking, vault backup export/import validation, prefers-reduced-motion accessibility, and 337+ automated invariant checks.

---

## 🚀 Quick Start (Local Run)

### Prerequisites
- Node.js 18.18+ or 20+
- Modern Chromium browser (for extension and PWA standalone mode)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment (Optional)
Core platform features operate 100% offline and locally without external keys. To configure optional server-side AI providers:
```bash
cp .env.example .env.local
```

### 3. Run Development Server
```bash
npm run dev
```
Open [http://localhost:3000/app](http://localhost:3000/app) in your browser.

### 4. Run Production Build
```bash
npm run build
npm run start
```

---

## 🧩 Browser Extension Installation

The RETRACE Browser Extension allows one-click, user-confirmed page metadata capture without broad website permissions.

1. Build the extension bundle:
   ```bash
   npx tsx scripts/build-extension.ts
   ```
2. Open your Chromium browser (Chrome, Edge, Brave):
   - Navigate to `chrome://extensions` or `edge://extensions`.
   - Enable **Developer mode** (top-right toggle).
   - Click **Load unpacked**.
   - Select the directory:
     ```
     <repository-root>/extension/dist
     ```
3. Test the extension:
   - Navigate to any public article (e.g. Wikipedia).
   - Click the RETRACE action icon in your toolbar.
   - Click **RETRACE THIS** to inspect the metadata preview.
   - Click **Confirm & Create Observation** to generate the transfer payload.
   - Click **Open in RETRACE App** to ingest into your local vault.

---

## 📱 Progressive Web App (PWA) & Offline Access

RETRACE is an installable PWA with a dedicated offline shell:
1. Open `http://localhost:3000/app` in Chrome or Edge.
2. Click **Install App** in the header navigation or the browser address bar icon.
3. Launch RETRACE from your dock/taskbar as a standalone window.
4. **Offline Mode**: When offline, the app displays an amber offline indicator and continues serving all locally stored traces, evidence records, timeline events, graph nodes, and saved investigation cases from IndexedDB.

---

## 🛡 Security & Privacy Guarantees

- **Local-First Storage**: User traces and evidence records are stored in browser-local IndexedDB (`retrace_local_vault_v1`). Zero telemetry or background data transmission.
- **Minimal Permissions**: The browser extension uses only `activeTab`, `scripting`, and `storage`. It does **NOT** request `<all_urls>`, cookies, browser history, or clipboard access.
- **Epistemic Integrity**: Cryptographic SHA-256 hashes are treated as integrity fingerprints, not proof of real-world authenticity. Captured data is strictly labeled `OBSERVED`.
- **SSRF Defense**: Server-side AI proxy and connector routes reject private subnets (RFC 1918), loopback addresses, cloud metadata endpoints (`169.254.169.254`), non-standard service ports, embedded credentials, and open redirects.
- **Secret Scrubbing**: Investigation exports and loggers automatically scrub API keys, tokens, passwords, and private keys.

---

## 🧪 Verification & Testing

Run the automated invariant verification suite:
```bash
npm test
```
Verifies all 337+ security, trace engine, Wikipedia, graph, connector, identity, timeline, investigation, AI investigator, browser extension, PWA, and production hardening checks.

---

## ⚠️ Known Limitations

1. **Authenticated Pages**: The browser extension explicitly refuses to capture authenticated dashboards or form fields; only public metadata is observed.
2. **Desktop Firefox PWA**: Desktop Firefox does not support the Chromium `beforeinstallprompt` API; users should bookmark `/app` or use Chrome/Edge for standalone desktop windows.
3. **Remote AI Offline**: When offline, remote cloud AI providers display an honest unavailable state while the deterministic reasoning engine remains operational.
