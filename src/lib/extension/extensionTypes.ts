/**
 * RETRACE Web App — Extension Integration Types
 */

import { EpistemicState } from '@/types/security';

export interface ExtensionIncomingPayload {
  version: string;
  captureId: string;
  capturedAt: string;
  url: string;
  canonicalUrl?: string;
  title: string;
  description?: string;
  author?: string;
  publishedTime?: string;
  language?: string;
  sourceId: 'src-extension';
  sourceName?: string;
  metadataDigest: string;
  provenance: {
    extensionVersion: string;
    captureTrigger: 'USER_EXPLICIT_POPUP_CLICK';
    userConfirmed: boolean;
    clientEnvironment?: string;
  };
}

export interface ExtensionValidationResult {
  valid: boolean;
  sanitizedPayload?: ExtensionIncomingPayload;
  error?: string;
  rejectionCode?:
    | 'INVALID_VERSION'
    | 'UNSAFE_URL'
    | 'OVERSIZED_PAYLOAD'
    | 'MALFORMED_FIELDS'
    | 'UNCONFIRMED_CAPTURE'
    | 'PROHIBITED_SOURCE';
}

export interface ExtensionIngestResult {
  success: boolean;
  traceId?: string;
  evidenceId?: string;
  eventId?: string;
  isDuplicate?: boolean;
  epistemicState: EpistemicState;
  error?: string;
}
