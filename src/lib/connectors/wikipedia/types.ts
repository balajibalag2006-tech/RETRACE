/**
 * RETRACE Wikipedia Connector Types
 *
 * Defines raw MediaWiki API response interfaces, parsed URL structures,
 * normalized internal representations, and ingestion parameter types.
 */

export interface WikipediaUrlInfo {
  rawUrl: string;
  canonicalUrl: string;
  hostname: string;
  language: string;
  title: string;
  apiEndpoint: string;
}

/**
 * Raw MediaWiki API response structures (untrusted input).
 */
export interface MediaWikiRevisionRaw {
  revid: number;
  parentid?: number;
  user?: string;
  anon?: boolean;
  timestamp: string;
  size?: number;
  comment?: string;
  minor?: boolean;
  tags?: string[];
  sha1?: string;
}

export interface MediaWikiPageRaw {
  pageid: number;
  ns: number;
  title: string;
  canonicalurl?: string;
  missing?: string | boolean;
  invalid?: string | boolean;
  invalidreason?: string;
  revisions?: MediaWikiRevisionRaw[];
}

export interface MediaWikiQueryResponseRaw {
  batchcomplete?: string | boolean;
  continue?: {
    rvcontinue?: string;
    continue?: string;
  };
  query?: {
    pages?: Record<string, MediaWikiPageRaw>;
  };
  error?: {
    code: string;
    info: string;
  };
}

/**
 * Normalized Wikipedia Data (Safe internal representations).
 */
export interface NormalizedWikipediaRevision {
  revisionId: string;
  parentRevisionId?: string;
  author: string; // 'UNKNOWN' if not provided
  isAnonymous: boolean;
  timestamp: string; // ISO 8601 historical timestamp
  byteSize?: number;
  comment: string; // 'UNKNOWN' if empty/missing
  isMinor: boolean;
  observedAt: string; // RETRACE observation time
}

export interface NormalizedWikipediaPage {
  pageId: string;
  title: string;
  canonicalUrl: string;
  language: string;
  namespace: number;
  earliestRevisionDate: string; // Earliest revision found in retrieved history
  latestRevisionDate: string;
  totalRevisionsRetrieved: number;
  hasMoreRevisions: boolean;
  revisions: NormalizedWikipediaRevision[];
}

export interface WikipediaIngestOptions {
  maxRevisions?: number; // Undefined with fetchAll=true retrieves complete accessible history
  fetchAll?: boolean;
  direction?: 'older' | 'newer';
  resumeToken?: string;
  timeoutMs?: number;    // Default 10000
  rateLimitDelayMs?: number; // Default 150ms polite spacing between batches
  signal?: AbortSignal;
  isPaused?: () => boolean;
  onBatch?: (info: {
    batchNumber: number;
    batchRevisions: MediaWikiRevisionRaw[];
    totalCollected: number;
    resumeToken: string | null;
    hasMore: boolean;
  }) => void | Promise<void>;
}

export type WikipediaErrorCode =
  | 'INVALID_WIKIPEDIA_URL'
  | 'PERMISSION_DENIED'
  | 'PAGE_NOT_FOUND'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'NO_HISTORY_AVAILABLE'
  | 'MALFORMED_RESPONSE'
  | 'FAILED';

export interface WikipediaIngestResult {
  success: boolean;
  trace?: import('@/types').TraceObject;
  events?: import('@/types').TraceEvent[];
  evidence?: import('@/types').EvidenceItem[];
  normalizedPage?: NormalizedWikipediaPage;
  error?: string;
  errorCode?: WikipediaErrorCode;
  isPartialHistory?: boolean;
}
