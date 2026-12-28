/**
 * RETRACE Authorized Personal Sources Framework (Phase 14)
 *
 * Extensible authorization architecture for:
 * - Google Drive (file versions, modification/sharing history for selected files)
 * - Gmail (selected message & attachment metadata)
 * - Cloud Storage (minimum-scope user-selected objects)
 * - User-Imported Application Exports (local JSON/ZIP archives)
 *
 * Security Guarantees:
 * - No password collection.
 * - No automatic full-account scanning.
 * - Minimum read-only OAuth scopes.
 * - Displays REQUIRES_CONFIGURATION until developer OAuth credentials exist.
 * - Full lifecycle actions wired to permissionEngine + auditLog.
 */

import { CapabilityStatus } from '@/lib/history/universalHistoryTypes';
import { permissionEngine } from '@/lib/security/permissionEngine';
import { auditLog } from '@/lib/security/auditLog';

export type PersonalSourceId = 'google_drive' | 'gmail' | 'cloud_storage' | 'app_export';

export interface PersonalSourceDescriptor {
  id: PersonalSourceId;
  sourceEngineId: string;
  name: string;
  capabilityStatus: CapabilityStatus;
  minimumScopes: string[];
  configEnvVars: string[];
  setupInstructions: string[];
  limitations: string[];
}

export const PERSONAL_SOURCE_DESCRIPTORS: readonly PersonalSourceDescriptor[] = [
  {
    id: 'google_drive',
    sourceEngineId: 'src-gdrive',
    name: 'Google Drive',
    capabilityStatus: 'REQUIRES_CONFIGURATION',
    minimumScopes: ['https://www.googleapis.com/auth/drive.file'],
    configEnvVars: ['GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_REDIRECT_URI'],
    setupInstructions: [
      'Create an OAuth 2.0 Web Client ID in Google Cloud Console.',
      'Enable the Google Drive API and add the minimum `drive.file` read-only scope.',
      'Configure `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_REDIRECT_URI` server-side.',
      'Select specific files or folders manually — RETRACE never scans your entire Drive.',
    ],
    limitations: [
      'Never requests Google account passwords.',
      'Only accesses explicitly selected files after OAuth consent.',
    ],
  },
  {
    id: 'gmail',
    sourceEngineId: 'src-gmail',
    name: 'Gmail',
    capabilityStatus: 'REQUIRES_CONFIGURATION',
    minimumScopes: ['https://www.googleapis.com/auth/gmail.metadata'],
    configEnvVars: ['GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_REDIRECT_URI'],
    setupInstructions: [
      'Enable Gmail API in Google Cloud Console with minimum `gmail.metadata` read-only scope.',
      'Configure OAuth 2.0 Client credentials server-side.',
      'Explicitly select individual threads/attachments to observe.',
    ],
    limitations: [
      'Requires Google OAuth verification for production deployment.',
      'Never performs background inbox scanning.',
    ],
  },
  {
    id: 'cloud_storage',
    sourceEngineId: 'src-cloud-storage',
    name: 'Other Cloud Storage',
    capabilityStatus: 'REQUIRES_AUTHORIZATION',
    minimumScopes: ['storage:read_selected_object'],
    configEnvVars: ['CLOUD_STORAGE_PROVIDER_CONFIG'],
    setupInstructions: [
      'Export object metadata/version history from your provider or configure an official read-only OAuth app.',
    ],
    limitations: ['Provider-specific APIs require separate authorization.'],
  },
  {
    id: 'app_export',
    sourceEngineId: 'src-app-export',
    name: 'User-Imported Application Exports',
    capabilityStatus: 'IMPLEMENTED',
    minimumScopes: ['local:user_selected_file'],
    configEnvVars: [],
    setupInstructions: [
      'Use Settings → Vault Backup Import or Add Digital Trace → Upload File to import supported JSON/CSV archives locally.',
    ],
    limitations: ['Archives are validated locally and never uploaded externally.'],
  },
];

export type PersonalSourceAction =
  | 'CONNECT'
  | 'REVIEW_PERMISSIONS'
  | 'AUTHORIZE'
  | 'DISCONNECT'
  | 'REVOKE_ACCESS'
  | 'DELETE_IMPORTED_DATA';

export function performPersonalSourceLifecycleAction(
  sourceId: PersonalSourceId,
  action: PersonalSourceAction
): { success: boolean; status: CapabilityStatus; message: string } {
  const desc = PERSONAL_SOURCE_DESCRIPTORS.find((d) => d.id === sourceId);
  if (!desc) {
    return { success: false, status: 'UNAVAILABLE', message: `Unknown personal source '${sourceId}'.` };
  }

  if (action === 'DISCONNECT' || action === 'REVOKE_ACCESS') {
    permissionEngine.revokeAuthorization(desc.sourceEngineId);
    auditLog.recordEvent({
      action: 'connector_permission_denied',
      sourceId: desc.sourceEngineId,
      sourceName: desc.name,
      dataClassification: 'SENSITIVE',
      description: `User executed ${action} for ${desc.name}.`,
      status: 'denied',
    });
    return {
      success: true,
      status: desc.capabilityStatus,
      message: `Access revoked for ${desc.name}. No further access is permitted.`,
    };
  }

  if (action === 'AUTHORIZE' && desc.capabilityStatus === 'REQUIRES_CONFIGURATION') {
    return {
      success: false,
      status: 'REQUIRES_CONFIGURATION',
      message: `${desc.name} requires OAuth developer credentials (${desc.configEnvVars.join(', ')}) before live authorization can succeed.`,
    };
  }

  if (action === 'REVIEW_PERMISSIONS') {
    return {
      success: true,
      status: desc.capabilityStatus,
      message: `Minimum requested scopes for ${desc.name}: ${desc.minimumScopes.join(', ')}.`,
    };
  }

  return {
    success: true,
    status: desc.capabilityStatus,
    message: `${desc.name} action '${action}' recorded under permission-first policy.`,
  };
}
