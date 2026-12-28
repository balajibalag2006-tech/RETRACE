/**
 * RETRACE Local Image History Intelligence Analyzer (Phase 9)
 *
 * 100% local, privacy-preserving image inspection:
 * - Format & binary dimension extraction (PNG, JPEG, GIF, WebP) — works in Node & Browser.
 * - Safe JPEG EXIF parsing (camera make/model, capture timestamp, editing software, orientation).
 * - GPS / location metadata is REDACTED BY DEFAULT (gpsRedactedByDefault: true).
 * - Perceptual 64-bit difference hash (dHash) via browser HTMLCanvas (zero cloud upload).
 * - Hamming distance visual similarity comparison — strictly separated from confirmed identity.
 * - Zero facial identity recognition; never auto-uploads private images externally.
 */

export interface ImageExifMetadata {
  cameraMake?: string;
  cameraModel?: string;
  software?: string;
  captureTimestamp?: string;
  orientation?: number;
  hasGpsTag: boolean;
  gpsRedactedByDefault: true;
}

export interface ImageAnalysisResult {
  format: 'PNG' | 'JPEG' | 'GIF' | 'WEBP' | 'UNKNOWN';
  byteSize: number;
  width: number | null;
  height: number | null;
  exif: ImageExifMetadata | null;
  perceptualDHash: string | null; // 16-char hex representing 64-bit dHash
  limitations: string[];
}

export interface ImageSimilarityComparison {
  hammingDistance: number; // 0 = visually identical hash, 64 = maximally different
  similarityPercent: number; // Derived from Hamming distance ONLY
  classification: 'EXACT_VISUAL_HASH_MATCH' | 'VISUALLY_SIMILAR' | 'POSSIBLY_RELATED_RESIZED' | 'VISUALLY_DIFFERENT';
  epistemicNotice: string;
}

function readU16(bytes: Uint8Array, offset: number, littleEndian: boolean): number {
  if (offset + 1 >= bytes.length) return 0;
  return littleEndian
    ? bytes[offset] | (bytes[offset + 1] << 8)
    : (bytes[offset] << 8) | bytes[offset + 1];
}

function readU32(bytes: Uint8Array, offset: number, littleEndian: boolean): number {
  if (offset + 3 >= bytes.length) return 0;
  return littleEndian
    ? (bytes[offset] |
        (bytes[offset + 1] << 8) |
        (bytes[offset + 2] << 16) |
        (bytes[offset + 3] << 24)) >>> 0
    : ((bytes[offset] << 24) |
        (bytes[offset + 1] << 16) |
        (bytes[offset + 2] << 8) |
        bytes[offset + 3]) >>> 0;
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  const end = Math.min(bytes.length, offset + length);
  let out = '';
  for (let i = offset; i < end; i++) {
    const ch = bytes[i];
    if (ch === 0) break;
    if (ch >= 32 && ch <= 126) out += String.fromCharCode(ch);
  }
  return out.trim();
}

/**
 * Extracts image format and pixel dimensions directly from binary headers (zero dependencies).
 */
export function parseImageDimensions(bytes: Uint8Array): {
  format: ImageAnalysisResult['format'];
  width: number | null;
  height: number | null;
} {
  // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR at offset 16 (width) & 20 (height)
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return {
      format: 'PNG',
      width: readU32(bytes, 16, false),
      height: readU32(bytes, 20, false),
    };
  }

  // GIF: GIF87a / GIF89a, width/height little-endian at 6 & 8
  if (bytes.length >= 10 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    return {
      format: 'GIF',
      width: readU16(bytes, 6, true),
      height: readU16(bytes, 8, true),
    };
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 30 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    const chunk = readAscii(bytes, 12, 4);
    if (chunk === 'VP8X' && bytes.length >= 30) {
      const w = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      const h = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
      return { format: 'WEBP', width: w, height: h };
    }
    if (chunk === 'VP8 ' && bytes.length >= 30) {
      const w = readU16(bytes, 26, true) & 0x3fff;
      const h = readU16(bytes, 28, true) & 0x3fff;
      return { format: 'WEBP', width: w, height: h };
    }
    return { format: 'WEBP', width: null, height: null };
  }

  // JPEG: FF D8 FF ... scan SOF markers (C0, C1, C2)
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = bytes[offset + 1];
      if (marker === 0xd8 || marker === 0xd9) {
        offset += 2;
        continue;
      }
      const segLen = readU16(bytes, offset + 2, false);
      if (segLen < 2) break;
      if (
        (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) &&
        offset + 9 < bytes.length
      ) {
        return {
          format: 'JPEG',
          height: readU16(bytes, offset + 5, false),
          width: readU16(bytes, offset + 7, false),
        };
      }
      offset += 2 + segLen;
    }
    return { format: 'JPEG', width: null, height: null };
  }

  return { format: 'UNKNOWN', width: null, height: null };
}

/**
 * Parses safe EXIF metadata from JPEG APP1 segments.
 * GPS coordinates are NEVER returned — only a boolean `hasGpsTag` flag is surfaced.
 */
export function parseJpegExif(bytes: Uint8Array): ImageExifMetadata | null {
  if (bytes.length < 16 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;

  let offset = 2;
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) break;
    const marker = bytes[offset + 1];
    if (marker === 0xda) break; // Start of Scan
    const segLen = readU16(bytes, offset + 2, false);
    if (segLen < 2) break;

    if (marker === 0xe1 && offset + 10 < bytes.length) {
      const exifHeader = readAscii(bytes, offset + 4, 6);
      if (exifHeader === 'Exif') {
        const tiffStart = offset + 10;
        const endianMark = readAscii(bytes, tiffStart, 2);
        const littleEndian = endianMark === 'II';
        if (!littleEndian && endianMark !== 'MM') return null;

        const firstIfdOffset = readU32(bytes, tiffStart + 4, littleEndian);
        const ifdStart = tiffStart + firstIfdOffset;
        if (ifdStart + 2 >= bytes.length) return null;

        const entryCount = Math.min(readU16(bytes, ifdStart, littleEndian), 128);
        const exif: ImageExifMetadata = {
          hasGpsTag: false,
          gpsRedactedByDefault: true,
        };

        const readStringValue = (type: number, count: number, valOffsetField: number): string | undefined => {
          if (type !== 2 || count === 0 || count > 256) return undefined;
          const pos = count <= 4 ? valOffsetField : tiffStart + readU32(bytes, valOffsetField, littleEndian);
          if (pos + count > bytes.length) return undefined;
          return readAscii(bytes, pos, count) || undefined;
        };

        for (let i = 0; i < entryCount; i++) {
          const entryPos = ifdStart + 2 + i * 12;
          if (entryPos + 12 > bytes.length) break;
          const tag = readU16(bytes, entryPos, littleEndian);
          const type = readU16(bytes, entryPos + 2, littleEndian);
          const count = readU32(bytes, entryPos + 4, littleEndian);
          const valPos = entryPos + 8;

          if (tag === 0x010f) exif.cameraMake = readStringValue(type, count, valPos);
          else if (tag === 0x0110) exif.cameraModel = readStringValue(type, count, valPos);
          else if (tag === 0x0131) exif.software = readStringValue(type, count, valPos);
          else if (tag === 0x0132) exif.captureTimestamp = readStringValue(type, count, valPos);
          else if (tag === 0x0112) exif.orientation = readU16(bytes, valPos, littleEndian);
          else if (tag === 0x8825) exif.hasGpsTag = true; // Redacted by default!
        }

        return exif;
      }
    }

    offset += 2 + segLen;
  }

  return null;
}

/**
 * Computes a 64-bit perceptual difference hash (dHash) in the browser using HTMLCanvas.
 * Returns null in non-browser environments (Node.js) where Canvas is unavailable.
 */
export async function computePerceptualDHash(file: Blob): Promise<string | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }
  return new Promise<string | null>((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 9;
        canvas.height = 8;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, 9, 8);
        const data = ctx.getImageData(0, 0, 9, 8).data;
        let bits = '';
        for (let y = 0; y < 8; y++) {
          for (let x = 0; x < 8; x++) {
            const idxL = (y * 9 + x) * 4;
            const idxR = (y * 9 + x + 1) * 4;
            const grayL = 0.299 * data[idxL] + 0.587 * data[idxL + 1] + 0.114 * data[idxL + 2];
            const grayR = 0.299 * data[idxR] + 0.587 * data[idxR + 1] + 0.114 * data[idxR + 2];
            bits += grayL < grayR ? '1' : '0';
          }
        }
        let hex = '';
        for (let i = 0; i < 64; i += 4) {
          hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
        }
        resolve(hex);
      } catch {
        resolve(null);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * Compares two 16-char hex dHashes using Hamming distance.
 * Explicitly separates perceptual similarity from confirmed identity.
 */
export function comparePerceptualHashes(hashA: string, hashB: string): ImageSimilarityComparison {
  const cleanA = hashA.trim().toLowerCase();
  const cleanB = hashB.trim().toLowerCase();
  if (cleanA.length !== 16 || cleanB.length !== 16) {
    return {
      hammingDistance: 64,
      similarityPercent: 0,
      classification: 'VISUALLY_DIFFERENT',
      epistemicNotice: 'Invalid dHash length; visual comparison could not be established.',
    };
  }

  let dist = 0;
  for (let i = 0; i < 16; i++) {
    let xor = parseInt(cleanA[i], 16) ^ parseInt(cleanB[i], 16);
    while (xor > 0) {
      dist += xor & 1;
      xor >>= 1;
    }
  }

  const similarityPercent = Math.round(((64 - dist) / 64) * 100);
  let classification: ImageSimilarityComparison['classification'] = 'VISUALLY_DIFFERENT';
  if (dist === 0) classification = 'EXACT_VISUAL_HASH_MATCH';
  else if (dist <= 6) classification = 'VISUALLY_SIMILAR';
  else if (dist <= 12) classification = 'POSSIBLY_RELATED_RESIZED';

  return {
    hammingDistance: dist,
    similarityPercent,
    classification,
    epistemicNotice:
      'Perceptual similarity compares low-frequency visual gradients only. It does NOT confirm identical source bytes, original ownership, or real-world identity.',
  };
}

/**
 * Full local image inspection helper (works safely in both Node & Browser).
 */
export async function analyzeImageBytes(
  bytes: Uint8Array,
  blobForDHash?: Blob
): Promise<ImageAnalysisResult> {
  const dims = parseImageDimensions(bytes);
  const exif = dims.format === 'JPEG' ? parseJpegExif(bytes) : null;
  const perceptualDHash = blobForDHash ? await computePerceptualDHash(blobForDHash) : null;

  const limitations: string[] = [
    'Local-only analysis: image was never uploaded externally.',
    'Does not perform facial identity recognition.',
    'Original ownership, upload history, and private distribution cannot be established from local bytes alone.',
  ];
  if (exif?.hasGpsTag) {
    limitations.push('GPS/location EXIF metadata detected and intentionally redacted by default for privacy.');
  }

  return {
    format: dims.format,
    byteSize: bytes.byteLength,
    width: dims.width,
    height: dims.height,
    exif,
    perceptualDHash,
    limitations,
  };
}
