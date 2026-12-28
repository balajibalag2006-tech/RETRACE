/**
 * RETRACE Local Video & Audio Metadata Analyzer (Phase 13)
 *
 * 100% local container & browser media metadata inspection:
 * - Zero cloud upload or transcoding.
 * - Detects container format (MP4, WebM, WAV, MP3, OGG, FLAC).
 * - Probes duration and video dimensions in browser via HTMLMediaElement.
 * - Explicitly notes that distribution history cannot be inferred from local bytes alone.
 */

export interface MediaAnalysisResult {
  kind: 'video' | 'audio' | 'unknown';
  containerFormat: string;
  byteSize: number;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  limitations: string[];
}

export function detectMediaContainer(bytes: Uint8Array, filename: string): {
  kind: MediaAnalysisResult['kind'];
  containerFormat: string;
} {
  const lower = filename.toLowerCase();

  // MP4 / MOV: 'ftyp' at byte 4
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return { kind: lower.endsWith('.m4a') ? 'audio' : 'video', containerFormat: 'MP4/ISOBMFF' };
  }
  // WebM / MKV: EBML 1A 45 DF A3
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return { kind: 'video', containerFormat: 'WebM/Matroska' };
  }
  // WAV: RIFF....WAVE
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45
  ) {
    return { kind: 'audio', containerFormat: 'WAV/PCM' };
  }
  // MP3: ID3 or MPEG sync FF FB / FF F3
  if (
    (bytes.length >= 3 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
    (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
  ) {
    return { kind: 'audio', containerFormat: 'MP3/MPEG' };
  }
  // OGG: OggS
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x4f &&
    bytes[1] === 0x67 &&
    bytes[2] === 0x67 &&
    bytes[3] === 0x53
  ) {
    return { kind: 'audio', containerFormat: 'Ogg' };
  }
  // FLAC: fLaC
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x66 &&
    bytes[1] === 0x4c &&
    bytes[2] === 0x61 &&
    bytes[3] === 0x43
  ) {
    return { kind: 'audio', containerFormat: 'FLAC' };
  }

  if (/\.(mp4|webm|mov|mkv|avi)$/.test(lower)) return { kind: 'video', containerFormat: 'UNKNOWN_VIDEO' };
  if (/\.(mp3|wav|ogg|flac|m4a)$/.test(lower)) return { kind: 'audio', containerFormat: 'UNKNOWN_AUDIO' };
  return { kind: 'unknown', containerFormat: 'UNKNOWN' };
}

export async function probeLocalMediaMetadata(
  file: Blob,
  kind: 'video' | 'audio'
): Promise<{ durationSeconds: number | null; width: number | null; height: number | null }> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { durationSeconds: null, width: null, height: null };
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(kind === 'video' ? 'video' : 'audio');
    el.preload = 'metadata';

    const cleanup = () => {
      URL.revokeObjectURL(url);
      el.removeAttribute('src');
      el.load();
    };

    const timer = setTimeout(() => {
      cleanup();
      resolve({ durationSeconds: null, width: null, height: null });
    }, 5000);

    el.onloadedmetadata = () => {
      clearTimeout(timer);
      const result = {
        durationSeconds: Number.isFinite(el.duration) ? Math.round(el.duration * 100) / 100 : null,
        width: kind === 'video' ? (el as HTMLVideoElement).videoWidth || null : null,
        height: kind === 'video' ? (el as HTMLVideoElement).videoHeight || null : null,
      };
      cleanup();
      resolve(result);
    };
    el.onerror = () => {
      clearTimeout(timer);
      cleanup();
      resolve({ durationSeconds: null, width: null, height: null });
    };
    el.src = url;
  });
}
