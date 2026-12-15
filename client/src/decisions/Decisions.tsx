import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode, type RefObject } from 'react';
import { ArrowUp, X } from 'lucide-react';
import { Button } from '../ui';
import { currentRoute, hrefFor, useRoute, setParams } from '../lib/route';
import { useData } from '../lib/data';
import { formatIN } from '../lib/format';
import { parseSSE } from './stream';
import { screenOptions } from '../lib/screen';
import { Visuals } from './Visuals';
import type { ASK_LIMITS, Answer, AskEvent, AskRejection, AskRequest, Step } from '../../../server/src/ai/contract';
import './Decisions.css';

const API_BASE = import.meta.env.VITE_API_BASE ?? '/api';
// Mirrors ASK_LIMITS in the contract; `satisfies` makes the build fail if the server changes them.
const LIMITS = { minChars: 3, maxChars: 300, turnsRemembered: 4, maxTurns: 12 } as const satisfies typeof ASK_LIMITS;
const COUNT_FROM = LIMITS.maxChars - 50;
const MAX_FOLLOW_UPS = 4;

type Turn = { id: number; q: string; steps: Step[]; answer?: Answer; error?: string };

const ERRORS: Record<AskRejection['code'], string> = {
  invalid: 'That question could not be used. Ask it in 3 to 300 characters.',
  budget: 'The AI budget for this demo is used up.',
  rate: 'Too many questions at once; try again in a minute.',
  offline: 'Decisions needs the server; it is not running.',
  expired: 'That conversation expired. Ask again to start a new one.',
};

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** One line of the body with every figure that could not be traced marked. */
function markLine(line: string, bad: string[]): ReactNode {
  if (!bad.length) return line;
  const re = new RegExp(`(${bad.map(escapeRe).join('|')})`);
  return line.split(re).map((part, i) =>
    i % 2 === 1 ? <mark key={i} className="dec-unverified" title="Not found in the tool results">{part}</mark> : part,
  );
}

/** The body as the model was told to write it: bullet lines, then an optional "Next:" line. */
function Body({ body, bad }: { body: string; bad: string[] }) {
  const lines = body.split('\n').map((l) => l.trim()).filter(Boolean);
  const bullets = lines.filter((l) => /^[-*•]\s/.test(l)).map((l) => l.replace(/^[-*•]\s+/, ''));
  const rest = lines.filter((l) => !/^[-*•]\s/.test(l));
  return (
    <div className="dec-body">
      {bullets.length > 0 && <ul className="dec-points">{bullets.map((l, i) => <li key={i}>{markLine(l, bad)}</li>)}</ul>}
      {rest.map((l, i) => {
        const next = /^next:/i.test(l);
        return <p key={i} className={next ? 'dec-next' : undefined}>{next ? <><b>Next:</b> {markLine(l.replace(/^next:\s*/i, ''), bad)}</> : markLine(l, bad)}</p>;
      })}
    </div>
  );
}

function StepRow({ s }: { s: Step }) {
  return (
    <li>
      <span className="dec-step-label">{s.label}</span>
      <code className="dec-chip-code">{s.tool}</code>
      <span className="dec-ms">{formatIN(s.ms)} ms</span>
    </li>
  );
}

function AnswerView({ a, latest, onAsk, where }: { a: Answer; latest: boolean; onAsk: (q: string) => void; where: string }) {
  const bad = [...new Set(a.figures.filter((f) => !f.ok && f.text).map((f) => f.text))];
  const n = a.steps.length;
  return (
    <>
      {n > 0 && (
        <details className="dec-details">
          <summary>{n} tool call{n === 1 ? '' : 's'} · {seconds(a.ms)}{a.cached ? ' · replayed' : ''}</summary>
          <ol className="dec-steps">{a.steps.map((s, i) => <StepRow key={i} s={s} />)}</ol>
        </details>
      )}
      <h2 className="dec-headline">{a.headline}</h2>
      <Body body={a.body} bad={bad} />
      {a.visuals.length > 0 && <Visuals visuals={a.visuals} />}
      {bad.length > 0 && (
        <p className="dec-verify">{formatIN(bad.length)} of {formatIN(a.figures.length)} figures could not be traced to the data (underlined).</p>
      )}
      {a.focus && (a.focus.districtId || a.focus.state) && (
        <p className="dec-focus">
          Showing {a.focus.label} {where}
          <a href={hrefFor('planner', a.focus.districtId ? { d: a.focus.districtId } : { s: a.focus.state })}>Plan this area</a>
        </p>
      )}
      {a.notes && (
        <details className="dec-details">
          <summary>Model&apos;s notes (unchecked)</summary>
          <p className="dec-notes">{a.notes}</p>
        </details>
      )}
      {latest && a.followUps.length > 0 && (
        <ul className="dec-follow" aria-label="Follow-up questions">
          {a.followUps.slice(0, MAX_FOLLOW_UPS).map((f) => (
            <li key={f}><button type="button" className="dec-chip" onClick={() => onAsk(f)}>{f}</button></li>
          ))}
        </ul>
      )}
    </>
  );
}

// The thread lives at module level, so it survives view switches (each view mounts its own <Decisions />) and an
// in-flight question is not aborted when its view unmounts. Only reset() and a new question abort.
interface Thread { turns: Turn[]; shut: boolean; busy: boolean }
let thread: Thread = { turns: [], shut: false, busy: false };
let convId: string | undefined;
let abort: AbortController | null = null;
let nextId = 1;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const getThread = () => thread;
const setThread = (p: Partial<Thread>) => { thread = { ...thread, ...p }; subs.forEach((f) => f()); };
const patch = (id: number, f: (t: Turn) => Turn) => setThread({ turns: thread.turns.map((t) => (t.id === id ? f(t) : t)) });
const validQ = (q: string) => q.trim().length >= LIMITS.minChars && q.trim().length <= LIMITS.maxChars;

function reset() {
  abort?.abort();
  abort = null;
  convId = undefined;
  setThread({ turns: [], busy: false, shut: false });
}

/** Runs one request. Resolves 'expired' when the server no longer knows the conversation, so the caller can retry once. */
async function run(id: number, q: string, ctl: AbortController): Promise<'done' | 'expired'> {
  const live = () => abort === ctl;
  const fail = (message: string) => { if (live()) patch(id, (t) => ({ ...t, error: message })); return 'done' as const; };
  const at = currentRoute();
  const view = at.view === 'map' || at.view === 'insights' || at.view === 'corridors' ? at.view : undefined;
  const body: AskRequest = { question: q, context: { view, d: at.d ?? undefined, s: at.s ?? undefined, ...screenOptions() }, conversationId: convId };
  try {
    const res = await fetch(`${API_BASE}/decisions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    if (!res.ok || !res.body) {
      const j = (await res.json().catch(() => null)) as Partial<AskRejection> | null;
      if (res.status === 404 && j?.code === 'expired') return 'expired';
      return fail((j?.code && ERRORS[j.code]) || j?.error || 'Decisions could not answer that.');
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let finished = false;
    for (;;) {
      const { done, value } = await reader.read();
      buf += decoder.decode(value, { stream: !done });
      const parsed = parseSSE(done ? `${buf}\n\n` : buf);
      buf = parsed.rest;
      for (const ev of parsed.events) {
        if (!live()) return 'done';
        let msg: AskEvent;
        try { msg = { event: ev.event, data: JSON.parse(ev.data) } as AskEvent; } catch { continue; }
        if (msg.event === 'step') {
          const step = msg.data;
          patch(id, (t) => ({ ...t, steps: [...t.steps, step] }));
        } else if (msg.event === 'answer') {
          const a = msg.data;
          finished = true;
          convId = a.conversationId;
          patch(id, (t) => ({ ...t, answer: a, steps: a.steps }));
          // The user may have switched views while it ran: read the route now, and only steer the pages that have a focus.
          const now = currentRoute().view;
          if (now === 'map' || now === 'insights' || now === 'corridors') {
            if (a.focus?.corridor && now === 'corridors') setParams({ c: a.focus.corridor, d: null });
            else if (a.focus?.districtId) setParams({ d: a.focus.districtId, s: null }); // the district names its state
            else if (a.focus?.state) setParams({ s: a.focus.state, d: null });
          }
        } else if (msg.event === 'error') {
          finished = true;
          fail(msg.data.code === 'budget' ? ERRORS.budget : msg.data.message || 'Decisions could not answer that.');
        }
      }
      if (done) break;
    }
    if (!finished) fail('The connection closed before an answer arrived.');
    return 'done';
  } catch (e) {
    if ((e as Error).name === 'AbortError') return 'done';
    return fail(ERRORS.offline);
  }
}

async function ask(raw: string) {
  const q = raw.trim();
  if (!validQ(q)) return;
  abort?.abort();
  const id = nextId++;
  setThread({
    turns: [...thread.turns.map((t) => (t.answer || t.error ? t : { ...t, error: 'Cancelled.' })), { id, q, steps: [] }],
    shut: false, busy: true,
  });
  let ctl = new AbortController();
  abort = ctl;
  let out = await run(id, q, ctl);
  if (out === 'expired' && abort === ctl) {
    convId = undefined; // the server forgot it: start fresh, once
    patch(id, (t) => ({ ...t, steps: [] }));
    ctl = new AbortController();
    abort = ctl;
    out = await run(id, q, ctl);
    if (out === 'expired' && abort === ctl) patch(id, (t) => ({ ...t, error: ERRORS.expired }));
  }
  if (abort === ctl) { abort = null; setThread({ busy: false }); }
}

/** Rotates the empty input's placeholder by setting the attribute directly, so the 4 s timer never re-renders the chat. */
function RotatingPlaceholder({ input, items }: { input: RefObject<HTMLInputElement | null>; items: string[] }) {
  useEffect(() => {
    let i = 0;
    const el = input.current;
    if (el) el.placeholder = items[0];
    const t = window.setInterval(() => {
      if (document.hidden || !input.current) return;
      i = (i + 1) % items.length;
      input.current.placeholder = items[i];
    }, 4000);
    return () => window.clearInterval(t);
  }, [input, items]);
  return null;
}

/**
 * The Decisions chat: a floating ask bar with a thread above it, on the Map, Insights and Corridors. Each question carries
 * what the page is showing (place, colouring, layers, ranking, filter), and an answer's focus becomes the selection.
 */
export default function Decisions() {
  const route = useRoute();
  const { districtById, corridors } = useData();
  const { turns, shut, busy } = useSyncExternalStore(subscribe, getThread);
  const [question, setQuestion] = useState('');
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const inputId = useId();

  const place = route.d ? districtById.get(route.d) : undefined;
  const state = place?.state ?? route.s;
  const corridor = route.view === 'corridors' ? corridors.find((c) => c.id === route.params.get('c')) : undefined;
  const suggestions = useMemo(
    () =>
      route.view === 'corridors'
        ? corridor
          ? [`Where are the longest gaps on ${corridor.name}?`, `How many stations does ${corridor.name} need?`, 'Which corridor has the longest gap?']
          : state
            ? [`Which highways through ${state} have the longest gaps?`, 'Which corridor needs the most stations?', 'Which corridor is best served?']
            : ['Which corridor has the longest gap?', 'Which corridor needs the most stations?', 'How far apart are stations on NH 48?']
      : place
        ? [`Compare ${place.name} and ${place.name === 'Pune' ? 'Amravati' : 'Pune'}`, `Where should ${place.name} add chargers first?`, `How far apart are chargers in ${place.name}?`]
        : state
          ? [`Which districts in ${state} have the widest gap?`, `Compare ${state} and ${state === 'Kerala' ? 'Gujarat' : 'Kerala'}`, `Where should ${state} add chargers first?`]
          : ['Which states are most stretched?', 'Compare Pune and Amravati', 'Where should the next 100 chargers go?'],
    [place, state, corridor, route.view],
  );
  // First suggestion everywhere: the page itself.
  const prompts = useMemo(() => ['What is this page showing?', ...suggestions], [suggestions]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useLayoutEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, shut]);

  const send = (raw: string) => {
    if (!validQ(raw)) return;
    setQuestion('');
    void ask(raw);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!busy) send(question);
  };

  const len = question.length;
  const valid = question.trim().length >= LIMITS.minChars;
  const showSuggest = focused && question === '' && !busy && turns.length === 0;
  const open = turns.length > 0 && !shut;
  const where = route.view === 'map' ? 'on the map' : 'here';
  const lastId = turns[turns.length - 1]?.id;

  return (
    <div className="dec">
      {showSuggest && (
        <ul className="dec-follow" aria-label="Suggested questions">
          {prompts.map((s) => (
            <li key={s}>
              {/* onMouseDown keeps the input focused so the chips do not vanish before the click lands */}
              <button type="button" className="dec-chip" onMouseDown={(e) => e.preventDefault()} onClick={() => send(s)}>{s}</button>
            </li>
          ))}
        </ul>
      )}

      <section className="dec-card" aria-label="Decisions thread" hidden={!open}>
        <header className="dec-head">
          <span className="dec-title">Decisions</span>
          <Button variant="ghost" className="dec-new" onClick={reset}>New</Button>
          <Button variant="ghost" className="dec-close" aria-label="Hide thread" onClick={() => setThread({ shut: true })}><X aria-hidden="true" /></Button>
        </header>
        <div className="dec-thread" ref={threadRef} aria-live="polite">
          {turns.map((t) => (
            <article key={t.id} className="dec-turn">
              <p className="dec-q">{t.q}</p>
              {t.error ? (
                <p className="dec-error" role="alert">{t.error}</p>
              ) : t.answer ? (
                <AnswerView a={t.answer} latest={t.id === lastId} onAsk={send} where={where} />
              ) : (
                <ol className="dec-steps dec-live">
                  {t.steps.map((s, i) => <StepRow key={i} s={s} />)}
                  <li className="dec-working">Working it out</li>
                </ol>
              )}
            </article>
          ))}
        </div>
      </section>

      <RotatingPlaceholder input={inputRef} items={suggestions} />
      <form className="dec-bar" onSubmit={onSubmit}>
        <label className="sr-only" htmlFor={inputId}>Ask Decisions</label>
        <input
          id={inputId}
          ref={inputRef}
          className="dec-input"
          type="text"
          value={question}
          maxLength={LIMITS.maxChars}
          placeholder={suggestions[0]}
          autoComplete="off"
          onChange={(e) => setQuestion(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        {len >= COUNT_FROM && <span className="dec-count" aria-label={`${LIMITS.maxChars - len} characters left`}>{LIMITS.maxChars - len}</span>}
        <Button variant="primary" type="submit" className="dec-send" aria-label="Ask" disabled={!valid || busy}>
          <ArrowUp aria-hidden="true" />
        </Button>
      </form>
    </div>
  );
}
