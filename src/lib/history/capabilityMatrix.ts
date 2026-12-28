/**
 * RETRACE Universal Capability Matrix
 *
 * Truthfully declares what every supported and prepared content/source type
 * can actually retrieve, compare, and analyze.
 * NEVER presents an unsupported or unconfigured feature as operational.
 */

import { HistoryConnectorDescriptor, UniversalContentCategory } from './universalHistoryTypes';

export const UNIVERSAL_CAPABILITY_MATRIX: readonly HistoryConnectorDescriptor[] = [
  {
    id: 'wikipedia_public',
    name: 'Wikipedia Public Articles',
    category: 'wikipedia_article',
    capabilityStatus: 'IMPLEMENTED',
    supportedContentTypes: ['text/html', 'application/json'],
    accessibleHistoricalInfo:
      'Complete publicly accessible revision metadata, timestamps, editor pseudonyms, summaries, byte sizes, tags, article summary, on-demand revision content, and diffs.',
    requiredPermissions: ['wiki:read_metadata', 'wiki:read_revisions'],
    historicalBoundaries: 'Full public revision history from earliest non-deleted revision to latest edit.',
    pagination: {
      mechanism: 'mediawiki_continue',
      pageSize: 500,
      supportsCompleteHistory: true,
      supportsResume: true,
      supportsReverseDirection: true,
    },
    rateLimits: 'Subject to Wikimedia public API etiquette & HTTP 429 backoff.',
    comparison: {
      supportsContentDiff: true,
      supportsMetadataDiff: true,
      supportsVisualSimilarity: false,
      supportsMetricDiff: true,
      supportsTwoFileUpload: false,
    },
    contentRetrievalCapability: 'On-demand historical wikitext/revision content via official MediaWiki API.',
    knownLimitations: [
      'Deleted/suppressed revisions are unavailable via public API.',
      'Editor identity is never inferred beyond public username or IP.',
      'Editing opens official Wikipedia edit page; RETRACE never auto-publishes edits.',
    ],
    costModel: 'free_public_api',
  },
  {
    id: 'github_public',
    name: 'GitHub Public Repositories',
    category: 'github_repository',
    capabilityStatus: 'IMPLEMENTED',
    supportedContentTypes: ['application/vnd.github+json'],
    accessibleHistoricalInfo:
      'Repository metadata, branches, tags, releases, contributors, public issues, public pull requests, paginated commit history, file revision history, and two-commit diffs.',
    requiredPermissions: ['gh:read_commits'],
    historicalBoundaries: 'All publicly accessible commits on selected branch (subject to GitHub unauthenticated rate limits).',
    pagination: {
      mechanism: 'link_header',
      pageSize: 100,
      supportsCompleteHistory: true,
      supportsResume: true,
      supportsReverseDirection: false,
    },
    rateLimits: 'Unauthenticated public API: ~60 requests/hour per IP.',
    comparison: {
      supportsContentDiff: true,
      supportsMetadataDiff: true,
      supportsVisualSimilarity: false,
      supportsMetricDiff: true,
      supportsTwoFileUpload: false,
    },
    contentRetrievalCapability: 'Commit metadata, changed file patches, and file history without cloning or executing code.',
    knownLimitations: [
      'Private repositories are refused without a supported OAuth workflow.',
      'Unauthenticated GitHub API limits bursts to 60 requests/hour.',
      'Does not clone entire repositories or execute repository code.',
    ],
    costModel: 'free_public_api',
  },
  {
    id: 'public_web',
    name: 'Public Websites & Web Archives',
    category: 'public_website',
    capabilityStatus: 'IMPLEMENTED',
    supportedContentTypes: ['text/html'],
    accessibleHistoricalInfo:
      'Current public page metadata, title, description, HTTP headers, user-triggered refresh snapshots, and Internet Archive CDX historical snapshot discovery.',
    requiredPermissions: ['web:inspect_headers'],
    historicalBoundaries: 'Snapshots captured by RETRACE plus publicly indexed Internet Archive snapshots where permitted.',
    pagination: {
      mechanism: 'archive_resume_key',
      pageSize: 100,
      supportsCompleteHistory: true,
      supportsResume: true,
      supportsReverseDirection: false,
    },
    rateLimits: 'Bounded single-page fetches (512 KB cap) and Archive CDX polite rate limiting.',
    comparison: {
      supportsContentDiff: true,
      supportsMetadataDiff: true,
      supportsVisualSimilarity: false,
      supportsMetricDiff: false,
      supportsTwoFileUpload: false,
    },
    contentRetrievalCapability: 'Live HTML metadata (512 KB cap) and Archive CDX snapshot listings via SSRF-guarded proxy.',
    knownLimitations: [
      'Archive snapshots do not represent every historical state of a website.',
      'Does not bypass robots restrictions, login walls, paywalls, or CAPTCHA.',
      'Does not execute third-party JavaScript.',
    ],
    costModel: 'free_public_api',
  },
  {
    id: 'local_image',
    name: 'Local Images (PNG, JPG, JPEG, WEBP, GIF)',
    category: 'image',
    capabilityStatus: 'IMPLEMENTED',
    supportedContentTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
    accessibleHistoricalInfo:
      'Format, size, dimensions, JPEG EXIF camera/software/timestamp metadata (GPS redacted by default), SHA-256 fingerprint, 64-bit dHash perceptual fingerprint, local duplicate/similarity matching.',
    requiredPermissions: ['local:user_selected_file'],
    historicalBoundaries: 'Only metadata present inside provided file and user-supplied versions/observations.',
    pagination: {
      mechanism: 'local_snapshot_append',
      pageSize: 100,
      supportsCompleteHistory: true,
      supportsResume: false,
      supportsReverseDirection: false,
    },
    rateLimits: '100% local in-browser processing (10 MB max per file).',
    comparison: {
      supportsContentDiff: false,
      supportsMetadataDiff: true,
      supportsVisualSimilarity: true,
      supportsMetricDiff: true,
      supportsTwoFileUpload: true,
    },
    contentRetrievalCapability: '100% local Web Crypto SHA-256, binary header/EXIF parser, and canvas dHash.',
    knownLimitations: [
      'Does not perform facial identity recognition.',
      'GPS location metadata is redacted by default unless explicitly inspected.',
      'Never auto-uploads private images for reverse image search.',
      'Perceptual similarity does NOT prove confirmed identity or original ownership.',
    ],
    costModel: 'free_local',
  },
  {
    id: 'local_pdf',
    name: 'PDF Documents',
    category: 'pdf_document',
    capabilityStatus: 'PARTIALLY_IMPLEMENTED',
    supportedContentTypes: ['application/pdf'],
    accessibleHistoricalInfo:
      'File size, SHA-256 digest, PDF version header, estimated page count, basic document info metadata (author/creator/producer/dates), and user-provided two-version comparison.',
    requiredPermissions: ['local:user_selected_file'],
    historicalBoundaries: 'Current provided PDF bytes only; previous versions cannot be recovered from a single file.',
    pagination: {
      mechanism: 'local_snapshot_append',
      pageSize: 100,
      supportsCompleteHistory: true,
      supportsResume: false,
      supportsReverseDirection: false,
    },
    rateLimits: '100% local processing (10 MB max).',
    comparison: {
      supportsContentDiff: true,
      supportsMetadataDiff: true,
      supportsVisualSimilarity: false,
      supportsMetricDiff: true,
      supportsTwoFileUpload: true,
    },
    contentRetrievalCapability: 'Safe local PDF header/info-dictionary parsing without executing embedded JS or scripts.',
    knownLimitations: [
      'Compressed/scanned PDFs require a dedicated OCR/PDF.js engine for full text extraction.',
      'Active PDF scripts and forms are never executed.',
    ],
    costModel: 'free_local',
  },
  {
    id: 'local_docx',
    name: 'Word Documents (DOCX)',
    category: 'word_document',
    capabilityStatus: 'PARTIALLY_IMPLEMENTED',
    supportedContentTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    accessibleHistoricalInfo:
      'File size, SHA-256 digest, ZIP container validation, and user-provided two-version comparison (core metadata & extracted XML text where uncompressed/stored).',
    requiredPermissions: ['local:user_selected_file'],
    historicalBoundaries: 'Current provided file only; macros are never executed.',
    pagination: {
      mechanism: 'local_snapshot_append',
      pageSize: 100,
      supportsCompleteHistory: true,
      supportsResume: false,
      supportsReverseDirection: false,
    },
    rateLimits: '100% local processing (10 MB max).',
    comparison: {
      supportsContentDiff: true,
      supportsMetadataDiff: true,
      supportsVisualSimilarity: false,
      supportsMetricDiff: true,
      supportsTwoFileUpload: true,
    },
    contentRetrievalCapability: 'Local safe ZIP signature inspection; full deflate XML unpacking requires optional DecompressionStream/browser API.',
    knownLimitations: [
      'Macros, scripts, and embedded OLE objects are strictly never executed.',
      'Legacy binary .doc files are metadata/hash only.',
    ],
    costModel: 'free_local',
  },
  {
    id: 'local_text_data',
    name: 'Text, CSV & JSON Files',
    category: 'text_file',
    capabilityStatus: 'IMPLEMENTED',
    supportedContentTypes: ['text/plain', 'text/markdown', 'text/csv', 'application/json'],
    accessibleHistoricalInfo:
      'Full local text inspection, word/line/paragraph counts, CSV row/column schema, JSON key structure, SHA-256 digest, and full before-and-after diffing.',
    requiredPermissions: ['local:user_selected_file'],
    historicalBoundaries: 'All user-provided file versions stored locally.',
    pagination: {
      mechanism: 'local_snapshot_append',
      pageSize: 100,
      supportsCompleteHistory: true,
      supportsResume: false,
      supportsReverseDirection: false,
    },
    rateLimits: '100% local processing (10 MB max).',
    comparison: {
      supportsContentDiff: true,
      supportsMetadataDiff: true,
      supportsVisualSimilarity: false,
      supportsMetricDiff: true,
      supportsTwoFileUpload: true,
    },
    contentRetrievalCapability: 'Complete local parsing and line/row/key diffing.',
    knownLimitations: ['Prior versions cannot be inferred from a single file alone.'],
    costModel: 'free_local',
  },
  {
    id: 'local_media',
    name: 'Video & Audio Files',
    category: 'video_file',
    capabilityStatus: 'PARTIALLY_IMPLEMENTED',
    supportedContentTypes: ['video/mp4', 'video/webm', 'audio/mpeg', 'audio/wav', 'audio/ogg'],
    accessibleHistoricalInfo:
      'Container format detection, file size, SHA-256 fingerprint, browser-local duration/resolution metadata (via HTML media element without upload), and metadata comparison across versions.',
    requiredPermissions: ['local:user_selected_file'],
    historicalBoundaries: 'Local file bytes and user-provided versions only.',
    pagination: {
      mechanism: 'local_snapshot_append',
      pageSize: 100,
      supportsCompleteHistory: true,
      supportsResume: false,
      supportsReverseDirection: false,
    },
    rateLimits: '100% local processing.',
    comparison: {
      supportsContentDiff: false,
      supportsMetadataDiff: true,
      supportsVisualSimilarity: false,
      supportsMetricDiff: true,
      supportsTwoFileUpload: true,
    },
    contentRetrievalCapability: 'Local header/metadata inspection; no cloud transcoding or upload.',
    knownLimitations: [
      'Complete online distribution history cannot be determined from a media file alone.',
      'Browser codec support varies by OS/browser.',
    ],
    costModel: 'free_local',
  },
  {
    id: 'social_media_framework',
    name: 'Social Media Platforms (Instagram, Facebook, YouTube, LinkedIn, X, Reddit)',
    category: 'social_media_post',
    capabilityStatus: 'REQUIRES_CONFIGURATION',
    supportedContentTypes: ['application/json', 'text/csv'],
    accessibleHistoricalInfo:
      'User-provided exports and manually logged engagement snapshots (likes, views, comments, shares, edit history). Exact timestamp lookups report recorded data only.',
    requiredPermissions: ['social:user_export_import', 'social:oauth_read_only'],
    historicalBoundaries: 'Only legitimately exported or RETRACE-recorded timestamped snapshots.',
    pagination: {
      mechanism: 'local_snapshot_append',
      pageSize: 100,
      supportsCompleteHistory: false,
      supportsResume: false,
      supportsReverseDirection: false,
    },
    rateLimits: 'Official platform APIs require developer credentials and platform approval.',
    comparison: {
      supportsContentDiff: false,
      supportsMetadataDiff: true,
      supportsVisualSimilarity: false,
      supportsMetricDiff: true,
      supportsTwoFileUpload: false,
    },
    contentRetrievalCapability: 'Structured user-export/snapshot framework ready; live platform APIs require developer credentials.',
    knownLimitations: [
      'Private accounts and gated posts are never bypassed.',
      'Unrecorded past metrics return "Historical metrics unavailable for this timestamp."',
      'Trend start time is bounded by actual snapshot sampling intervals.',
    ],
    costModel: 'requires_developer_app_or_export',
    externalConfigRequired:
      'Provide official platform API OAuth credentials (e.g., YouTube Data API v3 key, Reddit OAuth app) or import user-downloaded platform exports.',
  },
  {
    id: 'ecommerce_product_framework',
    name: 'E-Commerce Products (Amazon, Flipkart, Croma)',
    category: 'ecommerce_product',
    capabilityStatus: 'REQUIRES_CONFIGURATION',
    supportedContentTypes: ['application/json', 'text/csv'],
    accessibleHistoricalInfo:
      'Product identifier parsing (URL, model, SKU/barcode), user-imported price data, RETRACE-recorded price observations, lowest/highest/average observed price, and variant-safe store comparison.',
    requiredPermissions: ['commerce:user_observation'],
    historicalBoundaries: 'Only recorded or user-imported price observations; never fabricates past prices.',
    pagination: {
      mechanism: 'local_snapshot_append',
      pageSize: 100,
      supportsCompleteHistory: false,
      supportsResume: false,
      supportsReverseDirection: false,
    },
    rateLimits: 'No unauthenticated live scraping performed; respects marketplace ToS and anti-bot controls.',
    comparison: {
      supportsContentDiff: false,
      supportsMetadataDiff: true,
      supportsVisualSimilarity: false,
      supportsMetricDiff: true,
      supportsTwoFileUpload: false,
    },
    contentRetrievalCapability: 'Observation logging, CSV/JSON import, price analytics, and strict variant/currency matching.',
    knownLimitations: [
      'Does not scrape Amazon, Flipkart, or Croma or bypass CAPTCHAs.',
      'Different variants, currencies, or seller conditions are flagged and never merged as identical.',
    ],
    costModel: 'requires_developer_app_or_export',
    externalConfigRequired:
      'Configure official marketplace affiliate/partner APIs (e.g., Amazon PA-API) or record/import price observations manually.',
  },
  {
    id: 'personal_sources_framework',
    name: 'Authorized Personal Sources (Google Drive, Gmail, Cloud Storage)',
    category: 'cloud_storage_file',
    capabilityStatus: 'REQUIRES_AUTHORIZATION',
    supportedContentTypes: ['application/json'],
    accessibleHistoricalInfo:
      'Authorization lifecycle framework (Connect, Review Permissions, Authorize, Disconnect, Revoke, Delete Imported Data) with minimum read-only scopes for user-selected files/messages.',
    requiredPermissions: ['drive.file', 'gmail.metadata'],
    historicalBoundaries: 'Strictly user-selected files/folders/messages after OAuth consent.',
    pagination: {
      mechanism: 'offset_cursor',
      pageSize: 50,
      supportsCompleteHistory: false,
      supportsResume: true,
      supportsReverseDirection: false,
    },
    rateLimits: 'Per-user Google/Cloud provider API quotas.',
    comparison: {
      supportsContentDiff: false,
      supportsMetadataDiff: true,
      supportsVisualSimilarity: false,
      supportsMetricDiff: false,
      supportsTwoFileUpload: false,
    },
    contentRetrievalCapability: 'Framework and permission lifecycle ready; live OAuth requires user-supplied client credentials.',
    knownLimitations: [
      'RETRACE never requests account passwords directly.',
      'Never scans an entire Drive or Gmail account automatically.',
      'Displays REQUIRES_CONFIGURATION until developer OAuth client credentials are provided.',
    ],
    costModel: 'requires_developer_app_or_export',
    externalConfigRequired:
      'Create an OAuth 2.0 Client ID in Google Cloud Console (scopes: drive.file / gmail.metadata) and configure redirect URI.',
  },
  {
    id: 'browser_extension_capture',
    name: 'RETRACE Browser Extension Captures',
    category: 'browser_extension_capture',
    capabilityStatus: 'IMPLEMENTED',
    supportedContentTypes: ['application/json'],
    accessibleHistoricalInfo:
      'User-confirmed public page metadata snapshot (URL, title, description, author, timestamp, metadata digest) captured via minimal-permission Manifest V3 extension.',
    requiredPermissions: ['activeTab', 'scripting', 'storage'],
    historicalBoundaries: 'Explicit user-triggered captures only.',
    pagination: {
      mechanism: 'local_snapshot_append',
      pageSize: 100,
      supportsCompleteHistory: true,
      supportsResume: false,
      supportsReverseDirection: false,
    },
    rateLimits: 'User-initiated only.',
    comparison: {
      supportsContentDiff: false,
      supportsMetadataDiff: true,
      supportsVisualSimilarity: false,
      supportsMetricDiff: false,
      supportsTwoFileUpload: false,
    },
    contentRetrievalCapability: 'Direct validated payload handoff into local IndexedDB vault.',
    knownLimitations: ['Refuses authenticated dashboards, form inputs, cookies, or browsing history.'],
    costModel: 'free_local',
  },
  {
    id: 'imported_app_history',
    name: 'User-Imported Vault & History Archives',
    category: 'imported_app_history',
    capabilityStatus: 'IMPLEMENTED',
    supportedContentTypes: ['application/json'],
    accessibleHistoricalInfo: 'SHA-256 sealed RETRACE backup archives (`retrace-vault-export-v1`) with full schema & checksum verification.',
    requiredPermissions: ['local:user_selected_file'],
    historicalBoundaries: 'All records contained within the validated archive.',
    pagination: {
      mechanism: 'local_snapshot_append',
      pageSize: 100,
      supportsCompleteHistory: true,
      supportsResume: false,
      supportsReverseDirection: false,
    },
    rateLimits: '50 MB maximum archive size.',
    comparison: {
      supportsContentDiff: true,
      supportsMetadataDiff: true,
      supportsVisualSimilarity: false,
      supportsMetricDiff: true,
      supportsTwoFileUpload: false,
    },
    contentRetrievalCapability: 'Complete local validation, deduplication, and atomic import.',
    knownLimitations: ['Tampered archives are rejected with CHECKSUM_MISMATCH.'],
    costModel: 'free_local',
  },
];

export function getCapabilityDescriptorForCategory(
  category: UniversalContentCategory
): HistoryConnectorDescriptor | undefined {
  if (category === 'csv_dataset' || category === 'json_dataset' || category === 'text_file') {
    return UNIVERSAL_CAPABILITY_MATRIX.find((c) => c.id === 'local_text_data');
  }
  if (category === 'audio_file' || category === 'video_file') {
    return UNIVERSAL_CAPABILITY_MATRIX.find((c) => c.id === 'local_media');
  }
  if (category === 'youtube_video' || category === 'social_media_post') {
    return UNIVERSAL_CAPABILITY_MATRIX.find((c) => c.id === 'social_media_framework');
  }
  if (category === 'email_attachment' || category === 'cloud_storage_file') {
    return UNIVERSAL_CAPABILITY_MATRIX.find((c) => c.id === 'personal_sources_framework');
  }
  return UNIVERSAL_CAPABILITY_MATRIX.find((c) => c.category === category);
}
