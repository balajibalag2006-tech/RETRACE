/**
 * RETRACE Local Document History & Structure Analyzer (Phase 10)
 *
 * Safe, zero-execution analysis for:
 * - TXT / MD / LOG
 * - CSV / TSV
 * - JSON
 * - PDF (header version, estimated page count, Info dictionary metadata; NO JS execution)
 * - DOCX (ZIP container verification + entry metadata; NO macro execution)
 *
 * Epistemic Rule:
 * Previous versions CANNOT be recovered from a single document file alone.
 * Supports comparing two user-provided versions locally.
 */

export interface DocumentAnalysisResult {
  format: 'TXT' | 'CSV' | 'JSON' | 'PDF' | 'DOCX' | 'UNKNOWN';
  byteSize: number;
  pageCountEstimate: number | null;
  wordCount: number | null;
  lineCount: number | null;
  paragraphCount: number | null;
  metadata: Record<string, string>;
  extractedTextPreview: string;
  fullText?: string;
  structuralSummary?: {
    csvRows?: number;
    csvColumns?: string[];
    jsonTopKeys?: string[];
    jsonIsArray?: boolean;
    pdfVersion?: string;
    docxZipEntries?: number;
  };
  limitations: string[];
}

function decodeTextSafe(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function extractPdfInfoField(raw: string, key: string): string | undefined {
  const re = new RegExp(`/${key}\\s*\\(([^()]{1,200})\\)`);
  const m = raw.match(re);
  if (!m?.[1]) return undefined;
  return m[1].replace(/\\([()\\])/g, '$1').trim() || undefined;
}

/**
 * Counts ZIP central directory / local file header entries safely without inflating content.
 */
function inspectZipEntriesCount(bytes: Uint8Array): number {
  let count = 0;
  for (let i = 0; i + 4 <= bytes.length; i++) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x03 &&
      bytes[i + 3] === 0x04
    ) {
      count += 1;
    }
  }
  return count;
}

export function analyzeDocumentBytes(
  filename: string,
  mimeType: string,
  bytes: Uint8Array
): DocumentAnalysisResult {
  const lower = filename.toLowerCase();
  const mime = mimeType.toLowerCase();

  const baseLimitations = [
    'Active scripts, macros, and embedded objects are never executed.',
    'Prior document versions cannot be recovered from a single file alone; upload two versions to compare.',
  ];

  // JSON
  if (mime === 'application/json' || lower.endsWith('.json')) {
    const text = decodeTextSafe(bytes);
    const metadata: Record<string, string> = {};
    let topKeys: string[] = [];
    let isArray = false;
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        isArray = true;
        metadata['JSON Root'] = `Array (${parsed.length} items)`;
      } else if (parsed && typeof parsed === 'object') {
        topKeys = Object.keys(parsed).slice(0, 50);
        metadata['JSON Root'] = `Object (${Object.keys(parsed).length} top-level keys)`;
      } else {
        metadata['JSON Root'] = typeof parsed;
      }
    } catch {
      metadata['JSON Parse Status'] = 'Invalid JSON syntax';
    }
    return {
      format: 'JSON',
      byteSize: bytes.byteLength,
      pageCountEstimate: null,
      wordCount: countWords(text),
      lineCount: text.split(/\r?\n/).length,
      paragraphCount: null,
      metadata,
      extractedTextPreview: text.slice(0, 2000),
      fullText: text,
      structuralSummary: { jsonTopKeys: topKeys, jsonIsArray: isArray },
      limitations: baseLimitations,
    };
  }

  // CSV / TSV
  if (mime === 'text/csv' || lower.endsWith('.csv') || lower.endsWith('.tsv')) {
    const text = decodeTextSafe(bytes);
    const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
    const delim = lower.endsWith('.tsv') ? '\t' : ',';
    const headers = lines[0] ? lines[0].split(delim).map((h) => h.trim().replace(/^"|"$/g, '')) : [];
    return {
      format: 'CSV',
      byteSize: bytes.byteLength,
      pageCountEstimate: null,
      wordCount: countWords(text),
      lineCount: lines.length,
      paragraphCount: null,
      metadata: {
        'Detected Delimiter': delim === '\t' ? 'TAB' : 'COMMA',
        'Header Columns': String(headers.length),
        'Data Rows': String(Math.max(0, lines.length - 1)),
      },
      extractedTextPreview: text.slice(0, 2000),
      fullText: text,
      structuralSummary: { csvRows: Math.max(0, lines.length - 1), csvColumns: headers },
      limitations: baseLimitations,
    };
  }

  // TXT / MD / LOG
  if (mime.startsWith('text/') || /\.(txt|md|log)$/.test(lower)) {
    const text = decodeTextSafe(bytes);
    const paragraphs = text.split(/\r?\n\s*\r?\n/).filter((p) => p.trim().length > 0);
    return {
      format: 'TXT',
      byteSize: bytes.byteLength,
      pageCountEstimate: null,
      wordCount: countWords(text),
      lineCount: text.split(/\r?\n/).length,
      paragraphCount: paragraphs.length,
      metadata: {
        Encoding: 'UTF-8 (local decoded)',
        Paragraphs: String(paragraphs.length),
      },
      extractedTextPreview: text.slice(0, 2000),
      fullText: text,
      limitations: baseLimitations,
    };
  }

  // PDF (static byte inspection, ZERO execution)
  if (mime === 'application/pdf' || lower.endsWith('.pdf')) {
    const rawLatin = new TextDecoder('latin1').decode(bytes);
    const versionMatch = rawLatin.match(/%PDF-(\d+\.\d+)/);
    const pageMatches = rawLatin.match(/\/Type\s*\/Page\b(?!s)/g);
    const pageCountEstimate = pageMatches ? pageMatches.length : null;
    const metadata: Record<string, string> = {};
    if (versionMatch?.[1]) metadata['PDF Version'] = versionMatch[1];
    if (pageCountEstimate !== null) metadata['Estimated Pages'] = String(pageCountEstimate);
    const author = extractPdfInfoField(rawLatin, 'Author');
    const title = extractPdfInfoField(rawLatin, 'Title');
    const creator = extractPdfInfoField(rawLatin, 'Creator');
    const producer = extractPdfInfoField(rawLatin, 'Producer');
    const creationDate = extractPdfInfoField(rawLatin, 'CreationDate');
    const modDate = extractPdfInfoField(rawLatin, 'ModDate');
    if (title) metadata['Title'] = title;
    if (author) metadata['Author'] = author;
    if (creator) metadata['Creator'] = creator;
    if (producer) metadata['Producer'] = producer;
    if (creationDate) metadata['PDF CreationDate'] = creationDate;
    if (modDate) metadata['PDF ModDate'] = modDate;

    return {
      format: 'PDF',
      byteSize: bytes.byteLength,
      pageCountEstimate,
      wordCount: null,
      lineCount: null,
      paragraphCount: null,
      metadata,
      extractedTextPreview:
        title || author
          ? `PDF ${versionMatch?.[1] || ''}${title ? ` — ${title}` : ''}${author ? ` (Author: ${author})` : ''}`
          : 'PDF metadata inspected safely. Compressed text streams require a full PDF parser for verbatim extraction.',
      structuralSummary: { pdfVersion: versionMatch?.[1] },
      limitations: [
        ...baseLimitations,
        'Compressed/scanned PDF streams are not OCR-extracted by the built-in static inspector.',
      ],
    };
  }

  // DOCX (safe ZIP header inspection, ZERO macro execution)
  if (mime.includes('wordprocessingml') || lower.endsWith('.docx')) {
    const isZip =
      bytes.length >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      bytes[2] === 0x03 &&
      bytes[3] === 0x04;
    const entries = isZip ? inspectZipEntriesCount(bytes) : 0;
    return {
      format: 'DOCX',
      byteSize: bytes.byteLength,
      pageCountEstimate: null,
      wordCount: null,
      lineCount: null,
      paragraphCount: null,
      metadata: {
        Container: isZip ? 'Valid OOXML ZIP container' : 'Unrecognized container signature',
        'Embedded Entries': String(entries),
      },
      extractedTextPreview: isZip
        ? `DOCX OOXML container verified (${entries} entries). Macros and active objects were not executed.`
        : 'File does not contain a valid OOXML ZIP signature.',
      structuralSummary: { docxZipEntries: entries },
      limitations: [
        ...baseLimitations,
        'Deflate-compressed XML text extraction is partial; compare SHA-256 and metadata or upload plain text/PDF exports.',
      ],
    };
  }

  return {
    format: 'UNKNOWN',
    byteSize: bytes.byteLength,
    pageCountEstimate: null,
    wordCount: null,
    lineCount: null,
    paragraphCount: null,
    metadata: {},
    extractedTextPreview: '',
    limitations: baseLimitations,
  };
}
