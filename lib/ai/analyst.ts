// Agentic LLM analyst (Phase 3). The model plans which analytics tools to call,
// loops until it has enough data, then writes the answer. Numbers may only come
// from the system-prompt snapshot or a tool result — the prompt forbids free-
// handed figures. Any failure throws; the API route falls back to the rule
// analyst.
import type { AnalystReply } from "@/lib/analyst";
import { llmConfig } from "@/lib/ai/config";
import { toolSchemas, runTool } from "@/lib/ai/tools";
import { lastWindow, kpis, pct } from "@/lib/analytics/aggregate";
import { runRules } from "@/lib/analytics/rules";
import { dataEndDate } from "@/lib/data";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const MAX_ROUNDS = 6;
const TIMEOUT_MS = 60_000;

interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
}

const n = (x: number) => x.toLocaleString("en-IN", { maximumFractionDigits: 0 });
const inr = (x: number) => "₹" + n(Math.round(x));
const r2 = (x: number) => x.toFixed(2);

function systemPrompt(): string {
  const end = dataEndDate();
  const w = lastWindow(end, 30);
  const k = kpis(w);
  const findings = runRules(w).slice(0, 5);
  const snapshot = [
    `DATA WINDOW: latest data ${end}; snapshot below covers ${w.from}..${w.to} (last 30 days).`,
    `Account KPIs: spend ${inr(k.metrics.spend)}, revenue ${inr(k.metrics.revenue)}, ROAS ${r2(k.roas)}x, CPA ${inr(k.cpa)}, CTR ${(k.ctr * 100).toFixed(2)}%.`,
    `Delivered ROAS ${r2(k.deliveredRoas)}x, break-even ROAS ${r2(k.breakEvenRoas)}x, net contribution after all costs ${inr(k.netContribution)}.`,
    `Orders: ${k.os.total} total, ${k.os.delivered} delivered, ${k.os.rto} RTO, ${k.os.returned} returned; RTO rate ${(k.os.rtoRate * 100).toFixed(1)}%.`,
    `Top findings (verified, pre-computed):`,
    ...findings.map((f) => `- [${f.severity}] ${f.title} → ${f.recommendation}`),
  ].join("\n");

  return `You are the growth analyst for Urban Naari, an Indian D2C women's ethnic-wear brand running Meta Ads with mostly COD (cash on delivery) orders.

BUSINESS CONTEXT
- Meta-attributed revenue overstates what the brand banks: RTO (refused deliveries) and returns never convert to cash. Always weigh delivered revenue and net contribution, not raw ROAS.
- Unit economics baked into every computation: gateway 2.2% of revenue, reverse shipping ₹70 per RTO/return, full RTO cost ₹140 (wasted forward + reverse pickup). Break-even ROAS is derived from the account's own contribution margin on delivered revenue.
- "Delivered ROAS" = delivered Shopify revenue ÷ Meta spend — the honest number.

TOOLS
You have analytics tools. Plan: call what you need, one or a few per round, then answer. Typical patterns:
- "Why did performance drop?" → compare_windows(7), get_campaigns for last+prior, get_daily_series.
- "Which creative is best?" → get_ads(30).
- "Which product to scale?" → get_products(30).
- "RTO/city question?" → get_orders, get_cities.
Don't re-call a tool with the same arguments. ${end ? `The data ends ${end}; interpret "this week" and "last month" relative to that date, not today.` : "No dated stats are connected yet."}

SNAPSHOT (already computed, no need to re-call for these)
${snapshot}

RULES
1. Every number you state must come from the snapshot or a tool result. Never estimate or invent figures; if data doesn't cover the question, say so plainly.
2. Answer in the user's language. Be direct and specific — lead with the answer, then the reasoning, then 2-4 concrete actions where relevant.
3. rupee amounts are INR. Quote ROAS with an × suffix (e.g. 2.4×).
4. When raw ROAS and delivered ROAS differ meaningfully, say so and explain why (RTO/returns).

OUTPUT FORMAT (mandatory)
Reply with ONLY a JSON object, no markdown fences, matching exactly:
{"answer": "2-4 sentence direct answer", "bullets": ["supporting point with numbers", "...", "optional action items"], "table": {"headers": ["Label", "..."], "rows": [["cell", "..."]]}, "intent": "short_snake_case_intent"}
- "bullets": 2-6 strings, each carrying a specific number or action.
- "table": optional — include only when a small comparison table genuinely helps (max 6 rows).
- "intent": e.g. performance_summary, why_deterioration, scale, product_profitability, cod_rto, funnel, geo, top_creatives, today_actions, compare_weeks, custom.
- If you cannot answer from the data, return the same JSON shape with "answer" explaining what data is missing and "bullets" listing what to connect or ask instead.`;
}

function parseReply(raw: string): AnalystReply {
  let text = raw.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) text = fence[1].trim();
  const jsonStart = text.indexOf("{");
  if (jsonStart === -1) throw new Error("no JSON object in model reply");
  // Find the matching closing brace (reply may trail prose).
  let depth = 0;
  let endIdx = -1;
  for (let i = jsonStart; i < text.length; i++) {
    const ch = text[i];
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) { endIdx = i; break; }
    }
  }
  if (endIdx === -1) throw new Error("unterminated JSON in model reply");
  const obj = JSON.parse(text.slice(jsonStart, endIdx + 1)) as Partial<AnalystReply>;
  if (typeof obj.answer !== "string" || !obj.answer.trim()) throw new Error("model reply missing answer");
  const bullets = Array.isArray(obj.bullets) ? obj.bullets.filter((b): b is string => typeof b === "string" && b.trim().length > 0) : [];
  const table = obj.table && Array.isArray(obj.table.headers) && Array.isArray(obj.table.rows)
    ? { headers: obj.table.headers.map(String), rows: obj.table.rows.map((row) => (Array.isArray(row) ? row.map(String) : [])) }
    : undefined;
  return {
    answer: obj.answer,
    bullets,
    table,
    intent: typeof obj.intent === "string" ? obj.intent : "custom",
  };
}

async function chat(messages: ChatMessage[], tools: boolean): Promise<ChatMessage> {
  const { apiKey, model } = llmConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(OPENROUTER_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "X-Title": "Urban Naari Analyst",
      },
      body: JSON.stringify({
        model,
        messages,
        ...(tools ? { tools: toolSchemas(), tool_choice: "auto" } : {}),
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`OpenRouter ${res.status}: ${body.slice(0, 300)}`);
    }
    const data = (await res.json()) as { choices?: { message?: ChatMessage }[] };
    const msg = data.choices?.[0]?.message;
    if (!msg) throw new Error("OpenRouter returned no message");
    return msg;
  } finally {
    clearTimeout(timer);
  }
}

export async function answerWithLLM(question: string): Promise<AnalystReply> {
  const { model } = llmConfig();
  const sys = systemPrompt();
  const messages: ChatMessage[] = [
    { role: "system", content: sys },
    { role: "user", content: question },
  ];

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const isLast = round === MAX_ROUNDS - 1;
    const msg = await chat(messages, !isLast);
    if (msg.tool_calls?.length && !isLast) {
      messages.push({ role: "assistant", content: msg.content, tool_calls: msg.tool_calls });
      for (const tc of msg.tool_calls) {
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(tc.function.arguments || "{}") as Record<string, unknown>;
        } catch {
          // Malformed arguments — hand the model an error result, not a crash.
        }
        const result = runTool(tc.function.name, args);
        messages.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(result) });
      }
      continue;
    }
    // Plain content (or final round with tools withdrawn) — parse the JSON.
    try {
      return parseReply(msg.content ?? "");
    } catch {
      if (isLast) break;
      messages.push({ role: "assistant", content: msg.content });
      messages.push({ role: "user", content: "Your reply was not the required JSON object. Reply again with ONLY the JSON object, no other text." });
    }
  }
  throw new Error("LLM analyst did not converge");
}
