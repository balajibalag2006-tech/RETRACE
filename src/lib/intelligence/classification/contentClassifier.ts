/**
 * RETRACE Universal Content Classification Engine (Phase 2)
 *
 * Automatically detects the content category AND honestly reports its real
 * operational capability status — NEVER marks a source as supported simply
 * because its URL format is recognizable.
 *
 * Allows explicit user override of detected type.
 */

import {
  CapabilityStatus,
  UniversalContentCategory,
} from '@/lib/history/universalHistoryTypes';
import { getCapabilityDescriptorForCategory } from '@/lib/history/capabilityMatrix';

export interface ContentClassificationResult {
  detectedCategory: UniversalContentCategory;
  effectiveCategory: UniversalContentCategory;
  userOverridden: boolean;
  label: string;
  platform?: string;
  capabilityStatus: CapabilityStatus;
  supportedForDirectRetrieval: boolean;
  statusReason: string;
  recommendedConnectorId?: string;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  availableOverrides: { value: UniversalContentCategory; label: string }[];
}

export const CONTENT_CATEGORY_LABELS: Record<UniversalContentCategory, string> = {
  wikipedia_article: 'Wikipedia Article',
  github_repository: 'GitHub Repository',
  public_website: 'Public Website',
  image: 'Image File',
  pdf_document: 'PDF Document',
  word_document: 'Word Document',
  text_file: 'Text File',
  csv_dataset: 'CSV Dataset',
  json_dataset: 'JSON Dataset',
  video_file: 'Video File',
  audio_file: 'Audio File',
  social_media_post: 'Social Media Post',
  youtube_video: 'YouTube Video',
  ecommerce_product: 'E-Commerce Product',
  cloud_storage_file: 'Cloud Storage File',
  email_attachment: 'Email Attachment',
  browser_extension_capture: 'Browser Extension Capture',
  imported_app_history: 'Imported Application History',
  other_digital_object: 'Other Digital Object',
};

const ALL_OVERRIDE_OPTIONS: { value: UniversalContentCategory; label: string }[] = (
  Object.entries(CONTENT_CATEGORY_LABELS) as [UniversalContentCategory, string][]
).map(([value, label]) => ({ value, label }));

function buildResult(
  detected: UniversalContentCategory,
  override: UniversalContentCategory | undefined,
  opts: {
    platform?: string;
    confidence: 'HIGH' | 'MEDIUM' | 'LOW';
    statusOverride?: CapabilityStatus;
    reasonOverride?: string;
  }
): ContentClassificationResult {
  const effective = override || detected;
  const descriptor = getCapabilityDescriptorForCategory(effective);
  const capabilityStatus = opts.statusOverride ?? descriptor?.capabilityStatus ?? 'UNAVAILABLE';
  const supportedForDirectRetrieval =
    capabilityStatus === 'IMPLEMENTED' || capabilityStatus === 'PARTIALLY_IMPLEMENTED';

  let statusReason = opts.reasonOverride || '';
  if (!statusReason) {
    switch (capabilityStatus) {
      case 'IMPLEMENTED':
        statusReason = descriptor?.accessibleHistoricalInfo || 'Supported via real local processing or public API.';
        break;
      case 'PARTIALLY_IMPLEMENTED':
        statusReason =
          descriptor?.knownLimitations[0] ||
          'Supported with documented format/API limitations.';
        break;
      case 'REQUIRES_AUTHORIZATION':
        statusReason =
          descriptor?.externalConfigRequired ||
          'Requires explicit user OAuth authorization with minimum scopes.';
        break;
      case 'REQUIRES_CONFIGURATION':
        statusReason =
          descriptor?.externalConfigRequired ||
          'URL pattern recognized, but live API access requires developer credentials or user-provided export.';
        break;
      default:
        statusReason = 'No supported connector is available for this content type.';
    }
  }

  return {
    detectedCategory: detected,
    effectiveCategory: effective,
    userOverridden: Boolean(override && override !== detected),
    label: CONTENT_CATEGORY_LABELS[effective],
    platform: opts.platform,
    capabilityStatus,
    supportedForDirectRetrieval,
    statusReason,
    recommendedConnectorId: descriptor?.id,
    confidence: opts.confidence,
    availableOverrides: ALL_OVERRIDE_OPTIONS,
  };
}

/**
 * Classifies a URL string, filename/MIME object, or TraceObject descriptor.
 */
export function classifyDigitalContent(
  input: {
    url?: string;
    filename?: string;
    mimeType?: string;
    sourceId?: string;
    objectType?: string;
  },
  userOverride?: UniversalContentCategory
): ContentClassificationResult {
  const sourceId = (input.sourceId || '').toUpperCase();

  // Extension & Vault Export sources
  if (sourceId === 'SRC-EXTENSION' || sourceId === 'EXTENSION') {
    return buildResult('browser_extension_capture', userOverride, {
      platform: 'RETRACE Browser Extension',
      confidence: 'HIGH',
    });
  }
  if (input.filename?.toLowerCase().startsWith('retrace-vault-backup')) {
    return buildResult('imported_app_history', userOverride, {
      platform: 'RETRACE Vault Export',
      confidence: 'HIGH',
    });
  }

  // URL-based detection
  const rawUrl = (input.url || '').trim();
  if (rawUrl) {
    let parsed: URL | null = null;
    try {
      parsed = new URL(rawUrl);
    } catch {
      parsed = null;
    }

    if (parsed) {
      const host = parsed.hostname.toLowerCase();
      const pathname = parsed.pathname.toLowerCase();

      if (host.endsWith('wikipedia.org')) {
        return buildResult('wikipedia_article', userOverride, {
          platform: 'Wikipedia',
          confidence: 'HIGH',
        });
      }
      if (host === 'github.com' || host === 'www.github.com') {
        return buildResult('github_repository', userOverride, {
          platform: 'GitHub',
          confidence: 'HIGH',
        });
      }
      if (host.includes('youtube.com') || host === 'youtu.be') {
        return buildResult('youtube_video', userOverride, {
          platform: 'YouTube',
          confidence: 'HIGH',
          statusOverride: 'REQUIRES_CONFIGURATION',
          reasonOverride:
            'YouTube URL recognized. Live historical metrics require YouTube Data API v3 credentials or user-imported exports/snapshots.',
        });
      }
      if (host.includes('instagram.com')) {
        return buildResult('social_media_post', userOverride, {
          platform: 'Instagram',
          confidence: 'HIGH',
          statusOverride: 'REQUIRES_CONFIGURATION',
          reasonOverride:
            'Instagram URL recognized, NOT directly crawlable. Official Meta API credentials or user-provided export required.',
        });
      }
      if (host.includes('facebook.com') || host === 'fb.watch') {
        return buildResult('social_media_post', userOverride, {
          platform: 'Facebook',
          confidence: 'HIGH',
          statusOverride: 'REQUIRES_CONFIGURATION',
          reasonOverride:
            'Facebook URL recognized, NOT directly crawlable. Official Meta Graph API credentials or user-provided export required.',
        });
      }
      if (host.includes('linkedin.com')) {
        return buildResult('social_media_post', userOverride, {
          platform: 'LinkedIn',
          confidence: 'HIGH',
          statusOverride: 'REQUIRES_CONFIGURATION',
          reasonOverride:
            'LinkedIn URL recognized, NOT directly crawlable. Official OAuth API access or user export required.',
        });
      }
      if (host === 'x.com' || host.endsWith('.x.com') || host.includes('twitter.com')) {
        return buildResult('social_media_post', userOverride, {
          platform: 'X (Twitter)',
          confidence: 'HIGH',
          statusOverride: 'REQUIRES_CONFIGURATION',
          reasonOverride:
            'X URL recognized, NOT directly crawlable. Official X API credentials or user export required.',
        });
      }
      if (host.includes('reddit.com') || host === 'redd.it') {
        return buildResult('social_media_post', userOverride, {
          platform: 'Reddit',
          confidence: 'HIGH',
          statusOverride: 'REQUIRES_CONFIGURATION',
          reasonOverride:
            'Reddit URL recognized. Official OAuth credentials or user-provided export/snapshot required.',
        });
      }
      if (
        host.includes('amazon.') ||
        host.includes('flipkart.com') ||
        host.includes('croma.com')
      ) {
        const platform = host.includes('amazon.')
          ? 'Amazon'
          : host.includes('flipkart.')
          ? 'Flipkart'
          : 'Croma';
        return buildResult('ecommerce_product', userOverride, {
          platform,
          confidence: 'HIGH',
          statusOverride: 'REQUIRES_CONFIGURATION',
          reasonOverride: `${platform} product URL recognized. Live price scraping is not performed; record/import price observations or configure official partner APIs.`,
        });
      }
      if (host === 'drive.google.com' || host === 'docs.google.com') {
        return buildResult('cloud_storage_file', userOverride, {
          platform: 'Google Drive',
          confidence: 'HIGH',
          statusOverride: 'REQUIRES_AUTHORIZATION',
        });
      }
      if (host === 'mail.google.com') {
        return buildResult('email_attachment', userOverride, {
          platform: 'Gmail',
          confidence: 'HIGH',
          statusOverride: 'REQUIRES_AUTHORIZATION',
        });
      }
      if (/\.(png|jpe?g|webp|gif)$/.test(pathname)) {
        return buildResult('image', userOverride, { confidence: 'MEDIUM' });
      }
      if (/\.pdf$/.test(pathname)) {
        return buildResult('pdf_document', userOverride, { confidence: 'MEDIUM' });
      }
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return buildResult('public_website', userOverride, {
          platform: host,
          confidence: 'HIGH',
        });
      }
    }
  }

  // File / MIME-based detection
  const lowerName = (input.filename || '').toLowerCase();
  const lowerMime = (input.mimeType || '').toLowerCase();

  if (lowerMime.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/.test(lowerName)) {
    return buildResult('image', userOverride, { confidence: 'HIGH' });
  }
  if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) {
    return buildResult('pdf_document', userOverride, { confidence: 'HIGH' });
  }
  if (
    lowerMime.includes('wordprocessingml') ||
    lowerMime === 'application/msword' ||
    /\.(docx|doc)$/.test(lowerName)
  ) {
    return buildResult('word_document', userOverride, { confidence: 'HIGH' });
  }
  if (lowerMime === 'text/csv' || lowerName.endsWith('.csv') || lowerName.endsWith('.tsv')) {
    return buildResult('csv_dataset', userOverride, { confidence: 'HIGH' });
  }
  if (lowerMime === 'application/json' || lowerName.endsWith('.json')) {
    return buildResult('json_dataset', userOverride, { confidence: 'HIGH' });
  }
  if (lowerMime.startsWith('text/') || /\.(txt|md|log)$/.test(lowerName)) {
    return buildResult('text_file', userOverride, { confidence: 'HIGH' });
  }
  if (lowerMime.startsWith('video/') || /\.(mp4|webm|mov|mkv|avi)$/.test(lowerName)) {
    return buildResult('video_file', userOverride, { confidence: 'HIGH' });
  }
  if (lowerMime.startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a)$/.test(lowerName)) {
    return buildResult('audio_file', userOverride, { confidence: 'HIGH' });
  }

  // Fallback from TraceObject objectType
  const objType = (input.objectType || '').toUpperCase();
  if (objType === 'WIKIPEDIA_PAGE') return buildResult('wikipedia_article', userOverride, { platform: 'Wikipedia', confidence: 'HIGH' });
  if (objType === 'GITHUB_REPOSITORY') return buildResult('github_repository', userOverride, { platform: 'GitHub', confidence: 'HIGH' });
  if (objType === 'WEB_PAGE' || objType === 'PUBLIC_WEB_PAGE') return buildResult('public_website', userOverride, { confidence: 'HIGH' });
  if (objType === 'IMAGE') return buildResult('image', userOverride, { confidence: 'HIGH' });
  if (objType === 'SOCIAL_POST') return buildResult('social_media_post', userOverride, { confidence: 'HIGH' });
  if (objType === 'PRODUCT') return buildResult('ecommerce_product', userOverride, { confidence: 'HIGH' });
  if (objType === 'VIDEO') return buildResult('video_file', userOverride, { confidence: 'HIGH' });
  if (objType === 'AUDIO') return buildResult('audio_file', userOverride, { confidence: 'HIGH' });

  return buildResult('other_digital_object', userOverride, {
    confidence: 'LOW',
    statusOverride: 'UNAVAILABLE',
    reasonOverride: 'Content type could not be matched to a supported RETRACE connector.',
  });
}
