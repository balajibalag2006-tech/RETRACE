/**
 * RETRACE Connector Permission Helpers
 *
 * Implements Section 19: Granular Permission Validation.
 * "No permission = No access."
 */

import { permissionEngine, PermissionDeniedError } from '@/lib/security/permissionEngine';
import { PermissionScope } from '@/types/security';
import { createPermissionDeniedError } from './connectorErrors';

/**
 * Asserts that all required permission scopes for a connector are granted.
 * Throws a normalized ConnectorError if any scope is missing or revoked.
 */
export function assertConnectorPermissions(
  sourceId: string,
  requiredScopes: PermissionScope[]
): void {
  for (const scope of requiredScopes) {
    try {
      permissionEngine.verifyAccess(sourceId, scope.id);
    } catch (err: unknown) {
      if (err instanceof PermissionDeniedError) {
        throw createPermissionDeniedError(sourceId, err.message, scope.id);
      }
      throw createPermissionDeniedError(sourceId, `Permission verification failed for scope '${scope.id}'.`, scope.id);
    }
  }
}

/**
 * Checks whether all required scopes for a connector are currently granted without throwing.
 */
export function hasConnectorPermissions(
  sourceId: string,
  requiredScopes: PermissionScope[]
): boolean {
  try {
    assertConnectorPermissions(sourceId, requiredScopes);
    return true;
  } catch {
    return false;
  }
}
