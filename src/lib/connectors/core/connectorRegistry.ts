/**
 * RETRACE Connector Registry
 *
 * Implements Section 4:
 * - registerConnector()
 * - getConnector()
 * - listConnectors()
 * - findConnectorForInput()
 * - getAvailableConnectors()
 *
 * Guarantees:
 * - Rejects duplicate connector IDs.
 * - Rejects unauthorized source types or capabilities.
 * - Prevents unregistered connectors from executing.
 * - Deterministic, controlled execution.
 */

import {
  TraceConnector,
  isValidSourceType,
  isValidCapability,
} from './connectorTypes';
import { createUnsupportedSourceError } from './connectorErrors';

class ConnectorRegistry {
  private connectors: Map<string, TraceConnector> = new Map();

  /**
   * Registers a validated TraceConnector instance.
   * Throws if duplicate ID or if vocabularies are violated.
   */
  public registerConnector(connector: TraceConnector): void {
    if (!connector || !connector.id) {
      throw new Error('[CONNECTOR_REGISTRY] Cannot register connector with missing ID.');
    }

    if (this.connectors.has(connector.id)) {
      throw new Error(`[CONNECTOR_REGISTRY] Duplicate connector ID detected: '${connector.id}'. Registration rejected.`);
    }

    // Validate controlled source type
    if (!isValidSourceType(connector.sourceType)) {
      throw createUnsupportedSourceError(connector.id, connector.sourceType);
    }

    // Validate controlled capabilities
    for (const cap of connector.capabilities) {
      if (!isValidCapability(cap)) {
        throw new Error(
          `[CONNECTOR_REGISTRY] Connector '${connector.id}' declared invalid capability '${cap}'. Controlled capabilities only.`
        );
      }
    }

    this.connectors.set(connector.id, connector);
  }

  /**
   * Retrieves a connector by its unique identifier.
   */
  public getConnector(id: string): TraceConnector | undefined {
    return this.connectors.get(id);
  }

  /**
   * Lists all registered connectors in deterministic order.
   */
  public listConnectors(): TraceConnector[] {
    return Array.from(this.connectors.values());
  }

  /**
   * Finds the first registered connector whose canHandle(input) returns true.
   */
  public findConnectorForInput(input: unknown): TraceConnector | undefined {
    for (const connector of this.connectors.values()) {
      try {
        if (connector.canHandle(input)) {
          return connector;
        }
      } catch {
        // Defensive: ignore buggy canHandle implementations
      }
    }
    return undefined;
  }

  /**
   * Returns connectors that are currently available for invocation.
   */
  public getAvailableConnectors(): TraceConnector[] {
    return this.listConnectors();
  }

  /**
   * Resets the registry (useful for test isolation).
   */
  public resetRegistry(): void {
    this.connectors.clear();
  }
}

export const connectorRegistry = new ConnectorRegistry();
