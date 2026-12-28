/**
 * RETRACE Multilingual Quick Q&A Engine (Phase 18)
 *
 * Supports deterministic, evidence-grounded questions in:
 * - English
 * - Tamil (தமிழ்)
 * - Tanglish (Romanized Tamil)
 *
 * Never invents missing history; every answer cites actual record IDs
 * and explicitly preserves epistemic labels:
 * OBSERVED | SOURCE_REPORTED | INFERRED | VERIFIED | UNKNOWN
 */

import { TraceObject, EvidenceItem, TraceEvent, ConflictRecord } from '@/types';

export type SupportedQaLanguage = 'en' | 'ta' | 'tanglish';

export interface MultilingualQaAnswer {
  language: SupportedQaLanguage;
  intent:
    | 'what_is_this'
    | 'what_happened'
    | 'first_appearance'
    | 'what_changed'
    | 'who_contributed'
    | 'where_observed'
    | 'selected_date'
    | 'missing_info'
    | 'supporting_evidence'
    | 'general';
  answer: string;
  epistemicLabel: 'OBSERVED' | 'SOURCE_REPORTED' | 'INFERRED' | 'VERIFIED' | 'UNKNOWN';
  citations: string[];
  limitations: string[];
}

export function detectQaLanguage(question: string): SupportedQaLanguage {
  if (/[\u0B80-\u0BFF]/.test(question)) return 'ta';
  if (
    /\b(enna|eppo|eppadi|yaar|irukku|aachu|nadandhuchu|vandhuchu|maari|illa|pathu|sollu|engay|evlo)\b/i.test(
      question
    )
  ) {
    return 'tanglish';
  }
  return 'en';
}

function detectIntent(q: string): MultilingualQaAnswer['intent'] {
  const s = q.toLowerCase();
  if (/who|contributor|author|editor|yaar|யார்/.test(s)) return 'who_contributed';
  if (/when|first|appear|earliest|start|eppo|vandhuchu|எப்போது|முதலில்/.test(s)) return 'first_appearance';
  if (/missing|unknown|gap|illa|theriya|இல்லை|தெரியாது|விடுபட்ட/.test(s)) return 'missing_info';
  if (/where|source|observe|engay|எங்கே/.test(s)) return 'where_observed';
  if (/support|evidence|proof|cite|ஆதாரம்/.test(s)) return 'supporting_evidence';
  if (/added|removed|change|diff|maari|மாற்றம்|மாறி/.test(s)) return 'what_changed';
  if (/what is|about|enna idhu|இது என்ன/.test(s)) return 'what_is_this';
  if (/date|on \d{4}-\d{2}-\d{2}|yesterday|தேதி/.test(s)) return 'selected_date';
  if (/what happened|summary|reconstruct|nadandhuchu|நடந்தது/.test(s)) return 'what_happened';
  return 'general';
}

export function answerTraceQuestion(
  question: string,
  trace: TraceObject,
  evidence: EvidenceItem[],
  events: TraceEvent[],
  conflicts: ConflictRecord[] = []
): MultilingualQaAnswer {
  const language = detectQaLanguage(question);
  const intent = detectIntent(question);
  const title = trace.displayName || trace.name;

  const sortedEvents = [...events].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );
  const earliest = sortedEvents[0];
  const latest = sortedEvents[sortedEvents.length - 1];
  const contributors = Array.from(
    new Set(events.map((e) => e.author || e.actorOrOrigin).filter((v): v is string => Boolean(v && v !== 'UNKNOWN')))
  );
  const sources = Array.from(
    new Set([trace.sourceId || trace.originSourceId || 'UNKNOWN', ...events.map((e) => e.sourceId)].filter(Boolean))
  );
  const dateMatch = question.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  const baseCitations = [trace.id, ...evidence.slice(0, 5).map((e) => e.id)];

  const baseLimitations = [
    'Answers are generated strictly from records currently stored in your local RETRACE vault.',
    'Absence of a record does not prove nothing occurred at that time.',
  ];

  // Date-specific lookup
  if (dateMatch) {
    const target = dateMatch[1];
    const matches = sortedEvents.filter((e) => (e.historicalTimestamp || e.timestamp || '').startsWith(target));
    if (matches.length === 0) {
      return {
        language,
        intent: 'selected_date',
        epistemicLabel: 'UNKNOWN',
        citations: [trace.id],
        limitations: baseLimitations,
        answer:
          language === 'ta'
            ? `${target} தேதிக்கான பதிவுகள் எதுவும் உள்ளூர் பெட்டகத்தில் இல்லை.`
            : language === 'tanglish'
            ? `${target} date-ku endha record-um local vault-la kidaikkala.`
            : `No recorded events exist for ${target} in the retrieved local history.`,
      };
    }
    return {
      language,
      intent: 'selected_date',
      epistemicLabel: 'OBSERVED',
      citations: matches.map((m) => m.id),
      limitations: baseLimitations,
      answer:
        language === 'ta'
          ? `${target} அன்று ${matches.length} நிகழ்வு(கள்) பதிவு செய்யப்பட்டுள்ளன: ${matches.slice(0, 3).map((m) => m.title).join(', ')}.`
          : language === 'tanglish'
          ? `${target} date-la ${matches.length} record(s) irukku: ${matches.slice(0, 3).map((m) => m.title).join(', ')}.`
          : `Found ${matches.length} recorded event(s) on ${target}: ${matches.slice(0, 3).map((m) => `${m.title}${m.author ? ` by ${m.author}` : ''}`).join('; ')}.`,
    };
  }

  switch (intent) {
    case 'what_is_this':
      return {
        language,
        intent,
        epistemicLabel: (trace.epistemicState as MultilingualQaAnswer['epistemicLabel']) || 'OBSERVED',
        citations: [trace.id],
        limitations: baseLimitations,
        answer:
          language === 'ta'
            ? `இது "${title}" என்ற ${trace.objectType} வகை டிஜிட்டல் பொருள். மூல ஆதாரம்: ${sources.join(', ')}.`
            : language === 'tanglish'
            ? `Idhu "${title}" nu oru ${trace.objectType} trace. Source: ${sources.join(', ')}.`
            : `"${title}" is tracked as a ${trace.objectType} observed from ${sources.join(', ')} with ${events.length} recorded event(s) and ${evidence.length} evidence item(s).`,
      };

    case 'first_appearance': {
      const firstTs = earliest?.historicalTimestamp || earliest?.timestamp || trace.firstObservedAt || trace.capturedAt || 'UNKNOWN';
      const isUnknown = firstTs === 'UNKNOWN';
      return {
        language,
        intent,
        epistemicLabel: isUnknown ? 'UNKNOWN' : 'OBSERVED',
        citations: earliest ? [trace.id, earliest.id] : [trace.id],
        limitations: [
          ...baseLimitations,
          'Earliest recorded observation is not guaranteed to be the absolute original creation time.',
        ],
        answer:
          language === 'ta'
            ? isUnknown
              ? 'முதல் தோற்ற தேதி தெரியவில்லை (UNKNOWN).'
              : `கிடைத்துள்ள பதிவுகளின்படி, இது முதலில் ${firstTs} அன்று காணப்பட்டது (${earliest?.title || 'CAPTURED'}).`
            : language === 'tanglish'
            ? isUnknown
              ? 'First appear aana date innum theriyala (UNKNOWN).'
              : `Kidaicha records padi, first observable time ${firstTs} (${earliest?.title || 'CAPTURED'}).`
            : isUnknown
            ? 'The first observable appearance date is UNKNOWN.'
            : `The earliest recorded timestamp in available evidence is ${firstTs} (${earliest?.title || 'CAPTURED'}).`,
      };
    }

    case 'who_contributed':
      return {
        language,
        intent,
        epistemicLabel: contributors.length > 0 ? 'SOURCE_REPORTED' : 'UNKNOWN',
        citations: sortedEvents.slice(0, 5).map((e) => e.id),
        limitations: ['Public identifiers reflect source-reported usernames or sessions only; real-world identity is never inferred.'],
        answer:
          contributors.length === 0
            ? language === 'ta'
              ? 'பொதுப் பங்களிப்பாளர் விவரங்கள் கிடைக்கவில்லை (UNKNOWN).'
              : language === 'tanglish'
              ? 'Contributor details edhuvum public records-la illa (UNKNOWN).'
              : 'No public contributor identifiers are established in the current records (UNKNOWN).'
            : language === 'ta'
            ? `பதிவான பங்களிப்பாளர்கள் (${contributors.length}): ${contributors.slice(0, 8).join(', ')}.`
            : language === 'tanglish'
            ? `Record aana contributors (${contributors.length}): ${contributors.slice(0, 8).join(', ')}.`
            : `${contributors.length} public contributor identifier(s) appear in retrieved history: ${contributors.slice(0, 8).join(', ')}.`,
      };

    case 'what_changed':
    case 'what_happened': {
      const summaryLine = earliest && latest
        ? `${events.length} event(s) from ${earliest.timestamp} to ${latest.timestamp}`
        : `${events.length} event(s) recorded`;
      return {
        language,
        intent,
        epistemicLabel: events.length > 0 ? 'OBSERVED' : 'UNKNOWN',
        citations: baseCitations,
        limitations: baseLimitations,
        answer:
          language === 'ta'
            ? `"${title}" குறித்து ${summaryLine} மற்றும் ${evidence.length} ஆதாரப் பதிவுகள் உள்ளன. ${conflicts.length} முரண்பாடு(கள்) கண்டறியப்பட்டுள்ளன.`
            : language === 'tanglish'
            ? `"${title}" pathi ${summaryLine} & ${evidence.length} evidence records irukku. ${conflicts.length} conflict(s) irukku.`
            : `For "${title}", RETRACE holds ${summaryLine}, ${evidence.length} evidence record(s), and ${conflicts.length} conflict(s). Use the Compare tab for exact added/removed content diffs.`,
      };
    }

    case 'where_observed':
      return {
        language,
        intent,
        epistemicLabel: 'OBSERVED',
        citations: [trace.id, ...evidence.slice(0, 3).map((e) => e.id)],
        limitations: baseLimitations,
        answer:
          language === 'ta'
            ? `இந்தப் பொருள் பின்வரும் ஆதாரங்களில் பதிவு செய்யப்பட்டுள்ளது: ${sources.join(', ')}.`
            : language === 'tanglish'
            ? `Indha trace indha sources-la observe pannirukkom: ${sources.join(', ')}.`
            : `Observed across ${sources.length} source(s): ${sources.join(', ')}.`,
      };

    case 'missing_info': {
      const gaps: string[] = [];
      if (!trace.createdAt || trace.createdAt === 'UNKNOWN') gaps.push('Original creation timestamp (UNKNOWN)');
      if (sources.length < 2) gaps.push('Independent second-source corroboration');
      if (evidence.some((e) => !e.sha256 && !e.hash)) gaps.push('Cryptographic SHA-256 digest on one or more records');
      if (conflicts.length > 0) gaps.push(`${conflicts.length} unresolved source conflict(s)`);
      if (gaps.length === 0) gaps.push('Complete historical totality outside captured snapshots');
      return {
        language,
        intent,
        epistemicLabel: 'UNKNOWN',
        citations: [trace.id],
        limitations: baseLimitations,
        answer:
          language === 'ta'
            ? `தற்போது தெரியாத / விடுபட்ட தகவல்கள்: ${gaps.join('; ')}.`
            : language === 'tanglish'
            ? `Ippo theriyadha / missing info: ${gaps.join('; ')}.`
            : `Information currently missing or unknown: ${gaps.join('; ')}.`,
      };
    }

    case 'supporting_evidence':
      return {
        language,
        intent,
        epistemicLabel: evidence.length > 0 ? 'OBSERVED' : 'UNKNOWN',
        citations: baseCitations,
        limitations: ['SHA-256 hashes prove byte integrity only, not real-world authenticity or truth.'],
        answer:
          language === 'ta'
            ? `${evidence.length} ஆதாரப் பதிவுகள் இணைக்கப்பட்டுள்ளன (உதாரணம்: ${evidence.slice(0, 4).map((e) => e.id).join(', ') || 'இல்லை'}).`
            : language === 'tanglish'
            ? `${evidence.length} evidence records link aagirukku (ex: ${evidence.slice(0, 4).map((e) => e.id).join(', ') || 'none'}).`
            : `Supported by ${evidence.length} evidence record(s)${evidence.length ? `: ${evidence.slice(0, 5).map((e) => e.id).join(', ')}` : ''}.`,
      };

    default:
      return {
        language,
        intent: 'general',
        epistemicLabel: 'OBSERVED',
        citations: baseCitations,
        limitations: baseLimitations,
        answer:
          language === 'ta'
            ? `"${title}": ${events.length} நிகழ்வுகள், ${evidence.length} ஆதாரங்கள், ஆதாரம்: ${sources.join(', ')}. "முதலில் எப்போது தோன்றியது?", "யார் பங்களித்தார்கள்?", அல்லது ஒரு தேதியை (YYYY-MM-DD) கேட்டுப் பாருங்கள்.`
            : language === 'tanglish'
            ? `"${title}": ${events.length} events, ${evidence.length} evidence, sources: ${sources.join(', ')}. Try asking "eppo vandhuchu?", "yaar edit pannanga?", "missing enna?", or a date (YYYY-MM-DD).`
            : `"${title}" has ${events.length} event(s) and ${evidence.length} evidence record(s) from ${sources.join(', ')}. Try asking when it first appeared, who contributed, what is missing, or specify a date (YYYY-MM-DD).`,
      };
  }
}

export const QUICK_TRACE_QUESTIONS = [
  'What is this?',
  'What happened?',
  'When did it first appear?',
  'What changed?',
  'Who contributed?',
  'Where else was it observed?',
  'What information is missing?',
  'What evidence supports this answer?',
  'Idhu eppo vandhuchu?',
  'இது எப்போது தோன்றியது?',
] as const;
