/**
 * RETRACE Browser Extension Type Definitions & Contracts
 * Manifest V3 Minimal Permissions Forensic Capture
 */

export interface ExtensionProvenance {
  extensionVersion: string;
  captureTrigger: 'USER_EXPLICIT_POPUP_CLICK';
  userConfirmed: boolean;
  clientEnvironment: string;
}

export interface ExtensionCapturedMetadata {
  url: string;
  canonicalUrl?: string;
  title: string;
  description?: string;
  author?: string;
  publishedTime?: string;
  language?: string;
}

export interface ExtensionCapturePayload {
  version: '1.0.0';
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
  sourceName: 'RETRACE Browser Extension';
  metadataDigest: string; // SHA-256 integrity hash of canonical payload
  provenance: ExtensionProvenance;
}

export type ExtensionActionType =
  | 'INSPECT_CURRENT_TAB'
  | 'CAPTURE_PAGE_METADATA'
  | 'CONFIRM_AND_HANDOFF'
  | 'GET_STATUS';

export interface ExtensionMessage<T = unknown> {
  action: ExtensionActionType;
  payload?: T;
  timestamp: string;
  sender?: 'popup' | 'content' | 'background';
}

export interface InspectTabResult {
  supported: boolean;
  url: string;
  title: string;
  domain: string;
  protocol: string;
  rejectionReason?: string;
}

export interface CaptureMetadataResult {
  success: boolean;
  metadata?: ExtensionCapturedMetadata;
  error?: string;
}

export interface HandoffResult {
  success: boolean;
  handoffMethod: 'LOCAL_WEB_APP' | 'CLIPBOARD_BACKUP' | 'TOKEN_URI';
  targetAppUrl: string;
  observationId?: string;
  error?: string;
}
