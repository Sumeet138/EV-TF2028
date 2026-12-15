// OpenRouter client for the AI features. Server-only: the key never reaches the browser.
// Model and route are pinned (Qwen 3.8 27B on Cerebras, no fallbacks) and every call is charged
// against a hard spending cap kept in the AiLedger table.
import { ledger } from '../db/sqlite.js';

export const MODEL = 'qwen/qwen3.8-27b';
export const PROVIDER = 'cerebras';
/** USD per token on the pinned route, from OpenRouter's endpoint list (Dec 2026). Used for the worst-case hold. */
const PRICE = { in: 0.99e-6, out: 1.49e-6 };
/** Hard cap on total spend, all calls ever. AI_BUDGET_USD may lower it, never raise it. */
const parsedCap = process.env.AI_BUDGET_USD?.trim() ? Number(process.env.AI_BUDGET_USD) : NaN;
export const CAP_USD = Number.isFinite(parsedCap) && parsedCap >= 0 ? Math.min(1.0, parsedCap) : 1.0;
const MAX_OUT = 1500;
const TIMEOUT_MS = 30_000;

export class BudgetError extends Error {}
export const spent = () => ledger.get();

export type Msg =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };
export type ToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } };
export type ToolDef = { type: 'function'; function: { name: string; description: string; parameters: object } };
export type Reply = { content: string | null; reasoning: string | null; toolCalls: ToolCall[]; costUsd: number; ms: number; tokens: { in: number; out: number } };

export async function chat(messages: Msg[], tools: ToolDef[] = [], opts: { effort?: 'low' | 'medium' | 'high'; signal?: AbortSignal } = {}): Promise<Reply> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error('OPENROUTER_API_KEY is not set (root .env)');
  const body = {
    model: MODEL, messages, max_tokens: MAX_OUT, temperature: 0.2,
    ...(tools.length ? { tools, tool_choice: 'auto' } : {}),
    reasoning: { effort: opts.effort ?? 'low' },
    usage: { include: true },
    provider: { only: [PROVIDER], allow_fallbacks: false, require_parameters: true, max_price: { prompt: PRICE.in * 1e6, completion: PRICE.out * 1e6 } },
  };
  const hold = (JSON.stringify(body).length / 3) * PRICE.in + MAX_OUT * PRICE.out;

  // Reserve the worst case in one conditional statement, so parallel calls can never overshoot the cap.
  if (!ledger.hold(hold, CAP_USD)) {
    const l = ledger.get();
    throw new BudgetError(`AI budget reached: $${l.spentUsd.toFixed(4)} of $${CAP_USD.toFixed(2)} spent.`);
  }
  const t0 = Date.now();
  let cost = 0; // stays 0 unless a response reports usage: a dropped or timed-out call is not charged the hold
  try {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST', signal: opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS),
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-Title': 'EV Infra Map India' },
      body: JSON.stringify(body),
    });
    const json = await res.json() as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!res.ok || json.error) throw new Error(`OpenRouter ${res.status}: ${JSON.stringify(json.error ?? json).slice(0, 300)}`);
    const m = json.choices?.[0]?.message ?? {};
    const u = json.usage ?? {};
    cost = typeof u.cost === 'number' ? u.cost : (u.prompt_tokens ?? 0) * PRICE.in + (u.completion_tokens ?? 0) * PRICE.out;
    return { content: m.content ?? null, reasoning: m.reasoning ?? null, toolCalls: m.tool_calls ?? [], costUsd: cost, ms: Date.now() - t0, tokens: { in: u.prompt_tokens ?? 0, out: u.completion_tokens ?? 0 } };
  } finally {
    ledger.add(cost - hold, 1); // settle the hold to the real cost
  }
}
