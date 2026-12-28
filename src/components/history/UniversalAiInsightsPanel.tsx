'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Sparkles, Send, ExternalLink } from 'lucide-react';
import { TraceObject, EvidenceItem, TraceEvent, ConflictRecord } from '@/types';
import {
  answerTraceQuestion,
  MultilingualQaAnswer,
  QUICK_TRACE_QUESTIONS,
} from '@/lib/investigator/multilingualQa';

interface UniversalAiInsightsPanelProps {
  trace: TraceObject;
  evidence: EvidenceItem[];
  events: TraceEvent[];
  conflicts: ConflictRecord[];
}

export function UniversalAiInsightsPanel({
  trace,
  evidence,
  events,
  conflicts,
}: UniversalAiInsightsPanelProps) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<{ q: string; a: MultilingualQaAnswer }[]>([]);

  const ask = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const answer = answerTraceQuestion(clean, trace, evidence, events, conflicts);
    setHistory((prev) => [{ q: clean, a: answer }, ...prev]);
    setQuestion('');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-white/10 bg-zinc-950/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
            <Sparkles size={14} />
            <span>DETERMINISTIC LOCAL AI INSIGHTS (English / தமிழ் / Tanglish)</span>
          </div>
          <Link
            href="/app/investigator"
            className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300"
          >
            Open Full AI Investigator <ExternalLink size={11} />
          </Link>
        </div>

        <p className="text-[11px] text-zinc-400">
          Runs 100% locally with zero external API calls. Every answer cites real local records and never fabricates missing history.
        </p>

        {/* Quick Questions */}
        <div className="flex flex-wrap gap-1.5">
          {QUICK_TRACE_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => ask(q)}
              className="px-2.5 py-1 rounded-full border border-white/10 bg-zinc-900 hover:border-emerald-500/40 text-[11px] text-zinc-300 hover:text-white transition-colors"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Question Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(question);
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask in English, தமிழ், or Tanglish (e.g. 'yaar edit pannanga?' or '2025-01-10')"
            className="flex-1 rounded-lg bg-zinc-900 border border-white/10 px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500/50"
          />
          <button
            type="submit"
            className="px-3 py-2 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Send size={13} /> Ask
          </button>
        </form>
      </div>

      {/* Answers */}
      <div className="space-y-3">
        {history.map((item, idx) => (
          <div key={idx} className="rounded-xl border border-white/10 bg-zinc-900/50 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-white">Q: {item.q}</div>
              <div className="flex items-center gap-1.5 text-[10px] font-mono">
                <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 uppercase">
                  {item.a.language}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                  {item.a.epistemicLabel}
                </span>
              </div>
            </div>
            <p className="text-xs text-zinc-200 leading-relaxed">{item.a.answer}</p>
            <div className="text-[10px] font-mono text-zinc-500">
              Citations: <span className="text-cyan-300">{item.a.citations.join(', ') || 'None'}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
