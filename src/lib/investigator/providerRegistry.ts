/**
 * RETRACE AI Investigator Provider Architecture & Registry
 * Step 8 Modular Provider Framework
 *
 * Implements a pluggable, provider-independent abstraction layer with:
 * - Deterministic Built-in Engine (100% offline, zero config, default)
 * - Local Model Endpoint Provider (Ollama, LM Studio, etc. via user configuration)
 * - Remote Server-Proxy Provider (server-side credential protection with SSRF safeguards)
 * - Unavailable Provider fallback
 * - Safe error normalization and credential redaction
 */

import { redactSecretString } from '@/lib/security/dataClassification';
import {
  InvestigatorProvider,
  InvestigatorRequest,
  InvestigatorResponse,
  ProviderConfig,
  ProviderMode,
  ProviderCapability,
} from './investigatorTypes';
import { executeDeterministicInvestigation } from './deterministicEngine';
import { formatQuarantinedInvestigationPayload } from './promptDefense';
import { validateAndGroundInvestigatorResponse } from './responseValidator';

/**
 * 1. DETERMINISTIC PROVIDER (Default, Always Available)
 */
export class DeterministicProvider implements InvestigatorProvider {
  id = 'provider-deterministic';
  name = 'RETRACE Deterministic Engine (Offline)';
  mode: ProviderMode = 'DETERMINISTIC';
  capabilities: ProviderCapability = {
    supportsStreaming: false,
    maxContextTokens: 32000,
    supportsJsonSchema: true,
    isLocalOnly: true,
    requiresApiKey: false,
  };

  async testConnection(): Promise<{ ok: boolean; message: string; latencyMs: number }> {
    return {
      ok: true,
      message: 'Deterministic rule engine is built-in and operational (zero external calls).',
      latencyMs: 1,
    };
  }

  async execute(req: InvestigatorRequest): Promise<InvestigatorResponse> {
    const startTime = Date.now();
    const result = executeDeterministicInvestigation(req.mode, req.userPrompt, req.context);
    const durationMs = Date.now() - startTime;

    return {
      result,
      providerMode: 'DETERMINISTIC',
      modelIdentifier: 'retrace-deterministic-v1',
      durationMs,
      warnings: [],
    };
  }
}

/**
 * 2. LOCAL MODEL ENDPOINT PROVIDER (Ollama / Local OpenAI Compatible)
 */
export class LocalEndpointProvider implements InvestigatorProvider {
  id = 'provider-local';
  name = 'Local Model Endpoint (Ollama / LM Studio)';
  mode: ProviderMode = 'LOCAL';
  capabilities: ProviderCapability = {
    supportsStreaming: false,
    maxContextTokens: 16000,
    supportsJsonSchema: true,
    isLocalOnly: true,
    requiresApiKey: false,
  };

  constructor(private config: ProviderConfig) {}

  async testConnection(): Promise<{ ok: boolean; message: string; latencyMs?: number }> {
    const endpoint = this.config.endpointUrl || 'http://localhost:11434';
    const startTime = Date.now();

    try {
      // Test basic connection to local server
      const res = await fetch(`${endpoint}/api/tags`, {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
        signal: AbortSignal.timeout(4000),
      });

      const latencyMs = Date.now() - startTime;
      if (res.ok) {
        return {
          ok: true,
          message: `Connected to local endpoint at ${endpoint} (${latencyMs}ms).`,
          latencyMs,
        };
      }
      return {
        ok: false,
        message: `Endpoint responded with HTTP ${res.status}. Verify local model server is running.`,
      };
    } catch (err: any) {
      return {
        ok: false,
        message: `Could not reach local endpoint at ${endpoint}: ${err.message || 'Connection refused'}. Ensure Ollama/LM Studio is running.`,
      };
    }
  }

  async execute(req: InvestigatorRequest): Promise<InvestigatorResponse> {
    const startTime = Date.now();
    const endpoint = this.config.endpointUrl || 'http://localhost:11434';
    const model = this.config.modelIdentifier || 'llama3.2';

    // Format defensive prompt with untrusted evidence XML isolation
    const quarantinedPrompt = formatQuarantinedInvestigationPayload(
      req.mode,
      req.userPrompt,
      req.context
    );

    try {
      const res = await fetch(`${endpoint}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          prompt: quarantinedPrompt,
          stream: false,
          format: 'json',
        }),
        signal: req.signal || AbortSignal.timeout(this.config.timeoutMs || 25000),
      });

      if (!res.ok) {
        throw new Error(`Local provider returned HTTP ${res.status}: ${res.statusText}`);
      }

      const data = await res.json();
      const rawResponse = data.response || data.text || '';

      const validation = validateAndGroundInvestigatorResponse(
        rawResponse,
        req.mode,
        req.context
      );

      return {
        result: validation.sanitizedResult,
        providerMode: 'LOCAL',
        modelIdentifier: model,
        durationMs: Date.now() - startTime,
        warnings: validation.warnings,
      };
    } catch (err: any) {
      // Normalize error without exposing secrets
      const cleanErr = redactSecretString(err.message || 'Local model execution failed.');
      throw new Error(`[LOCAL_PROVIDER_ERROR] ${cleanErr}`);
    }
  }
}

/**
 * 3. REMOTE SERVER-PROXY PROVIDER
 * Routes requests securely through RETRACE server-side route `/api/investigator`.
 * Keeps credentials entirely on server side and protects against SSRF.
 */
export class RemoteServerProxyProvider implements InvestigatorProvider {
  id = 'provider-remote';
  name = 'Secure Remote AI Provider (Server-Side Proxy)';
  mode: ProviderMode = 'REMOTE';
  capabilities: ProviderCapability = {
    supportsStreaming: false,
    maxContextTokens: 64000,
    supportsJsonSchema: true,
    isLocalOnly: false,
    requiresApiKey: true,
  };

  constructor(private config: ProviderConfig) {}

  async testConnection(): Promise<{ ok: boolean; message: string; latencyMs?: number }> {
    const startTime = Date.now();
    try {
      const res = await fetch('/api/investigator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'test_connection',
          endpointUrl: this.config.endpointUrl,
        }),
        signal: AbortSignal.timeout(8000),
      });

      const latencyMs = Date.now() - startTime;
      const data = await res.json();
      if (res.ok && data.ok) {
        return {
          ok: true,
          message: data.message || 'Remote provider connection verified via server proxy.',
          latencyMs,
        };
      }
      return {
        ok: false,
        message: data.error || `Server proxy reported status ${res.status}.`,
      };
    } catch (err: any) {
      return {
        ok: false,
        message: `Proxy test failed: ${redactSecretString(err.message || 'Network error')}`,
      };
    }
  }

  async execute(req: InvestigatorRequest): Promise<InvestigatorResponse> {
    const startTime = Date.now();
    const quarantinedPrompt = formatQuarantinedInvestigationPayload(
      req.mode,
      req.userPrompt,
      req.context
    );

    try {
      const res = await fetch('/api/investigator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'execute',
          mode: req.mode,
          quarantinedPrompt,
          endpointUrl: this.config.endpointUrl,
          modelIdentifier: this.config.modelIdentifier,
          selectedRecordIds: req.context.selectedRecordIds,
        }),
        signal: req.signal || AbortSignal.timeout(this.config.timeoutMs || 30000),
      });

      if (!res.ok) {
        const errorJson = await res.json().catch(() => ({}));
        throw new Error(
          errorJson.error || `Remote proxy returned HTTP ${res.status}: ${res.statusText}`
        );
      }

      const data = await res.json();
      const rawText = data.rawOutput || data.response || data.text || '';

      const validation = validateAndGroundInvestigatorResponse(
        rawText,
        req.mode,
        req.context
      );

      return {
        result: validation.sanitizedResult,
        providerMode: 'REMOTE',
        modelIdentifier: this.config.modelIdentifier || 'remote-model',
        durationMs: Date.now() - startTime,
        warnings: validation.warnings,
      };
    } catch (err: any) {
      const cleanErr = redactSecretString(err.message || 'Remote AI execution failed.');
      throw new Error(`[REMOTE_PROVIDER_ERROR] ${cleanErr}`);
    }
  }
}

/**
 * 4. UNAVAILABLE PROVIDER
 * Used when a provider is unconfigured, disabled, or unreachable.
 * Safely delegates or explains requirement.
 */
export class UnavailableProvider implements InvestigatorProvider {
  id = 'provider-unavailable';
  name = 'Unavailable / Unconfigured Provider';
  mode: ProviderMode = 'UNAVAILABLE';
  capabilities: ProviderCapability = {
    supportsStreaming: false,
    maxContextTokens: 0,
    supportsJsonSchema: false,
    isLocalOnly: true,
    requiresApiKey: false,
  };

  constructor(private reason = 'No AI provider is currently configured.') {}

  async testConnection(): Promise<{ ok: boolean; message: string }> {
    return {
      ok: false,
      message: this.reason,
    };
  }

  async execute(req: InvestigatorRequest): Promise<InvestigatorResponse> {
    // Falls back gracefully to deterministic engine while alerting user
    const startTime = Date.now();
    const result = executeDeterministicInvestigation(req.mode, req.userPrompt, req.context);
    result.summary = `[DETERMINISTIC FALLBACK] ${this.reason} ${result.summary}`;

    return {
      result,
      providerMode: 'UNAVAILABLE',
      durationMs: Date.now() - startTime,
      warnings: [this.reason, 'Generated results using deterministic rules without AI.'],
    };
  }
}

/**
 * Provider Registry Singleton
 */
class ProviderRegistry {
  private providers: Map<string, InvestigatorProvider> = new Map();
  private activeProviderMode: ProviderMode = 'DETERMINISTIC';
  private localConfig: ProviderConfig = {
    id: 'provider-local',
    name: 'Local Model Endpoint',
    mode: 'LOCAL',
    endpointUrl: 'http://localhost:11434',
    modelIdentifier: 'llama3.2',
    enabled: false,
  };
  private remoteConfig: ProviderConfig = {
    id: 'provider-remote',
    name: 'Secure Remote AI Provider',
    mode: 'REMOTE',
    endpointUrl: '',
    modelIdentifier: 'gpt-4o-mini',
    enabled: false,
  };

  constructor() {
    this.registerProvider(new DeterministicProvider());
    this.registerProvider(new LocalEndpointProvider(this.localConfig));
    this.registerProvider(new RemoteServerProxyProvider(this.remoteConfig));
    this.registerProvider(new UnavailableProvider());
  }

  registerProvider(provider: InvestigatorProvider) {
    this.providers.set(provider.mode, provider);
  }

  setActiveMode(mode: ProviderMode) {
    this.activeProviderMode = mode;
  }

  getActiveMode(): ProviderMode {
    return this.activeProviderMode;
  }

  getActiveProvider(): InvestigatorProvider {
    return this.providers.get(this.activeProviderMode) || new DeterministicProvider();
  }

  getProviderByMode(mode: ProviderMode): InvestigatorProvider {
    return this.providers.get(mode) || new DeterministicProvider();
  }

  getLocalConfig(): ProviderConfig {
    return { ...this.localConfig };
  }

  updateLocalConfig(cfg: Partial<ProviderConfig>) {
    this.localConfig = { ...this.localConfig, ...cfg };
    this.registerProvider(new LocalEndpointProvider(this.localConfig));
  }

  getRemoteConfig(): ProviderConfig {
    return { ...this.remoteConfig };
  }

  updateRemoteConfig(cfg: Partial<ProviderConfig>) {
    this.remoteConfig = { ...this.remoteConfig, ...cfg };
    this.registerProvider(new RemoteServerProxyProvider(this.remoteConfig));
  }
}

export const providerRegistry = new ProviderRegistry();
