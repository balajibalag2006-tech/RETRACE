# RETRACE — Universal History Explorer Upgrade Checklist

## Audit Summary (Phase 1)

### Confirmed Issues Identified & Status
| Issue | Location | Status |
|---|---|---|
| IndexedDB version deadlock (`graphStore` v2 vs `traceStore` v6) causing local file ingestion to hang indefinitely at `HASHING` | `src/lib/graph/graphStore.ts`, `src/lib/storage/traceStore.ts` | **FIXED** via unified `src/lib/storage/vaultDb.ts` |
| Double full-file `arrayBuffer()` read & swallowed read error during file validation | `src/lib/traceEngine.ts` | **FIXED** (`slice(0, 64)` header read + single full read + explicit errors) |
| Missing timeout, cancellation, retry, and atomic IDB write rollback in local ingestion | `src/lib/traceEngine.ts`, `src/components/modals/AddTraceModal.tsx` | **FIXED** |
| Corrupted binary headers accepted for `.png`, `.jpg`, `.jpeg`, `.gif`, `.pdf` | `src/lib/security/fileValidator.ts` | **FIXED** |
| Wikipedia hardcoded `MAX_PAGINATION_CYCLES = 5`, `DEFAULT_MAX_REVISIONS = 100`, batch size `50`, default `20` in connector | `src/lib/connectors/wikipedia/client.ts`, `wikipediaConnector.ts` | **FIXED** (batch size 500, `rvcontinue`, `fetchAll`, pause/resume/cancel, explorer helpers) |
| GitHub hardcoded single-page `Math.min(maxCommits || 100, 100)` with no `Link: rel="next"` continuation | `src/lib/connectors/github/client.ts`, `githubConnector.ts` | **FIXED** (true `Link: rel="next"` pagination, `fetchAll`, branch/path, explorer helpers) |
| Public Web connector lacks historical archive snapshot discovery (Internet Archive CDX) | `src/app/api/web-history/route.ts`, `src/lib/connectors/web/archiveClient.ts` | **FIXED** (SSRF-guarded CDX route + closest snapshot matching) |
| Sample extension capture uses empty-string SHA-256 placeholder (`e3b0c442...`) | `src/components/modals/AddTraceModal.tsx` | Audited (demo sample only; clearly labeled) |
| Trace Inspector lacked Universal History Selector, Content Explorer, Compare, Time Machine, Analytics, & multilingual AI Insights | `src/components/history/*`, `src/app/app/trace/page.tsx` | **FIXED** (10-tab Universal History Explorer mounted) |
| Missing local image/document/media analyzers | `src/lib/analyzers/*` | **FIXED** (dimensions, EXIF with GPS redacted, dHash, TXT/CSV/JSON/PDF/DOCX, MP4/WebM/WAV/MP3/OGG/FLAC) |
| Missing social, commerce, and authorized personal-source frameworks | `src/lib/connectors/{social,commerce,personal}/*` | **FIXED** (honest capability descriptors, lifecycle guards, real snapshot analytics) |

---

## Implementation Phases (Order per Phase 23)

- [x] **1. Fix existing local file ingestion bugs** (`vaultDb.ts`, single-read, timeouts, cancel, retry, 17 regression tests)
- [x] **2. Build shared universal history framework & content classification** (`universalHistoryTypes.ts`, `capabilityMatrix.ts`, `historyRetrievalEngine.ts`, `contentClassifier.ts`)
- [x] **3. Upgrade existing Wikipedia, GitHub, and Web connectors** (`rvcontinue` 500/batch + `explorer.ts`, GitHub `Link` pagination + `explorer.ts`, `/api/web-history` + `archiveClient.ts`)
- [x] **4. Implement common history filters, comparison engine, and Time Machine** (`UniversalHistorySelector.tsx`, `comparisonEngine.ts`, `UniversalCompareView.tsx`, `UniversalTimeMachine.tsx`)
- [x] **5. Implement image, document, and video/audio local analyzers** (`imageAnalyzer.ts`, `documentAnalyzer.ts`, `mediaAnalyzer.ts`)
- [x] **6. Implement supported historical archive integrations** (Internet Archive CDX API via SSRF-guarded route `/api/web-history`)
- [x] **7. Implement supported product and social connector frameworks** (`socialFramework.ts`, `productHistory.ts`)
- [x] **8. Implement authorized personal-source connector framework** (`personalSources.ts`)
- [x] **9. Integrate universal analytics, multilingual AI explanations, and upgraded Trace Inspector UI** (`UniversalContentExplorer.tsx`, `UniversalAnalyticsPanel.tsx`, `multilingualQa.ts`, `UniversalAiInsightsPanel.tsx`, `UniversalTraceInspector.tsx`, mounted in `/app/trace`)
- [x] **10. Complete security, test, lint, build, extension build, and live server verification** (394/394 tests, extension built; live Chrome verification remains manual)

---

## Final Capability Matrix (Honest Status)

| Content / Source Type | Status | Real Retrieval / Analysis | Config / Auth | Dependency | Browser Test Status |
|---|---|---|---|---|---|
| Wikipedia Public Articles | **IMPLEMENTED** | Full public revision continuation (500/batch), summary, on-demand content, revert detection, contributor stats, Edit on Wikipedia link | None (anonymous public API) | Free public API | Pending manual browser check |
| GitHub Public Repositories | **IMPLEMENTED** | Multi-page `Link: rel="next"` commits, branches, tags, releases, contributors, two-commit compare diff | None (public repos only; 60 req/hr unauth) | Free public API | Pending manual browser check |
| Public Websites & Web Archives | **IMPLEMENTED** | Live metadata (512 KB cap) + Internet Archive CDX snapshot discovery & closest-date lookup via `/api/web-history` | None (SSRF-guarded) | Free public API | Pending manual browser check |
| Local Images (PNG, JPG, JPEG, WEBP, GIF) | **IMPLEMENTED** | SHA-256, binary dimensions, JPEG EXIF (GPS redacted by default), canvas 64-bit dHash & Hamming similarity | None | Free local | Pending manual browser check |
| Text, CSV & JSON Files | **IMPLEMENTED** | Local parsing, counts/schema, SHA-256, full LCS/key/row two-file comparison | None | Free local | Pending manual browser check |
| PDF Documents | **PARTIALLY_IMPLEMENTED** | Safe static header/page estimate/Info dict metadata + hash; no JS execution or OCR | None | Free local | Pending manual browser check |
| Word Documents (DOCX) | **PARTIALLY_IMPLEMENTED** | Safe OOXML ZIP container check & entry count + hash; no macro execution or deflate text unpack | None | Free local | Pending manual browser check |
| Video & Audio Files | **PARTIALLY_IMPLEMENTED** | Container signature detection + browser media metadata probe (duration/resolution) + hash | None | Free local | Pending manual browser check |
| Social Media (IG, FB, YT, LinkedIn, X, Reddit) | **REQUIRES_CONFIGURATION** | Descriptor framework + user-export/snapshot engagement lookup & growth deltas | Official developer OAuth/API keys or user export | Free/paid per platform | Unit-tested only |
| E-Commerce (Amazon, Flipkart, Croma) | **REQUIRES_CONFIGURATION** | Descriptor framework + manual/imported price observations, min/max/avg, variant/currency guards | Official partner APIs or manual tracking | Free manual / partner API | Unit-tested only |
| Google Drive / Gmail / Cloud Storage | **REQUIRES_AUTHORIZATION** | Full lifecycle framework wired to `permissionEngine` + `auditLog`; minimum scopes | OAuth Client ID & redirect URI | Free developer app | Unit-tested only |
| Browser Extension Captures | **IMPLEMENTED** | Manifest V3 built cleanly (`extension/dist`) with minimal permissions | Load unpacked in Chrome | Free local | Build verified |
| Vault Export / Import Archives | **IMPLEMENTED** | SHA-256 sealed `retrace-vault-export-v1` backup/restore | None | Free local | Unit-tested |

---

## Remaining Limitations & Manual Verification
- Live Chrome browser automation is unavailable in this environment (`DevToolsActivePort` missing). Manual verification in Chrome is required for real photo ingestion, IndexedDB persistence across reload, live Wikipedia/GitHub full-history pagination UI, and Internet Archive snapshot responses.
- Full PDF OCR/compressed-stream extraction and DOCX deflate XML unpacking are documented as `PARTIALLY_IMPLEMENTED` (no heavy third-party parsers added).
- Social media, e-commerce, and personal cloud OAuth live connectors remain honestly labeled `REQUIRES_CONFIGURATION` / `REQUIRES_AUTHORIZATION` until user/developer credentials exist.
