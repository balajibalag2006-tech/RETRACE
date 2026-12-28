/**
 * RETRACE Public Web Metadata Connector Types
 */

import { TraceObject, EvidenceItem, TraceEvent } from '@/types';

export interface WebUrlInfo {
  url: string;
  hostname: string;
  protocol: string;
  canonicalUrl: string;
}

export interface WebRawMetadata {
  url: string;
  finalUrl: string;
  status: number;
  contentType: string;
  contentLength?: number;
  rawHtml?: string;
  headers: Record<string, string>;
  redirectCount: number;
}

export interface WebNormalizedMetadata {
  canonicalUrl: string;
  hostname: string;
  title: string;
  description: string;
  openGraph: {
    title?: string;
    description?: string;
    url?: string;
    siteName?: string;
    type?: string;
  };
  httpStatus: number;
  contentType: string;
  etag?: string;
  lastModified?: string;
  observedAt: string;
}

export interface WebIngestOptions {
  timeoutMs?: number;
  maxSizeBytes?: number;
  signal?: AbortSignal;
}

export interface WebIngestResult {
  success: boolean;
  trace?: TraceObject;
  evidence?: EvidenceItem[];
  events?: TraceEvent[];
  normalizedMetadata?: WebNormalizedMetadata;
  error?: string;
  errorCode?: string;
}
