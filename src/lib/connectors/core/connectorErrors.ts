/**
 * RETRACE Connector Error Taxonomy
 *
 * Implements Section 21: Common Error Model.
 * Never expose raw internal stack traces to users.
 * Logs safe diagnostic information only.
 */

import { ConnectorErrorCode } from './connectorTypes';

export class ConnectorError extends Error {
  public readonly code: ConnectorErrorCode;
  public readonly sourceId: string;
  public readonly diagnosticDetails?: string;

  constructor(
    code: ConnectorErrorCode,
    sourceId: string,
    userMessage: string,
    diagnosticDetails?: string
  ) {
    super(userMessage);
    this.name = 'ConnectorError';
    this.code = code;
    this.sourceId = sourceId;
    this.diagnosticDetails = diagnosticDetails;
  }
}

export function createInvalidInputError(sourceId: string, message: string, details?: string): ConnectorError {
  return new ConnectorError('INVALID_INPUT', sourceId, message, details);
}

export function createPermissionDeniedError(sourceId: string, message?: string, scope?: string): ConnectorError {
  const msg = message || `Explicit permission required for source '${sourceId}'${scope ? ` (scope: ${scope})` : ''}.`;
  return new ConnectorError('PERMISSION_DENIED', sourceId, msg, scope);
}

export function createSecurityBlockedError(sourceId: string, message: string, details?: string): ConnectorError {
  return new ConnectorError('SECURITY_BLOCKED', sourceId, message, details);
}

export function createRateLimitedError(sourceId: string, retryAfterSeconds?: number): ConnectorError {
  const msg = retryAfterSeconds
    ? `Source '${sourceId}' rate limit reached. Retry after ${retryAfterSeconds} seconds.`
    : `Source '${sourceId}' rate limit exceeded. Please wait before retrying.`;
  return new ConnectorError('RATE_LIMITED', sourceId, msg);
}

export function createTimeoutError(sourceId: string, timeoutMs: number): ConnectorError {
  return new ConnectorError(
    'TIMEOUT',
    sourceId,
    `Request to source '${sourceId}' timed out after ${timeoutMs / 1000}s.`,
    `Timeout threshold: ${timeoutMs}ms`
  );
}

export function createNetworkError(sourceId: string, message?: string, details?: string): ConnectorError {
  return new ConnectorError(
    'NETWORK_ERROR',
    sourceId,
    message || `Network error communicating with '${sourceId}'.`,
    details
  );
}

export function createNotFoundError(sourceId: string, resourceName: string): ConnectorError {
  return new ConnectorError(
    'NOT_FOUND',
    sourceId,
    `Resource '${resourceName}' was not found on '${sourceId}'. Verify URL or identifier.`,
    `Target: ${resourceName}`
  );
}

export function createUnsupportedSourceError(sourceId: string, type: string): ConnectorError {
  return new ConnectorError(
    'UNSUPPORTED_SOURCE',
    sourceId,
    `Source type '${type}' is not supported by RETRACE.`,
    `Received: ${type}`
  );
}
