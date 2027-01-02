"use client";

import { useRef, useState } from "react";
import { SendHorizonal, MessageSquareText, Table2, Sparkles } from "lucide-react";
import type { AnalystReply } from "@/lib/analyst";

type Reply = AnalystReply & { source?: "llm" | "rules"; error?: string };

interface Turn { who: "you" | "analyst"; text: string; reply?: Reply }

const QUICK = [
  "Analyse my Meta Ads performance over the last 30 days",
  "Why has ROAS dropped this week?",
  "Find my five best-performing creatives",
  "Which campaigns should I scale?",
  "Which products should I advertise more aggressively?",
  "What are the three most important things I should do today?",
];

export default function AnalystPage() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function ask(q: string) {
    const question = q.trim();
    if (!question || busy) return;
    setTurns((t) => [...t, { who: "you", text: question }]);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch("/api/analyst", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const reply: Reply = await res.json();
      setTurns((t) => [...t, { who: "analyst", text: reply.answer, reply }]);
    } catch {
      setTurns((t) => [...t, { who: "analyst", text: "Request failed — try again." }]);
    }
    setBusy(false);
    inputRef.current?.focus();
  }

  return (
    <div className="flex flex-col h-[calc(100vh-48px)]">
      <div className="mb-4">
        <h1 className="text-xl font-semibold tracking-tight">AI Analyst</h1>
        <p className="text-sm text-muted mt-1">
          The AI analyst plans which analytics tools to call, then answers from computed data —
          every number is verified, never generated. Falls back to the rule analyst if the AI call fails.
        </p>
      </div>

      <div className="flex-1 overflow-y-auto flex flex-col gap-4 pr-2 min-h-0">
        {turns.length === 0 && (
          <div className="card p-5">
            <div className="flex items-center gap-2 text-sm font-medium mb-3">
              <MessageSquareText size={16} className="text-s1" /> Try asking
            </div>
            <div className="flex flex-wrap gap-2">
              {QUICK.map((q) => (
                <button
                  key={q}
                  onClick={() => ask(q)}
                  className="text-xs text-left rounded-lg border border-line px-3 py-2 text-ink2 hover:bg-surface2/60 hover:text-ink transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {turns.map((t, i) =>
          t.who === "you" ? (
            <div key={i} className="flex justify-end">
              <div className="max-w-[75%] rounded-xl rounded-br-sm bg-s1/15 border border-s1/25 px-4 py-2.5 text-sm">{t.text}</div>
            </div>
          ) : (
            <div key={i} className="max-w-[85%]">
              <div className="flex items-center gap-1.5 mb-1 text-[10px] uppercase tracking-wide text-muted">
                <Sparkles size={11} />
                {t.reply?.source === "rules" ? "rule analyst" : "AI · tool-grounded"}
              </div>
              <div className="rounded-xl rounded-bl-sm bg-surface border border-line px-4 py-3 text-sm leading-relaxed whitespace-pre-line">
                {t.reply?.error ? <span className="text-crit">{t.reply.error}</span> : t.text}
              </div>
              {t.reply?.bullets?.length ? (
                <ul className="mt-2 flex flex-col gap-1.5">
                  {t.reply.bullets.map((b, j) => (
                    <li key={j} className="text-xs text-ink2 leading-relaxed flex gap-2">
                      <span className="text-muted shrink-0">·</span>{b}
                    </li>
                  ))}
                </ul>
              ) : null}
              {t.reply?.table && (
                <div className="mt-2.5 rounded-lg border border-line overflow-x-auto">
                  <div className="flex items-center gap-1.5 px-3 pt-2 text-[10px] uppercase tracking-wide text-muted">
                    <Table2 size={11} /> evidence table
                  </div>
                  <table className="w-full text-xs tabular">
                    <thead>
                      <tr>
                        {t.reply.table.headers.map((h, j) => (
                          <th key={j} className={"px-3 py-1.5 text-[10px] font-medium text-muted uppercase " + (j === 0 ? "text-left" : "text-right")}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {t.reply.table.rows.map((row, j) => (
                        <tr key={j}>
                          {row.map((cell, k) => (
                            <td key={k} className={"px-3 py-1.5 border-t border-line " + (k === 0 ? "text-left text-ink2" : "text-right")}>{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )
        )}
        {busy && <div className="text-xs text-muted">Thinking — planning analytics calls…</div>}
      </div>

      <form
        className="flex gap-2 pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
      >
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about campaigns, creatives, products, RTO, funnel…"
          className="flex-1 rounded-lg bg-surface border border-line px-4 py-2.5 text-sm outline-none placeholder:text-muted focus:border-s1/60"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="rounded-lg bg-s1 text-white px-4 disabled:opacity-40 flex items-center"
          aria-label="Send"
        >
          <SendHorizonal size={16} />
        </button>
      </form>
    </div>
  );
}
