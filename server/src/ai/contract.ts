// The Decisions wire contract: the one definition both sides use. The server builds these shapes; the client
// imports this file type-only (client/src/decisions), so a change here fails the client's typecheck until it follows.

/** What the asker is looking at. The server turns it into a plain description, so "what is this?" has an answer. */
export const SCREEN = {
  views: ['map', 'insights', 'corridors'],
  colours: ['biv', 'gap', 'evpc'], // map: EVs against chargers, gap score, EVs per charger
  layers: ['chargers', 'substations', 'corridors', 'sites', 'context', 'power', 'cities'],
  ranks: ['gap', 'epc', 'add', 'evs'], // insights: gap score, EVs per charger, chargers to add, EVs
  corridorRanks: ['add', 'maxgap', 'spacing', 'near'], // corridors: stations to add, longest gap, mean spacing, stations near
} as const;
export interface ScreenContext {
  view?: (typeof SCREEN.views)[number];
  d?: string; // selected district id
  s?: string; // state in focus
  colour?: (typeof SCREEN.colours)[number];
  layers?: (typeof SCREEN.layers)[number][];
  by?: (typeof SCREEN.ranks)[number];
  band?: 1 | 2 | 3 | 4 | 5; // gap band filter
  c?: string; // corridors: selected corridor id, e.g. "nh-48"
  cby?: (typeof SCREEN.corridorRanks)[number]; // corridors: ranking
}

/** POST /api/decisions body. A follow-up sends the conversationId it was given; the server keeps the history. */
export interface AskRequest {
  question: string; // 3 to 300 characters
  context?: ScreenContext;
  conversationId?: string;
}

/** Rejections before the stream opens: HTTP 400, 404 or 409 (expired or full conversation), 413, 429 or 503 with this body. */
export interface AskRejection {
  error: string;
  code: 'invalid' | 'budget' | 'rate' | 'offline' | 'expired';
}

export type Focus = { districtId?: string; state?: string; corridor?: string; label: string };
export type Figure = { text: string; value: number; ok: boolean };
export type Step = { tool: string; label: string; ms: number };

export type Visual =
  | { kind: 'bars'; title: string; unit: string; modelled: boolean; rows: { label: string; sub?: string; value: number }[] }
  | { kind: 'columns'; title: string; unit: string; modelled: boolean; partialLast: boolean; rows: { label: string; value: number }[] }
  | { kind: 'stats'; title: string; modelled: boolean; items: { label: string; value: number | string; unit?: string }[] }
  | { kind: 'table'; title: string; modelled: boolean; columns: string[]; rows: (string | number)[][] };

export interface Answer {
  conversationId: string;
  turn: number; // 1 for the first question in a conversation
  headline: string;
  body: string; // "- " bullet lines, then an optional "Next: ..." line
  followUps: string[]; // up to 4 questions the tools can answer, about the same place or a natural comparison
  figures: Figure[];
  visuals: Visual[];
  focus: Focus | null;
  steps: Step[];
  notes: string | null; // the model's reasoning, unchecked
  model: string;
  costUsd: number;
  ms: number;
  cached: boolean;
}

/** Server-sent events on the 200 response, in order: step*, then answer or error. */
export type AskEvent =
  | { event: 'step'; data: Step }
  | { event: 'answer'; data: Answer }
  | { event: 'error'; data: { code: 'failed' | 'budget'; message: string } };

export const ASK_LIMITS = { minChars: 3, maxChars: 300, turnsRemembered: 4, maxTurns: 12 } as const;
