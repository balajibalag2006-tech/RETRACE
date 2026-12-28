# Chrome Web Store Listing — RETRACE Extension

## Extension Overview
- **Name**: RETRACE — Forensic Page Observation
- **Short Name**: RETRACE
- **Version**: 1.0.0
- **Primary Category**: Productivity
- **Secondary Category**: Developer Tools
- **Default Language**: English

## Short Description (max 132 chars)
Capture and verify public web page metadata on demand with cryptographic integrity and zero tracking.

## Detailed Description
RETRACE is a digital history and forensic observation platform.

This extension provides an on-demand, user-triggered page observation tool designed for investigators, researchers, journalists, and compliance analysts.

### Key Capabilities
- **Explicit Observation**: Extracts public page metadata (canonical URL, page title, meta description, author, and timestamp) only when you explicitly activate the extension.
- **Cryptographic Fingerprinting**: Calculates local SHA-256 integrity digests of the extracted metadata before transfer.
- **Preview & Consent**: Every capture shows a full preview of extracted fields before submission. You can cancel at any time.
- **Direct App Handoff**: Transfers captured observations to the local-first RETRACE platform for timeline reconstruction and evidence graphing.
- **Zero Surveillance**: No background harvesting, no tracking across websites, no DOM scraping, and no access to private form fields.

## Permissions Justification

| Permission | Technical Requirement | Plain-English Reason for Chrome Web Store Reviewers |
| :--- | :--- | :--- |
| `activeTab` | Access the active tab's URL and title when popup opens | Allows the user to inspect and capture the currently focused web page only when clicking the RETRACE action button. Does not grant background access to other tabs. |
| `scripting` | Execute temporary metadata query on active tab | Allows the extension to read standard `<meta>` and `<link rel="canonical">` tags from the currently viewed document after the user clicks "RETRACE THIS". |
| `storage` | `chrome.storage.local` persistence | Saves local capture receipts and extension settings in the browser sandbox. Never stores passwords or credentials. |

### Host Permissions
None. The extension does not request `<all_urls>` or wildcard domain access.

## Privacy & Data Use Disclosure
- **Personal Data Collected**: None.
- **Authentication Credentials**: Never accessed or collected.
- **Web History**: Never accessed across sites.
- **Single Purpose Compliance**: The extension solely captures user-requested public page metadata on the active tab for forensic audit trail generation in RETRACE.
- **Off-device Transmission**: Transferred only to the user's local RETRACE platform instance (`localhost:3000`) or explicit user export. Zero third-party telemetry.

## Version History
- **1.0.0** (2026-10-12): Initial Manifest V3 release with activeTab minimal permissions, local SHA-256 sealing, preview disclosure flow, and secure local handoff.
