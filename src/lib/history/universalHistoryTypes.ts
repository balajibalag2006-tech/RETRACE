/**
 * RETRACE Universal History Explorer — Core Contracts & Types
 *
 * Shared across all connectors, analyzers, history selectors, comparisons,
 * Time Machine views, analytics, and AI explanation panels.
 */

export type CapabilityStatus =
  | 'IMPLEMENTED'
  | 'PARTIALLY_IMPLEMENTED'
  | 'REQUIRES_AUTHORIZATION'
  | 'REQUIRES_CONFIGURATION'
  | 'UNAVAILABLE';

export type UniversalContentCategory =
  | 'wikipedia_article'
  | 'github_repository'
  | 'public_website'
  | 'image'
  | 'pdf_document'
  | 'word_document'
  | 'text_file'
  | 'csv_dataset'
  | 'json_dataset'
  | 'video_file'
  | 'audio_file'
  | 'social_media_post'
  | 'youtube_video'
  | 'ecommerce_product'
  | 'cloud_storage_file'
  | 'email_attachment'
  | 'browser_extension_capture'
  | 'imported_app_history'
  | 'other_digital_object';

export type HistoryStopReason =
  | 'SOURCE_EXHAUSTED'
  | 'USER_CANCELLED'
  | 'USER_PAUSED'
  | 'PERMISSION_REVOKED'
  | 'RATE_LIMITED'
  | 'SOURCE_RESTRICTION'
  | 'OPERATIONAL_LIMIT'
  | 'ERROR';

export interface HistoryPaginationSpec {
  mechanism:
    | 'mediawiki_continue'
    | 'link_header'
    | 'archive_resume_key'
    | 'offset_cursor'
    | 'local_snapshot_append'
    | 'none';
  pageSize: number;
  supportsCompleteHistory: boolean;
  supportsResume: boolean;
  supportsReverseDirection: boolean;
}

export interface HistoryComparisonCapability {
  supportsContentDiff: boolean;
  supportsMetadataDiff: boolean;
  supportsVisualSimilarity: boolean;
  supportsMetricDiff: boolean;
  supportsTwoFileUpload: boolean;
}

export interface HistoryConnectorDescriptor {
  id: string;
  name: string;
  category: UniversalContentCategory;
  capabilityStatus: CapabilityStatus;
  supportedContentTypes: string[];
  accessibleHistoricalInfo: string;
  requiredPermissions: string[];
  historicalBoundaries: string;
  pagination: HistoryPaginationSpec;
  rateLimits: string;
  comparison: HistoryComparisonCapability;
  contentRetrievalCapability: string;
  knownLimitations: string[];
  costModel: 'free_local' | 'free_public_api' | 'requires_developer_app_or_export' | 'unavailable';
  externalConfigRequired?: string;
}

export interface HistoryRetrievalProgress {
  sourceId: string;
  stage: 'initializing' | 'fetching' | 'persisting' | 'paused' | 'completed' | 'cancelled' | 'error';
  recordsCollected: number;
  batchesCompleted: number;
  earliestTimestamp: string | null;
  latestTimestamp: string | null;
  elapsedMs: number;
  hasMore: boolean;
  stopReason?: HistoryStopReason;
  error?: string;
  resumeCursor?: string | null;
  uiDisplayNote?: string;
}

export interface UniversalHistoryFilterState {
  recordWindow:
    | 'latest_10'
    | 'latest_20'
    | 'latest_50'
    | 'latest_100'
    | 'latest_500'
    | 'latest_1000'
    | 'earliest_10'
    | 'earliest_50'
    | 'all'
    | 'custom';
  customCount?: number;
  customDirection?: 'latest' | 'earliest';
  datePreset:
    | 'all_years'
    | 'last_24h'
    | 'last_7d'
    | 'last_30d'
    | 'last_12m'
    | 'specific_date'
    | 'specific_month'
    | 'specific_year'
    | 'custom_range';
  specificDate?: string; // YYYY-MM-DD
  specificTime?: string; // HH:MM
  specificMonth?: string; // YYYY-MM
  specificYear?: string; // YYYY
  rangeStart?: string; // ISO date
  rangeEnd?: string; // ISO date
  source?: string;
  eventType?: string;
  contributor?: string;
  revisionId?: string;
  contentType?: string;
  changeCategory?: 'all' | 'major' | 'minor' | 'revert' | 'addition' | 'removal' | 'metadata';
  evidenceStatus?: string;
  searchQuery?: string;
}

export const DEFAULT_HISTORY_FILTER_STATE: UniversalHistoryFilterState = {
  recordWindow: 'latest_50',
  customCount: 100,
  customDirection: 'latest',
  datePreset: 'all_years',
  changeCategory: 'all',
};

export interface UniversalDiffResult {
  comparisonType: 'CONTENT' | 'METADATA_ONLY' | 'STRUCTURAL' | 'METRIC';
  labelA: string;
  labelB: string;
  timestampA?: string | null;
  timestampB?: string | null;
  summary: {
    added: number;
    removed: number;
    modified: number;
    unchanged: number;
  };
  lines: UniversalDiffLine[];
  warningNotice?: string;
}

export interface UniversalDiffLine {
  kind: 'added' | 'removed' | 'modified' | 'unchanged';
  label: 'ADDED' | 'REMOVED' | 'MODIFIED' | 'UNCHANGED';
  leftLineNumber?: number;
  rightLineNumber?: number;
  key?: string;
  before?: string;
  after?: string;
}

export type TraceInspectorTab =
  | 'overview'
  | 'full_history'
  | 'edit_explorer'
  | 'time_machine'
  | 'compare'
  | 'connections'
  | 'analytics'
  | 'ai_insights'
  | 'evidence'
  | 'advanced';
