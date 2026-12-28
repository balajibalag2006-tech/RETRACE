/**
 * RETRACE Untrusted Source Text Sanitizer
 * Step 6 Section 10: Security & Epistemic Safety
 *
 * Ensures all external revision comments, commit messages, author names,
 * and page descriptions are safely handled without script execution or XSS.
 */

/**
 * Escapes HTML control characters into safe entities.
 */
export function escapeHtml(str: string): string {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Strips HTML tags and dangerous javascript pseudo-protocols from untrusted source text.
 */
export function sanitizeSourceText(input: string | null | undefined): string {
  if (input === null || input === undefined) {
    return '';
  }

  const raw = String(input);

  // Strip script, style, iframe, object, embed tags and their contents
  let cleaned = raw.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  cleaned = cleaned.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');
  cleaned = cleaned.replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '');

  // Strip all other HTML tags
  cleaned = cleaned.replace(/<[^>]+>/g, '');

  // Remove dangerous protocols if standalone
  cleaned = cleaned.replace(/javascript\s*:/gi, 'blocked-scheme:');
  cleaned = cleaned.replace(/data\s*:\s*text\/html/gi, 'blocked-data:');

  // Strip dangerous ASCII/Unicode control characters (except common whitespace \n, \r, \t)
  cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

  return cleaned.trim();
}

/**
 * Formats an author or editor string safely.
 * Missing or empty authors are normalized to 'UNKNOWN'.
 */
export function sanitizeAuthor(author: string | null | undefined): string {
  if (!author || author.trim() === '' || author.trim().toUpperCase() === 'UNKNOWN') {
    return 'UNKNOWN';
  }
  return sanitizeSourceText(author);
}
