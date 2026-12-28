'use client';

import React, { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  UploadCloud,
  ArrowRight,
  ShieldCheck,
  Lock,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
  Copy,
  Check,
  RotateCcw,
  BookOpen,
  Info,
  GitBranch,
  Network,
  Globe,
  Sparkles,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { validateTargetUrl } from '@/lib/security/urlValidator';
import { auditLog } from '@/lib/security/auditLog';
import { processLocalFileArtifact, ProcessFileResult } from '@/lib/traceEngine';
import {
  connectorRegistry,
  wikipediaConnector,
  gitHubConnector,
  publicWebConnector,
  ConnectorLifecycleState,
  ConnectorErrorCode,
  PermissionRequest,
} from '@/lib/connectors';
import { permissionEngine } from '@/lib/security/permissionEngine';
import { TraceCapsule } from '@/components/trace/TraceCapsule';
import { TraceObject, EvidenceItem, TraceEvent, Observation, UniversalObjectType } from '@/types';
import { traceStore } from '@/lib/storage/traceStore';
import { resolveDigitalObjectIdentity } from '@/lib/intelligence/identity';
import { ingestExtensionCapture } from '@/lib/extension/extensionBridge';
import { validateExtensionPayload } from '@/lib/extension/extensionValidator';
import { ExtensionIncomingPayload } from '@/lib/extension/extensionTypes';
import { SocialTracePanel } from '@/components/modals/SocialTracePanel';
import { detectSocialPlatform } from '@/lib/connectors/social/platformDetector';

// Ensure all connectors are registered
import '@/lib/connectors';

export type TraceSourceTab = 'file' | 'wikipedia' | 'github' | 'web' | 'social' | 'extension';

interface AddTraceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTraceCreated?: (trace: TraceObject) => void;
  initialSource?: TraceSourceTab;
}

type ProcessingStep = 'idle' | 'validating' | 'hashing' | 'creating_trace' | 'sealing_evidence' | 'complete';

const FILE_PROCESSING_STEPS = [
  { id: 'validating', label: 'VALIDATING' },
  { id: 'hashing', label: 'HASHING' },
  { id: 'creating_trace', label: 'CREATING TRACE' },
  { id: 'sealing_evidence', label: 'SEALING EVIDENCE' },
  { id: 'complete', label: 'TRACE READY' },
] as const;

function createObservationId(prefix: string): string {
  const nonce = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : 'rnd';
  return `${prefix}-${nonce}`;
}

export function AddTraceModal({ isOpen, onClose, onTraceCreated, initialSource = 'file' }: AddTraceModalProps) {
  const router = useRouter();
  const [prevInitialSource, setPrevInitialSource] = useState<TraceSourceTab>(initialSource);
  const [activeTab, setActiveTab] = useState<TraceSourceTab>(initialSource);

  if (prevInitialSource !== initialSource) {
    setPrevInitialSource(initialSource);
    setActiveTab(initialSource);
  }

  // File processing state
  const [currentStep, setCurrentStep] = useState<ProcessingStep>('idle');
  const [processingError, setProcessingError] = useState<string | null>(null);
  const [processingNotice, setProcessingNotice] = useState<string | null>(null);
  const [failedStep, setFailedStep] = useState<ProcessingStep | null>(null);
  const [canRetryFile, setCanRetryFile] = useState(false);
  const [duplicateDetection, setDuplicateDetection] = useState<{
    detected: boolean;
    existingTrace?: TraceObject;
    sourceType?: TraceSourceTab;
    targetUrl?: string;
  } | null>(null);
  const [completedResult, setCompletedResult] = useState<ProcessFileResult | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);

  // Common Connector execution state
  const [connectorStatus, setConnectorStatus] = useState<ConnectorLifecycleState>('IDLE');
  const [connectorInputUrl, setConnectorInputUrl] = useState('');
  const [inputWarning, setInputWarning] = useState<string | null>(null);
  const [suggestedConnector, setSuggestedConnector] = useState<{ id: string; name: string; tab: TraceSourceTab } | null>(null);
  const [permissionReq, setPermissionReq] = useState<PermissionRequest | null>(null);
  const [connectorTraceResult, setConnectorTraceResult] = useState<{
    trace: TraceObject;
    evidence: EvidenceItem[];
    events: TraceEvent[];
    isPartial?: boolean;
  } | null>(null);
  const [connectorErrorMessage, setConnectorErrorMessage] = useState<string | null>(null);
  const [connectorErrorCode, setConnectorErrorCode] = useState<ConnectorErrorCode | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastFileRef = useRef<File | null>(null);
  const fileAbortControllerRef = useRef<AbortController | null>(null);
  const fileRunIdRef = useRef(0);

  const cancelActiveFileProcessing = (showNotice = false) => {
    fileRunIdRef.current += 1;
    if (fileAbortControllerRef.current) {
      fileAbortControllerRef.current.abort();
      fileAbortControllerRef.current = null;
    }
    setCurrentStep('idle');
    if (showNotice) {
      setProcessingError(null);
      setFailedStep(null);
      setProcessingNotice('Processing cancelled. No trace or evidence record was created.');
      setCanRetryFile(Boolean(lastFileRef.current));
    }
  };

  const resetFileState = (clearLastFile = true) => {
    fileRunIdRef.current += 1;
    if (fileAbortControllerRef.current) {
      fileAbortControllerRef.current.abort();
      fileAbortControllerRef.current = null;
    }
    setCurrentStep('idle');
    setProcessingError(null);
    setProcessingNotice(null);
    setFailedStep(null);
    setCanRetryFile(false);
    setDuplicateDetection(null);
    setCompletedResult(null);
    setCopiedHash(false);
    if (clearLastFile) {
      lastFileRef.current = null;
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const resetConnectorState = () => {
    setConnectorStatus('IDLE');
    setConnectorInputUrl('');
    setInputWarning(null);
    setSuggestedConnector(null);
    setPermissionReq(null);
    setConnectorTraceResult(null);
    setConnectorErrorMessage(null);
    setConnectorErrorCode(null);
    setDuplicateDetection(null);
  };

  // Browser Extension state (Step 9)
  const [extensionPayload, setExtensionPayload] = useState<ExtensionIncomingPayload | null>(null);
  const [extensionRawInput, setExtensionRawInput] = useState('');
  const [extensionError, setExtensionError] = useState<string | null>(null);
  const [extensionIsIngesting, setExtensionIsIngesting] = useState(false);
  const [extensionResultTrace, setExtensionResultTrace] = useState<TraceObject | null>(null);

  const resetExtensionState = () => {
    setExtensionPayload(null);
    setExtensionRawInput('');
    setExtensionError(null);
    setExtensionIsIngesting(false);
    setExtensionResultTrace(null);
  };

  React.useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('import') === 'extension') {
        setActiveTab('extension');
        const rawData = params.get('data');
        if (rawData) {
          const parsed = JSON.parse(decodeURIComponent(rawData));
          const validated = validateExtensionPayload(parsed);
          if (validated.valid && validated.sanitizedPayload) {
            setExtensionPayload(validated.sanitizedPayload);
          } else {
            setExtensionError(validated.error || 'Invalid extension payload.');
          }
        }
      }
    } catch {
      // Ignore URL parsing errors
    }
  }, [isOpen]);

  const handleLoadSampleExtensionCapture = () => {
    const samplePayload: ExtensionIncomingPayload = {
      version: '1.0.0',
      captureId: `cap-ext-${Math.random().toString(36).substring(2, 9)}`,
      capturedAt: new Date().toISOString(),
      url: 'https://en.wikipedia.org/wiki/Digital_forensics',
      canonicalUrl: 'https://en.wikipedia.org/wiki/Digital_forensics',
      title: 'Digital forensics - Wikipedia',
      description: 'Digital forensics is a branch of forensic science encompassing the recovery, investigation, examination, and analysis of material found in digital devices.',
      author: 'Wikipedia contributors',
      publishedTime: new Date(Date.now() - 3600000 * 24).toISOString(),
      language: 'en',
      sourceId: 'src-extension',
      sourceName: 'RETRACE Browser Extension',
      metadataDigest: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      provenance: {
        extensionVersion: '1.0.0',
        captureTrigger: 'USER_EXPLICIT_POPUP_CLICK',
        userConfirmed: true,
        clientEnvironment: typeof navigator !== 'undefined' ? navigator.userAgent : 'Browser Client',
      },
    };
    setExtensionPayload(samplePayload);
    setExtensionError(null);
  };

  const handleParseCustomPayload = (text: string) => {
    setExtensionRawInput(text);
    if (!text.trim()) {
      setExtensionError(null);
      return;
    }
    try {
      const parsed = JSON.parse(text.trim());
      const validated = validateExtensionPayload(parsed);
      if (validated.valid && validated.sanitizedPayload) {
        setExtensionPayload(validated.sanitizedPayload);
        setExtensionError(null);
      } else {
        setExtensionError(validated.error || 'Payload does not meet extension security criteria.');
      }
    } catch {
      setExtensionError('Invalid JSON format. Please paste valid extension capture JSON.');
    }
  };

  const handleConfirmExtensionIngest = async () => {
    if (!extensionPayload) return;
    setExtensionIsIngesting(true);
    setExtensionError(null);
    try {
      const result = await ingestExtensionCapture(extensionPayload);
      if (!result.success || !result.traceId) {
        setExtensionError(result.error || 'Ingestion failed.');
        return;
      }
      const savedTrace = await traceStore.getTraceById(result.traceId);
      if (savedTrace) {
        setExtensionResultTrace(savedTrace);
        onTraceCreated?.(savedTrace);
      }
    } catch (err) {
      setExtensionError(err instanceof Error ? err.message : String(err));
    } finally {
      setExtensionIsIngesting(false);
    }
  };

  const handleModalClose = () => {
    resetFileState();
    resetConnectorState();
    resetExtensionState();
    onClose();
  };

  const handleTabChange = (tab: TraceSourceTab, preserveUrl = false) => {
    const savedUrl = preserveUrl ? connectorInputUrl : '';
    setActiveTab(tab);
    resetConnectorState();
    resetExtensionState();
    if (preserveUrl && savedUrl) {
      setConnectorInputUrl(savedUrl);
    }
  };

  // URL Input validation & connector matching
  const handleUrlInputChange = (val: string, targetSource: 'wikipedia' | 'github' | 'web') => {
    setConnectorInputUrl(val);
    setInputWarning(null);
    setSuggestedConnector(null);

    if (connectorStatus !== 'IDLE') {
      setConnectorStatus('IDLE');
      setPermissionReq(null);
      setConnectorTraceResult(null);
    }

    if (!val.trim()) return;

    // First validate generic URL security (SSRF, protocol)
    const baseVal = validateTargetUrl(val);
    if (!baseVal.valid) {
      setInputWarning(baseVal.reason || 'URL violates security boundary.');
      return;
    }

    // Check if URL is a recognized social media platform (never route to generic Public Web fetcher)
    const socialMatch = detectSocialPlatform(val);
    if (socialMatch.isImpersonationAttempt) {
      setInputWarning(socialMatch.errorReason || 'Impersonating social media domain rejected.');
      return;
    }
    if (socialMatch.detected) {
      setSuggestedConnector({
        id: socialMatch.platform === 'instagram' ? 'instagram_public' : `social_${socialMatch.platform}`,
        name: `${socialMatch.platformLabel} Connector`,
        tab: 'social',
      });
      if (targetSource === 'web') {
        setInputWarning(
          `${socialMatch.platformLabel} URLs cannot be fetched via Public Web due to browser CORS/CSP and platform policies. Switch to the Social tab.`
        );
        return;
      }
    }

    // Check if another connector should handle this input
    const matchedConnector = connectorRegistry.findConnectorForInput(val);
    if (matchedConnector) {
      let matchedTab: TraceSourceTab | null = null;
      if (matchedConnector.id === 'wikipedia_public') matchedTab = 'wikipedia';
      else if (matchedConnector.id === 'github_public') matchedTab = 'github';
      else if (matchedConnector.id === 'instagram_public') matchedTab = 'social';
      else if (matchedConnector.id === 'public_web') matchedTab = 'web';

      if (matchedTab && matchedTab !== targetSource) {
        setSuggestedConnector({
          id: matchedConnector.id,
          name: matchedConnector.name,
          tab: matchedTab,
        });
      }
    }

    // Specific connector validation
    if (targetSource === 'wikipedia') {
      const v = wikipediaConnector.validate(val);
      if (!v.valid) {
        setInputWarning(v.reason || 'Invalid Wikipedia article URL.');
      }
    } else if (targetSource === 'github') {
      const v = gitHubConnector.validate(val);
      if (!v.valid) {
        setInputWarning(v.reason || 'Invalid GitHub repository URL.');
      }
    } else if (targetSource === 'web') {
      const v = publicWebConnector.validate(val);
      if (!v.valid) {
        setInputWarning(v.reason || 'Invalid public HTTPS URL.');
      }
    }
  };

  // Stage 1: Inspect & Request Permission (Step 5 Section 8: Checks for duplicate identity)
  const handleInspectUrl = async (source: 'wikipedia' | 'github' | 'web') => {
    if (!connectorInputUrl.trim()) {
      setInputWarning('Please enter a target URL.');
      return;
    }

    let connector;
    let objType: UniversalObjectType = 'WEB_PAGE';
    let srcType = 'PUBLIC_WEB';
    if (source === 'wikipedia') {
      connector = wikipediaConnector;
      objType = 'WIKIPEDIA_PAGE';
      srcType = 'WIKIPEDIA_PUBLIC';
    } else if (source === 'github') {
      connector = gitHubConnector;
      objType = 'GITHUB_REPOSITORY';
      srcType = 'GITHUB_PUBLIC';
    } else {
      connector = publicWebConnector;
    }

    const val = connector.validate(connectorInputUrl);
    if (!val.valid) {
      setInputWarning(val.reason || 'Invalid URL for this source.');
      return;
    }

    // Step 5 Section 8: Check for duplicate canonical identity or fingerprint before network requests
    const resolved = resolveDigitalObjectIdentity({
      objectType: objType,
      sourceType: srcType,
      url: val.normalizedInput || connectorInputUrl,
    });

    const existingByCanonical = await traceStore.findTraceByCanonicalIdentity(resolved.canonicalIdentity);
    const existingByFingerprint = !existingByCanonical && resolved.identityFingerprint
      ? await traceStore.findTraceByFingerprint(resolved.identityFingerprint)
      : null;
    const existing = existingByCanonical || existingByFingerprint;

    if (existing) {
      setDuplicateDetection({
        detected: true,
        existingTrace: existing,
        sourceType: source,
        targetUrl: val.normalizedInput || connectorInputUrl,
      });
      return;
    }

    setInputWarning(null);
    const req = connector.requestPermission();
    setPermissionReq(req);
    setConnectorStatus('WAITING_FOR_PERMISSION');

    // Audit log: connector permission requested
    auditLog.recordEvent({
      action: 'connector_permission_requested',
      sourceId: req.sourceId,
      sourceName: req.sourceName,
      targetResourceId: val.normalizedInput || connectorInputUrl,
      dataClassification: 'PUBLIC',
      description: `Investigator initiated permission confirmation for ${req.sourceName} target: ${val.normalizedInput || connectorInputUrl}`,
      metadata: {
        connectorId: connector.id,
        targetUrl: val.normalizedInput || connectorInputUrl,
      },
      status: 'success',
    });
  };

  // Step 5 Section 8: Refresh Available Source Data for Existing Trace
  const handleRefreshSourceData = async (
    existingTrace: TraceObject,
    targetUrl: string,
    source: TraceSourceTab
  ) => {
    if (source === 'file') {
      const newObs: Observation = {
        id: createObservationId('obs-file-reobs'),
        traceObjectId: existingTrace.id,
        sourceId: 'USER_PROVIDED',
        sourceName: 'User Provided File Re-Observation',
        capturedAt: new Date().toISOString(),
        sourceEventTime: null,
        evidenceIds: [],
        epistemicState: 'OBSERVED',
        status: 'ACTIVE',
      };
      const updated = await traceStore.addObservationToTrace(existingTrace.id, newObs, [], []);
      setDuplicateDetection(null);
      if (updated && onTraceCreated) onTraceCreated(updated);
      handleOpenExistingTrace(existingTrace.id);
      return;
    }

    let connector;
    let scopes: string[];
    let purpose: string;
    if (source === 'wikipedia') {
      connector = wikipediaConnector;
      scopes = ['wiki:read_metadata', 'wiki:read_revisions'];
      purpose = 'Refresh historical revisions for existing trace';
    } else if (source === 'github') {
      connector = gitHubConnector;
      scopes = ['gh:read_commits'];
      purpose = 'Refresh repository commit history for existing trace';
    } else {
      connector = publicWebConnector;
      scopes = ['web:inspect_headers'];
      purpose = 'Refresh public web headers and metadata for existing trace';
    }

    permissionEngine.grantAuthorization(connector.id, scopes, purpose, 'read_only');
    setDuplicateDetection(null);
    setConnectorStatus('CONNECTING');
    await new Promise((r) => setTimeout(r, 150));
    setConnectorStatus('FETCHING');

    try {
      const result = await connector.trace(targetUrl);
      if (!result.success || !result.data) {
        setConnectorStatus(result.state || 'FAILED');
        setConnectorErrorCode(result.errorCode || 'UNKNOWN_ERROR');
        setConnectorErrorMessage(result.error || 'Failed to complete trace refresh.');
        return;
      }

      const newObs: Observation = {
        id: createObservationId('obs-refresh'),
        traceObjectId: existingTrace.id,
        sourceId: connector.id,
        sourceName: connector.name,
        capturedAt: new Date().toISOString(),
        sourceEventTime:
          result.data.traceObject.createdAt !== 'UNKNOWN' ? result.data.traceObject.createdAt : null,
        evidenceIds: result.data.evidenceItems.map((e) => e.id),
        epistemicState: 'OBSERVED',
        status: 'ACTIVE',
        metadata: result.data.traceObject.metadata,
      };

      const updated = await traceStore.addObservationToTrace(
        existingTrace.id,
        newObs,
        result.data.evidenceItems,
        result.data.timelineEvents
      );

      setConnectorStatus('READY');
      setConnectorTraceResult({
        trace: updated || existingTrace,
        evidence: result.data.evidenceItems,
        events: result.data.timelineEvents,
        isPartial: result.isPartialHistory,
      });

      if (onTraceCreated) {
        onTraceCreated(updated || existingTrace);
      }
    } catch (err) {
      setConnectorStatus('FAILED');
      setConnectorErrorCode('UNKNOWN_ERROR');
      setConnectorErrorMessage(
        err instanceof Error ? err.message : 'Unexpected failure during trace refresh.'
      );
    }
  };

  // Stage 2: Deny Permission
  const handleDenyPermission = (sourceId: string) => {
    permissionEngine.revokeAuthorization(sourceId);
    auditLog.recordEvent({
      action: 'connector_permission_denied',
      sourceId,
      sourceName: permissionReq?.sourceName || sourceId,
      dataClassification: 'PUBLIC',
      description: 'User denied permission request to connect to external source. Trace aborted.',
      status: 'denied',
    });
    setConnectorStatus('ACCESS_DENIED');
  };

  // Stage 3: Authorize and Trace
  const handleAuthorizeAndTrace = async (source: 'wikipedia' | 'github' | 'web') => {
    if (!permissionReq) return;

    let connector;
    let scopes: string[];
    let purpose: string;

    if (source === 'wikipedia') {
      connector = wikipediaConnector;
      scopes = ['wiki:read_metadata', 'wiki:read_revisions'];
      purpose = 'Reconstruct historical revisions of user-provided Wikipedia page';
    } else if (source === 'github') {
      connector = gitHubConnector;
      scopes = ['gh:read_commits'];
      purpose = 'Extract public repository commits and metadata';
    } else {
      connector = publicWebConnector;
      scopes = ['web:inspect_headers'];
      purpose = 'Inspect public web metadata and HTTP response headers';
    }

    // 1. Grant explicit authorization
    permissionEngine.grantAuthorization(
      permissionReq.sourceId,
      scopes,
      purpose,
      'read_only'
    );

    auditLog.recordEvent({
      action: 'connector_permission_granted',
      sourceId: permissionReq.sourceId,
      sourceName: permissionReq.sourceName,
      targetResourceId: connectorInputUrl,
      dataClassification: 'PUBLIC',
      description: `User authorized reading public metadata for ${permissionReq.sourceName}.`,
      metadata: {
        scopes: scopes.join(', '),
        targetUrl: connectorInputUrl,
      },
      status: 'success',
    });

    // 2. Lifecycle transitions
    setConnectorStatus('CONNECTING');
    await new Promise((r) => setTimeout(r, 150));
    setConnectorStatus('FETCHING');

    try {
      const result = await connector.trace(connectorInputUrl);

      if (!result.success || !result.data) {
        setConnectorStatus(result.state || 'FAILED');
        setConnectorErrorCode(result.errorCode || 'UNKNOWN_ERROR');
        setConnectorErrorMessage(result.error || 'Failed to complete trace extraction.');
        return;
      }

      setConnectorStatus('READY');
      setConnectorTraceResult({
        trace: result.data.traceObject,
        evidence: result.data.evidenceItems,
        events: result.data.timelineEvents,
        isPartial: result.isPartialHistory,
      });

      if (onTraceCreated) {
        onTraceCreated(result.data.traceObject);
      }
    } catch (err: unknown) {
      setConnectorStatus('FAILED');
      setConnectorErrorCode('UNKNOWN_ERROR');
      setConnectorErrorMessage(
        err instanceof Error ? err.message : 'Unexpected failure during trace extraction.'
      );
    }
  };

  // Local file selection & processing handler
  const runLocalFileProcessing = async (file: File) => {
    resetFileState(false);
    lastFileRef.current = file;

    const controller = new AbortController();
    fileAbortControllerRef.current = controller;
    const runId = fileRunIdRef.current;

    setCurrentStep('validating');

    try {
      const result = await processLocalFileArtifact(
        file,
        (step) => {
          if (fileRunIdRef.current === runId) {
            setCurrentStep(step);
          }
        },
        { signal: controller.signal }
      );

      if (fileRunIdRef.current !== runId) {
        return;
      }

      if (result.cancelled) {
        setCurrentStep('idle');
        setProcessingNotice('Processing cancelled. No trace or evidence record was created.');
        setCanRetryFile(true);
        return;
      }

      if (result.isDuplicate && result.existingTrace) {
        setDuplicateDetection({
          detected: true,
          existingTrace: result.existingTrace,
        });
        setCurrentStep('idle');
        return;
      }

      if (!result.success || !result.trace) {
        setProcessingError(result.error || 'Failed to process file.');
        setFailedStep(result.step || null);
        setCanRetryFile(true);
        setCurrentStep('idle');
        return;
      }

      setCompletedResult(result);
      setCurrentStep('complete');
      if (onTraceCreated) {
        onTraceCreated(result.trace);
      }
    } catch (err) {
      if (fileRunIdRef.current !== runId) {
        return;
      }
      setProcessingError(err instanceof Error ? err.message : 'Unexpected processing failure');
      setFailedStep('hashing');
      setCanRetryFile(true);
      setCurrentStep('idle');
    } finally {
      if (fileAbortControllerRef.current === controller) {
        fileAbortControllerRef.current = null;
      }
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await runLocalFileProcessing(file);
  };

  const handleRetryLastFile = async () => {
    const file = lastFileRef.current;
    if (!file) return;
    await runLocalFileProcessing(file);
  };

  const handleCopyHash = (hash: string) => {
    navigator.clipboard.writeText(hash);
    setCopiedHash(true);
    setTimeout(() => setCopiedHash(false), 2500);
  };

  const handleOpenExistingTrace = (traceId: string) => {
    handleModalClose();
    router.push(`/app/trace?id=${traceId}`);
  };

  const getFileStepStatus = (stepId: (typeof FILE_PROCESSING_STEPS)[number]['id']) => {
    const stepOrder = ['validating', 'hashing', 'creating_trace', 'sealing_evidence', 'complete'];
    const currentIndex = stepOrder.indexOf(currentStep);
    const stepIndex = stepOrder.indexOf(stepId);

    if (currentIndex > stepIndex) return 'finished';
    if (currentIndex === stepIndex) return 'active';
    return 'pending';
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleModalClose}
      maxWidth="2xl"
      title={
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Add Digital Trace</span>
        </div>
      }
      description="Initialize a new provenance investigation from an authorized digital artifact, public encyclopedia, code repository, or web endpoint."
    >
      <div className="space-y-6">
        {/* Permission Creed Callout */}
        <div className="flex items-start gap-3 p-3.5 rounded-xl bg-emerald-500/5 border border-emerald-500/20 text-xs">
          <ShieldCheck size={16} className="text-emerald-400 mt-0.5 shrink-0" />
          <div className="text-zinc-300">
            <span className="font-semibold text-emerald-300">Permission-First Principle:</span>{' '}
            RETRACE never crawls or ingests data without explicit manual consent. All evidence is cryptographically anchored locally.
          </div>
        </div>

        {/* Source Selector (Section 18: [Upload File] [Wikipedia] [GitHub] [Public Web]) */}
        {currentStep === 'idle' && !completedResult && !duplicateDetection && connectorStatus === 'IDLE' && (
          <div className="space-y-1.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
              Select Ingestion Source:
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-1.5 p-1 bg-zinc-900/90 rounded-xl border border-white/5">
              <button
                type="button"
                onClick={() => handleTabChange('file')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-all ${
                  activeTab === 'file'
                    ? 'bg-zinc-800 text-white shadow-sm border border-white/10'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <UploadCloud size={14} className="text-emerald-400 shrink-0" />
                <span>Upload File</span>
              </button>

              <button
                type="button"
                onClick={() => handleTabChange('wikipedia')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-all ${
                  activeTab === 'wikipedia'
                    ? 'bg-zinc-800 text-white shadow-sm border border-white/10'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <BookOpen size={14} className="text-sky-400 shrink-0" />
                <span>Wikipedia</span>
              </button>

              <button
                type="button"
                onClick={() => handleTabChange('github')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-all ${
                  activeTab === 'github'
                    ? 'bg-zinc-800 text-white shadow-sm border border-white/10'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <GitBranch size={14} className="text-purple-400 shrink-0" />
                <span>GitHub</span>
              </button>

              <button
                type="button"
                onClick={() => handleTabChange('web')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-all ${
                  activeTab === 'web'
                    ? 'bg-zinc-800 text-white shadow-sm border border-white/10'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Network size={14} className="text-amber-400 shrink-0" />
                <span>Public Web</span>
              </button>

              <button
                type="button"
                onClick={() => handleTabChange('social')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-all ${
                  activeTab === 'social'
                    ? 'bg-zinc-800 text-white shadow-sm border border-white/10'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Sparkles size={14} className="text-pink-400 shrink-0" />
                <span>Social</span>
              </button>

              <button
                type="button"
                onClick={() => handleTabChange('extension')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-all ${
                  activeTab === 'extension'
                    ? 'bg-zinc-800 text-white shadow-sm border border-white/10'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Globe size={14} className="text-emerald-400 shrink-0" />
                <span>Extension</span>
              </button>
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* SOURCE 1: LOCAL FILE ARTIFACT */}
        {/* =================================================================== */}
        {activeTab === 'file' && (
          <div className="space-y-4">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileSelected}
              accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.txt,.csv,.json"
              className="hidden"
            />

            {/* Dropzone */}
            {currentStep === 'idle' && !completedResult && !duplicateDetection && (
              <>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="relative border-2 border-dashed border-zinc-700/80 hover:border-emerald-500/50 rounded-2xl p-8 text-center transition-all bg-zinc-900/30 cursor-pointer group"
                >
                  <div className="w-12 h-12 rounded-xl bg-zinc-800/80 group-hover:bg-emerald-500/10 border border-white/10 group-hover:border-emerald-500/30 flex items-center justify-center mx-auto mb-3 text-zinc-300 group-hover:text-emerald-400 transition-colors">
                    <UploadCloud size={24} />
                  </div>
                  <h4 className="text-sm font-semibold text-white">Select or drop artifact file</h4>
                  <p className="text-xs text-zinc-400 mt-1 max-w-sm mx-auto">
                    Supported: PNG, JPG, WEBP, GIF, PDF, TXT, CSV, JSON (max 10MB).
                  </p>
                  <div className="mt-4 flex flex-col sm:flex-row items-center justify-center gap-2 text-[11px] font-mono text-zinc-500">
                    <div className="flex items-center gap-1.5">
                      <Lock size={12} className="text-emerald-400" />
                      <span className="text-zinc-300 font-medium">Processed locally</span>
                    </div>
                    <span className="hidden sm:inline">•</span>
                    <span>Your original file was not uploaded to a third-party service</span>
                  </div>
                  <div className="mt-5">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        fileInputRef.current?.click();
                      }}
                    >
                      Browse Local File
                    </Button>
                  </div>
                </div>

                {processingNotice && (
                  <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <Info size={16} className="text-amber-400 mt-0.5 shrink-0" />
                      <div>
                        <div className="font-semibold text-amber-100">Processing Cancelled</div>
                        <div className="mt-0.5 text-amber-200/90">{processingNotice}</div>
                      </div>
                    </div>
                    {canRetryFile && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleRetryLastFile}
                        className="shrink-0 text-xs border-amber-500/30 text-amber-200 hover:bg-amber-500/10"
                      >
                        <RotateCcw size={12} />
                        <span>Retry</span>
                      </Button>
                    )}
                  </div>
                )}

                {processingError && (
                  <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle size={16} className="text-rose-400 mt-0.5 shrink-0" />
                      <div>
                        <div className="font-semibold text-rose-200">
                          Validation / Processing Error
                          {failedStep && (
                            <span className="ml-2 font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/30 text-rose-300">
                              {failedStep.replace('_', ' ')}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-rose-300/90">{processingError}</div>
                      </div>
                    </div>
                    {canRetryFile && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleRetryLastFile}
                        className="shrink-0 text-xs border-rose-500/30 text-rose-200 hover:bg-rose-500/10"
                      >
                        <RotateCcw size={12} />
                        <span>Retry</span>
                      </Button>
                    )}
                  </div>
                )}
              </>
            )}

            {/* Active File Processing Steps */}
            {currentStep !== 'idle' && currentStep !== 'complete' && (
              <div className="p-8 rounded-2xl bg-[#0e111a] border border-white/10 space-y-6">
                <div className="text-center space-y-1">
                  <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 mb-2">
                    <Loader2 size={20} className="animate-spin" />
                  </div>
                  <h3 className="text-sm font-semibold text-white">Local-First Processing</h3>
                  <p className="text-xs text-zinc-400">
                    Inspecting byte structure and computing cryptographic fingerprint locally.
                  </p>
                </div>

                <div className="space-y-2 max-w-md mx-auto">
                  {FILE_PROCESSING_STEPS.map((step, idx) => {
                    const status = getFileStepStatus(step.id);
                    return (
                      <div
                        key={step.id}
                        className={`flex items-center justify-between p-2.5 rounded-xl border text-xs font-mono transition-all ${
                          status === 'finished'
                            ? 'bg-emerald-500/5 border-emerald-500/20 text-emerald-300'
                            : status === 'active'
                            ? 'bg-white/5 border-emerald-500/40 text-white ring-1 ring-emerald-500/20'
                            : 'bg-zinc-900/30 border-white/5 text-zinc-600'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="text-[10px] text-zinc-500 w-4">0{idx + 1}</span>
                          <span>{step.label}</span>
                        </div>
                        <div>
                          {status === 'finished' && <Check size={14} className="text-emerald-400" />}
                          {status === 'active' && <Loader2 size={14} className="animate-spin text-emerald-400" />}
                          {status === 'pending' && <span className="text-[10px] text-zinc-600">•</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex justify-center pt-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => cancelActiveFileProcessing(true)}
                    className="text-xs text-zinc-400 hover:text-white"
                  >
                    Cancel Processing
                  </Button>
                </div>
              </div>
            )}

            {/* Duplicate File Detected */}
            {duplicateDetection?.detected && duplicateDetection.existingTrace && (
              <div className="p-6 rounded-2xl bg-amber-500/5 border border-amber-500/30 space-y-5">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                    <AlertTriangle size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white">Existing Trace Found</h3>
                    <p className="text-xs text-amber-200/90 mt-1">
                      A trace record with this exact SHA-256 integrity fingerprint is already stored in your local vault.
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-2 text-xs font-mono">
                  <div className="flex justify-between text-zinc-400">
                    <span>DISPLAY NAME:</span>
                    <span className="text-white font-semibold truncate max-w-[200px]">
                      {duplicateDetection.existingTrace.displayName || duplicateDetection.existingTrace.name}
                    </span>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>FIRST OBSERVED:</span>
                    <span className="text-zinc-300">
                      {duplicateDetection.existingTrace.firstObservedAt || duplicateDetection.existingTrace.capturedAt}
                    </span>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>LAST OBSERVED:</span>
                    <span className="text-zinc-300">
                      {duplicateDetection.existingTrace.lastObservedAt || duplicateDetection.existingTrace.capturedAt}
                    </span>
                  </div>
                  <div className="space-y-1 pt-1 border-t border-white/5">
                    <div className="flex justify-between text-[10px] text-zinc-500">
                      <span>SHA-256 INTEGRITY FINGERPRINT</span>
                      <button
                        onClick={() => handleCopyHash(duplicateDetection.existingTrace!.sha256 || '')}
                        className="text-zinc-400 hover:text-white"
                      >
                        {copiedHash ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <div className="text-[11px] text-emerald-400 break-all select-all">
                      {duplicateDetection.existingTrace.sha256}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-2">
                  <Button variant="ghost" size="sm" onClick={() => resetFileState()}>
                    Cancel
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      handleRefreshSourceData(duplicateDetection.existingTrace!, '', 'file')
                    }
                    className="text-xs flex items-center gap-1.5 text-sky-400 border-sky-500/30 hover:bg-sky-500/10"
                  >
                    <RotateCcw size={13} />
                    <span>Refresh Available Source Data</span>
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => handleOpenExistingTrace(duplicateDetection.existingTrace!.id)}
                  >
                    <span>Open Existing Trace</span>
                    <ArrowRight size={13} />
                  </Button>
                </div>
              </div>
            )}

            {/* File Trace Complete */}
            {currentStep === 'complete' && completedResult?.trace && (
              <div className="space-y-4">
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                    <span className="font-semibold">Trace created.</span>
                  </div>
                  <span className="text-[11px] font-mono text-emerald-400/80">
                    Local vault sealed
                    {typeof completedResult.durationMs === 'number'
                      ? ` (${Math.round(completedResult.durationMs)}ms)`
                      : ''}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-black/40 border border-white/5 space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                    <span>SHA-256 INTEGRITY FINGERPRINT</span>
                    <button
                      onClick={() => handleCopyHash(completedResult.trace!.sha256 || '')}
                      className="text-zinc-400 hover:text-white transition-colors flex items-center gap-1"
                    >
                      {copiedHash ? (
                        <span className="text-emerald-400 flex items-center gap-1">
                          <Check size={11} /> Copied
                        </span>
                      ) : (
                        <span className="flex items-center gap-1">
                          <Copy size={11} /> Copy Hash
                        </span>
                      )}
                    </button>
                  </div>
                  <div className="font-mono text-xs text-emerald-400 break-all select-all">
                    {completedResult.trace.sha256}
                  </div>
                </div>

                <TraceCapsule
                  trace={completedResult.trace}
                  eventsCount={1}
                  evidenceCount={1}
                  onViewTimeline={() => {
                    handleModalClose();
                    router.push(`/app/timeline?traceId=${completedResult.trace!.id}`);
                  }}
                  onViewEvidence={() => {
                    handleModalClose();
                    router.push(`/app/evidence?traceId=${completedResult.trace!.id}`);
                  }}
                />

                <div className="flex items-center justify-between pt-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => resetFileState()}
                    className="text-xs text-zinc-400 hover:text-white"
                  >
                    <RotateCcw size={13} />
                    <span>Upload Another File</span>
                  </Button>
                  <Button variant="secondary" size="sm" onClick={handleModalClose}>
                    Done
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* =================================================================== */}
        {/* SOURCE 5: SOCIAL MEDIA / INSTAGRAM CONNECTOR */}
        {/* =================================================================== */}
        {activeTab === 'social' && (
          <SocialTracePanel
            initialUrl={connectorInputUrl}
            onTraceCreated={(t) => {
              onTraceCreated?.(t);
            }}
            onClose={handleModalClose}
          />
        )}

        {/* =================================================================== */}
        {/* COMMON CONNECTOR FLOW FOR WIKIPEDIA, GITHUB, AND PUBLIC WEB */}
        {/* =================================================================== */}
        {(activeTab === 'wikipedia' || activeTab === 'github' || activeTab === 'web') && (
          <div className="space-y-4">
            {/* Step 5 Section 8: Duplicate Detected for Connector Target */}
            {duplicateDetection?.detected && duplicateDetection.existingTrace && (
              <div className="p-6 rounded-2xl bg-amber-500/5 border border-amber-500/30 space-y-5">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                    <AlertTriangle size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white">Existing Trace Found</h3>
                    <p className="text-xs text-amber-200/90 mt-1">
                      A trace record representing this exact digital object is already stored in your local vault.
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-2 text-xs font-mono">
                  <div className="flex justify-between text-zinc-400">
                    <span>DISPLAY NAME:</span>
                    <span className="text-white font-semibold truncate max-w-[260px]">
                      {duplicateDetection.existingTrace.displayName || duplicateDetection.existingTrace.name}
                    </span>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>OBJECT IDENTITY:</span>
                    <span className="text-sky-300 font-semibold truncate max-w-[260px]">
                      {duplicateDetection.existingTrace.canonicalIdentity || 'UNKNOWN'}
                    </span>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>FIRST OBSERVED:</span>
                    <span className="text-zinc-300">
                      {duplicateDetection.existingTrace.firstObservedAt || duplicateDetection.existingTrace.capturedAt}
                    </span>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>LAST OBSERVED:</span>
                    <span className="text-zinc-300">
                      {duplicateDetection.existingTrace.lastObservedAt || duplicateDetection.existingTrace.capturedAt}
                    </span>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>OBSERVATION COUNT:</span>
                    <span className="text-emerald-400 font-bold">
                      {duplicateDetection.existingTrace.observationCount || 1}
                    </span>
                  </div>
                  {duplicateDetection.existingTrace.identityFingerprint && (
                    <div className="space-y-1 pt-1 border-t border-white/5">
                      <div className="flex justify-between text-[10px] text-zinc-500">
                        <span>IDENTITY FINGERPRINT</span>
                      </div>
                      <div className="text-[11px] text-zinc-300 break-all select-all font-mono">
                        {duplicateDetection.existingTrace.identityFingerprint}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-2">
                  <Button variant="ghost" size="sm" onClick={() => setDuplicateDetection(null)}>
                    Cancel
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      handleRefreshSourceData(
                        duplicateDetection.existingTrace!,
                        duplicateDetection.targetUrl || connectorInputUrl,
                        activeTab
                      )
                    }
                    className="text-xs flex items-center gap-1.5 text-sky-400 border-sky-500/30 hover:bg-sky-500/10"
                  >
                    <RotateCcw size={13} />
                    <span>Refresh Available Source Data</span>
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => handleOpenExistingTrace(duplicateDetection.existingTrace!.id)}
                  >
                    <span>Open Existing Trace</span>
                    <ArrowRight size={13} />
                  </Button>
                </div>
              </div>
            )}

            {/* STAGE 1: INPUT URL */}
            {connectorStatus === 'IDLE' && (!duplicateDetection?.detected) && (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-zinc-300">
                      {activeTab === 'wikipedia' && 'Wikipedia Article URL'}
                      {activeTab === 'github' && 'Public GitHub Repository URL'}
                      {activeTab === 'web' && 'Public HTTPS Webpage URL'}
                    </label>
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                        activeTab === 'wikipedia'
                          ? 'text-sky-400 bg-sky-500/10 border-sky-500/20'
                          : activeTab === 'github'
                          ? 'text-purple-400 bg-purple-500/10 border-purple-500/20'
                          : 'text-amber-400 bg-amber-500/10 border-amber-500/20'
                      }`}
                    >
                      {activeTab === 'wikipedia' && 'WIKIPEDIA_PUBLIC'}
                      {activeTab === 'github' && 'GITHUB_PUBLIC'}
                      {activeTab === 'web' && 'PUBLIC_WEB'}
                    </span>
                  </div>

                  <input
                    type="url"
                    placeholder={
                      activeTab === 'wikipedia'
                        ? 'https://en.wikipedia.org/wiki/Artificial_intelligence'
                        : activeTab === 'github'
                        ? 'https://github.com/microsoft/vscode'
                        : 'https://example.com/project'
                    }
                    value={connectorInputUrl}
                    onChange={(e) => handleUrlInputChange(e.target.value, activeTab)}
                    className={`w-full bg-zinc-900/90 border rounded-xl px-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none font-mono ${
                      inputWarning
                        ? 'border-rose-500/60 focus:ring-1 focus:ring-rose-500'
                        : 'border-white/10 focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/60'
                    }`}
                  />

                  {inputWarning && (
                    <div className="mt-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
                      <XCircle size={15} className="text-rose-400 shrink-0" />
                      <span>{inputWarning}</span>
                    </div>
                  )}

                  {/* Suggest switching if URL matches another connector */}
                  {suggestedConnector && (
                    <div className="mt-2 p-3 rounded-xl bg-sky-500/10 border border-sky-500/30 text-xs text-sky-300 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Info size={14} className="text-sky-400 shrink-0" />
                        <span>This URL matches the {suggestedConnector.name}. Switch source tab?</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleTabChange(suggestedConnector.tab, true)}
                        className="underline font-semibold hover:text-white text-xs font-mono ml-2 shrink-0"
                      >
                        Switch to {suggestedConnector.tab.toUpperCase()}
                      </button>
                    </div>
                  )}
                </div>

                {/* Quick Examples */}
                <div className="space-y-1.5">
                  <div className="text-[10px] font-mono uppercase text-zinc-500">Quick Test Examples:</div>
                  <div className="flex flex-wrap gap-2">
                    {activeTab === 'wikipedia' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            handleUrlInputChange(
                              'https://en.wikipedia.org/wiki/Artificial_intelligence',
                              'wikipedia'
                            )
                          }
                          className="text-xs font-mono bg-zinc-900 hover:bg-zinc-800 text-sky-300 border border-white/5 hover:border-sky-500/30 px-2.5 py-1 rounded-lg transition-all"
                        >
                          Artificial_intelligence
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleUrlInputChange(
                              'https://en.wikipedia.org/wiki/Cryptography',
                              'wikipedia'
                            )
                          }
                          className="text-xs font-mono bg-zinc-900 hover:bg-zinc-800 text-sky-300 border border-white/5 hover:border-sky-500/30 px-2.5 py-1 rounded-lg transition-all"
                        >
                          Cryptography
                        </button>
                      </>
                    )}

                    {activeTab === 'github' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            handleUrlInputChange('https://github.com/microsoft/vscode', 'github')
                          }
                          className="text-xs font-mono bg-zinc-900 hover:bg-zinc-800 text-purple-300 border border-white/5 hover:border-purple-500/30 px-2.5 py-1 rounded-lg transition-all"
                        >
                          microsoft/vscode
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleUrlInputChange('https://github.com/openai/openai-python', 'github')
                          }
                          className="text-xs font-mono bg-zinc-900 hover:bg-zinc-800 text-purple-300 border border-white/5 hover:border-purple-500/30 px-2.5 py-1 rounded-lg transition-all"
                        >
                          openai/openai-python
                        </button>
                      </>
                    )}

                    {activeTab === 'web' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            handleUrlInputChange('https://w3.org/TR/prov-overview', 'web')
                          }
                          className="text-xs font-mono bg-zinc-900 hover:bg-zinc-800 text-amber-300 border border-white/5 hover:border-amber-500/30 px-2.5 py-1 rounded-lg transition-all"
                        >
                          w3.org/TR/prov-overview
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleUrlInputChange('https://developer.mozilla.org', 'web')
                          }
                          className="text-xs font-mono bg-zinc-900 hover:bg-zinc-800 text-amber-300 border border-white/5 hover:border-amber-500/30 px-2.5 py-1 rounded-lg transition-all"
                        >
                          developer.mozilla.org
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Granular Source Limitations & Guarantees */}
                <div className="p-3.5 rounded-xl bg-zinc-900/50 border border-white/5 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-zinc-300">
                    <span className="text-zinc-400">Connection Model:</span>
                    <span className="font-mono text-zinc-200">Explicit per-trace authorization</span>
                  </div>
                  <div className="flex items-center justify-between text-zinc-300">
                    <span className="text-zinc-400">Data Boundary:</span>
                    <span className="font-mono text-emerald-400">
                      {activeTab === 'wikipedia' && 'Public MediaWiki API only (no account needed)'}
                      {activeTab === 'github' && 'Public repository only (no token/login required)'}
                      {activeTab === 'web' && 'Single URL metadata only (zero crawling)'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-zinc-300">
                    <span className="text-zinc-400">SSRF & Intranet Filter:</span>
                    <span className="font-mono text-emerald-400">Active & Enforced (Localhost/RFC1918 blocked)</span>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() => handleInspectUrl(activeTab)}
                    disabled={!connectorInputUrl.trim() || Boolean(inputWarning)}
                  >
                    <span>Inspect & Connect</span>
                    <ArrowRight size={14} />
                  </Button>
                </div>
              </div>
            )}

            {/* STAGE 2: WAITING_FOR_PERMISSION (Explicit Granular Consent) */}
            {connectorStatus === 'WAITING_FOR_PERMISSION' && permissionReq && (
              <div className="p-6 rounded-2xl bg-gradient-to-b from-[#121622] to-[#0c0e17] border border-white/15 space-y-5 shadow-2xl">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                    {activeTab === 'wikipedia' && <BookOpen size={20} className="text-sky-400" />}
                    {activeTab === 'github' && <GitBranch size={20} className="text-purple-400" />}
                    {activeTab === 'web' && <Network size={20} className="text-amber-400" />}
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-white">
                      Authorize {permissionReq.sourceName}?
                    </h3>
                    <p className="text-xs text-zinc-300 mt-1">
                      {permissionReq.userConsentPrompt}
                    </p>
                  </div>
                </div>

                {/* Target URL Card */}
                <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-2 text-xs font-mono">
                  <div className="flex justify-between text-zinc-400">
                    <span>Target URL:</span>
                    <span className="text-white font-semibold truncate max-w-[280px]">
                      {connectorInputUrl}
                    </span>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>Access Model:</span>
                    <span className="text-emerald-400 font-semibold">{permissionReq.accessModel}</span>
                  </div>
                </div>

                {/* What Will Be Accessed */}
                <div className="space-y-1.5">
                  <div className="text-[10px] font-mono uppercase text-zinc-400 tracking-wider">
                    What Will Be Accessed:
                  </div>
                  <ul className="space-y-1.5 p-3 rounded-xl bg-zinc-900/60 border border-white/5 text-xs text-emerald-300">
                    {permissionReq.whatWillBeAccessed.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2 size={14} className="text-emerald-400 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* What Will NOT Be Accessed */}
                <div className="space-y-1.5">
                  <div className="text-[10px] font-mono uppercase text-zinc-400 tracking-wider">
                    What Will NOT Be Accessed:
                  </div>
                  <ul className="space-y-1.5 p-3 rounded-xl bg-zinc-900/60 border border-white/5 text-xs text-zinc-400">
                    {permissionReq.whatWillNotBeAccessed.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <Lock size={14} className="text-rose-400 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleDenyPermission(permissionReq.sourceId)}
                  >
                    Cancel / Deny
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => handleAuthorizeAndTrace(activeTab)}
                  >
                    <span>Authorize & Ingest Trace</span>
                    <ArrowRight size={13} />
                  </Button>
                </div>
              </div>
            )}

            {/* STAGE 3: ACCESS DENIED */}
            {connectorStatus === 'ACCESS_DENIED' && (
              <div className="p-6 rounded-2xl bg-rose-500/5 border border-rose-500/30 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
                    <Lock size={20} />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white">Access Denied</h3>
                    <p className="text-xs text-rose-300/90 mt-1">
                      Connection aborted. In accordance with the &quot;No permission = No access&quot; invariant, no network requests were dispatched and no trace was created.
                    </p>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" size="sm" onClick={resetConnectorState}>
                    <span>Try Another URL</span>
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setConnectorStatus('WAITING_FOR_PERMISSION')}
                  >
                    <span>Authorize Now</span>
                  </Button>
                </div>
              </div>
            )}

            {/* STAGE 4: PROCESSING / FETCHING PROGRESS */}
            {['CONNECTING', 'FETCHING', 'NORMALIZING', 'CREATING_TRACE'].includes(
              connectorStatus
            ) && (
              <div className="p-6 rounded-2xl bg-zinc-900/40 border border-white/10 space-y-5">
                <div className="text-center space-y-2">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mx-auto text-emerald-400">
                    <Loader2 size={20} className="animate-spin" />
                  </div>
                  <h3 className="text-sm font-semibold text-white">
                    {activeTab === 'wikipedia' && 'Reconstructing Wikipedia Revision History'}
                    {activeTab === 'github' && 'Ingesting GitHub Repository & Commit Tree'}
                    {activeTab === 'web' && 'Inspecting Public Webpage Metadata'}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Executing bounded network request and sealing evidence in local sandbox.
                  </p>
                </div>

                <div className="space-y-2 max-w-md mx-auto font-mono text-xs">
                  <div className="p-2.5 rounded-xl border bg-emerald-500/5 border-emerald-500/20 text-emerald-300 flex items-center justify-between">
                    <span>01 VALIDATING TARGET BOUNDARY</span>
                    <Check size={14} className="text-emerald-400" />
                  </div>
                  <div className="p-2.5 rounded-xl border bg-emerald-500/5 border-emerald-500/20 text-emerald-300 flex items-center justify-between">
                    <span>02 EXPLICIT PERMISSION VERIFIED</span>
                    <Check size={14} className="text-emerald-400" />
                  </div>
                  <div className="p-2.5 rounded-xl border bg-white/5 border-emerald-500/40 text-white flex items-center justify-between">
                    <span>03 BOUNDED PAYLOAD EXTRACTION</span>
                    <Loader2 size={14} className="animate-spin text-emerald-400" />
                  </div>
                </div>
              </div>
            )}

            {/* STAGE 5: TRACE READY */}
            {connectorStatus === 'READY' && connectorTraceResult?.trace && (
              <div className="space-y-4">
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                    <span className="font-semibold">
                      {activeTab === 'wikipedia' && 'Wikipedia Trace Ready.'}
                      {activeTab === 'github' && 'GitHub Repository Trace Ready.'}
                      {activeTab === 'web' && 'Public Web Metadata Sealed.'}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-emerald-400/80">
                    {connectorTraceResult.evidence.length} evidence records sealed
                  </span>
                </div>

                {connectorTraceResult.isPartial && (
                  <div className="p-2.5 rounded-xl bg-sky-500/5 border border-sky-500/20 text-xs text-sky-300 flex items-center gap-2">
                    <Info size={14} className="text-sky-400 shrink-0" />
                    <span>Bounded history limit applied (showing up to 100 retrieved records).</span>
                  </div>
                )}

                <TraceCapsule
                  trace={connectorTraceResult.trace}
                  eventsCount={connectorTraceResult.events.length}
                  evidenceCount={connectorTraceResult.evidence.length}
                  onViewTimeline={() => {
                    handleModalClose();
                    router.push(`/app/timeline?traceId=${connectorTraceResult.trace.id}`);
                  }}
                  onViewEvidence={() => {
                    handleModalClose();
                    router.push(`/app/evidence?traceId=${connectorTraceResult.trace.id}`);
                  }}
                />

                <div className="flex items-center justify-between pt-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={resetConnectorState}
                    className="text-xs text-zinc-400 hover:text-white"
                  >
                    <RotateCcw size={13} />
                    <span>Trace Another Target</span>
                  </Button>
                  <Button variant="secondary" size="sm" onClick={handleModalClose}>
                    Done
                  </Button>
                </div>
              </div>
            )}

            {/* STAGE 6: ERRORS */}
            {[
              'NETWORK_ERROR',
              'RATE_LIMITED',
              'INVALID_INPUT',
              'SECURITY_BLOCKED',
              'FAILED',
            ].includes(connectorStatus) && (
              <div className="p-6 rounded-2xl bg-rose-500/5 border border-rose-500/30 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
                    <XCircle size={20} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-white">Trace Ingestion Failed</h3>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-500/10 text-rose-300 border border-rose-500/20">
                        {connectorErrorCode || connectorStatus}
                      </span>
                    </div>
                    <p className="text-xs text-rose-300/90 mt-1">
                      {connectorErrorMessage || 'Unable to complete trace extraction.'}
                    </p>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" size="sm" onClick={resetConnectorState}>
                    <span>Try Another URL</span>
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => handleAuthorizeAndTrace(activeTab)}
                  >
                    <span>Retry Request</span>
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* =================================================================== */}
        {/* SOURCE 5: BROWSER EXTENSION (STEP 9) */}
        {/* =================================================================== */}
        {activeTab === 'extension' && (
          <div className="space-y-4">
            {/* If ingestion succeeded */}
            {extensionResultTrace ? (
              <div className="space-y-4 animate-in fade-in duration-200">
                <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                    <CheckCircle2 size={18} />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-white">Extension Observation Ingested</h4>
                    <p className="text-xs text-emerald-300/90 mt-0.5">
                      Successfully saved page observation with SHA-256 integrity seal into local vault.
                    </p>
                  </div>
                </div>

                <TraceCapsule
                  trace={extensionResultTrace}
                  eventsCount={1}
                  evidenceCount={1}
                  onViewTimeline={() => {
                    handleModalClose();
                    router.push(`/app/timeline?traceId=${extensionResultTrace.id}`);
                  }}
                  onViewEvidence={() => {
                    handleModalClose();
                    router.push(`/app/evidence?traceId=${extensionResultTrace.id}`);
                  }}
                />

                <div className="flex items-center justify-between pt-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={resetExtensionState}
                    className="text-xs text-zinc-400 hover:text-white"
                  >
                    <RotateCcw size={13} />
                    <span>Import Another Observation</span>
                  </Button>
                  <Button variant="secondary" size="sm" onClick={handleModalClose}>
                    Done
                  </Button>
                </div>
              </div>
            ) : extensionPayload ? (
              /* If payload is present: Forensic Review Screen */
              <div className="space-y-4 animate-in fade-in duration-200">
                <div className="p-4 rounded-2xl bg-zinc-900 border border-emerald-500/30 space-y-3">
                  <div className="flex items-center justify-between pb-3 border-b border-white/5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-white uppercase">
                        Review Extension Observation
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
                      <span>EPISTEMIC: OBSERVED</span>
                    </div>
                  </div>

                  {/* Metadata fields */}
                  <div className="space-y-2 text-xs">
                    <div>
                      <span className="text-[10px] font-mono text-zinc-500 uppercase block">Page Title</span>
                      <span className="font-semibold text-white">{extensionPayload.title}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-mono text-zinc-500 uppercase block">Target URL</span>
                      <span className="font-mono text-emerald-400 break-all">{extensionPayload.url}</span>
                    </div>
                    {extensionPayload.canonicalUrl && (
                      <div>
                        <span className="text-[10px] font-mono text-zinc-500 uppercase block">Canonical URL</span>
                        <span className="font-mono text-zinc-400 break-all">{extensionPayload.canonicalUrl}</span>
                      </div>
                    )}
                    {extensionPayload.description && (
                      <div>
                        <span className="text-[10px] font-mono text-zinc-500 uppercase block">Meta Description</span>
                        <span className="text-zinc-300 line-clamp-3">{extensionPayload.description}</span>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-white/5 text-[11px] font-mono text-zinc-400">
                      <div>
                        <span className="text-[10px] text-zinc-500 block">OBSERVATION TIME</span>
                        <span>{new Date(extensionPayload.capturedAt).toLocaleString()}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-zinc-500 block">CLIENT SHA-256</span>
                        <span className="truncate block" title={extensionPayload.metadataDigest}>
                          {extensionPayload.metadataDigest.slice(0, 16)}...
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-zinc-950 border border-white/5 text-[11px] text-zinc-400 flex items-start gap-2">
                    <Info size={14} className="text-zinc-500 mt-0.5 shrink-0" />
                    <span>
                      <strong>Forensic Disclosure:</strong> This records what was presented at observation time. It proves byte integrity of captured metadata, not underlying real-world truth.
                    </span>
                  </div>
                </div>

                {extensionError && (
                  <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
                    <AlertTriangle size={15} className="text-rose-400 shrink-0" />
                    <span>{extensionError}</span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setExtensionPayload(null)}
                    disabled={extensionIsIngesting}
                    className="text-xs text-zinc-400 hover:text-white"
                  >
                    Clear & Cancel
                  </Button>
                  <Button
                    variant="emerald"
                    size="sm"
                    onClick={handleConfirmExtensionIngest}
                    disabled={extensionIsIngesting}
                  >
                    {extensionIsIngesting ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Sealing in Trace Vault...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={14} />
                        <span>Confirm Ingestion into Trace Store</span>
                      </>
                    )}
                  </Button>
                </div>
              </div>
            ) : (
              /* No payload currently loaded */
              <div className="space-y-4">
                <div className="p-5 rounded-2xl bg-zinc-900/60 border border-white/5 space-y-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                      <Globe size={20} />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-white">Browser Extension Observation</h4>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Capture public web pages on demand with the RETRACE Chrome/Edge Extension. Zero background tracking, least-privilege activeTab access.
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-zinc-950 border border-white/5 space-y-2 text-xs">
                    <div className="text-[10px] font-mono uppercase font-bold text-zinc-400">
                      How to capture pages with the extension:
                    </div>
                    <ol className="list-decimal list-inside space-y-1 text-zinc-400">
                      <li>Load the unpacked extension from <code className="text-emerald-400 font-mono">extension/dist</code> in your browser.</li>
                      <li>Visit any public webpage (<code className="text-zinc-300 font-mono">https://...</code>).</li>
                      <li>Click the RETRACE icon in your toolbar, then click <strong>RETRACE THIS</strong>.</li>
                      <li>Click <strong>Open in RETRACE App</strong> to complete forensic ingestion.</li>
                    </ol>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={handleLoadSampleExtensionCapture}
                      className="w-full sm:w-auto"
                    >
                      <Sparkles size={14} className="text-emerald-400" />
                      <span>Load Sample Page Observation</span>
                    </Button>
                    <span className="text-[11px] font-mono text-zinc-500 hidden sm:inline">or paste raw JSON below</span>
                  </div>
                </div>

                {/* Manual paste / transfer textarea */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <label className="text-[10px] font-mono uppercase text-zinc-400">
                      Paste Extension Transfer Payload (JSON):
                    </label>
                  </div>
                  <textarea
                    value={extensionRawInput}
                    onChange={(e) => handleParseCustomPayload(e.target.value)}
                    placeholder='{"version":"1.0.0","captureId":"cap-ext-...","url":"https://...","title":"...","sourceId":"src-extension","provenance":{"userConfirmed":true}}'
                    rows={3}
                    className="w-full p-3 rounded-xl bg-zinc-950 border border-white/10 font-mono text-xs text-zinc-300 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500/50"
                  />
                  {extensionError && (
                    <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300 flex items-center gap-2">
                      <AlertTriangle size={14} className="text-rose-400 shrink-0" />
                      <span>{extensionError}</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
