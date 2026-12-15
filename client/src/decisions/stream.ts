/** Server-sent events parsing for the Decisions endpoint. Pure; the wire shapes live in server/src/ai/contract.ts. */

export interface SSEEvent {
  event: string;
  data: string;
}

/**
 * Parse as many complete events as `buffer` holds. A chunk may end mid-line or mid-event, so the unparsed
 * remainder is returned and must be prepended to the next chunk. Handles \n, \r\n and \r line ends,
 * comment lines (": ping") and multi-line data.
 */
export function parseSSE(buffer: string): { events: SSEEvent[]; rest: string } {
  const text = buffer.replace(/\r\n/g, '\n').replace(/\r(?!$)/g, '\n');
  const blocks = text.split('\n\n');
  const rest = blocks.pop() ?? '';
  const events: SSEEvent[] = [];
  for (const block of blocks) {
    let event = 'message';
    const data: string[] = [];
    for (const line of block.split('\n')) {
      if (line === '' || line.startsWith(':')) continue;
      const i = line.indexOf(':');
      const field = i === -1 ? line : line.slice(0, i);
      let value = i === -1 ? '' : line.slice(i + 1);
      if (value.startsWith(' ')) value = value.slice(1);
      if (field === 'event') event = value;
      else if (field === 'data') data.push(value);
    }
    if (data.length) events.push({ event, data: data.join('\n') });
  }
  return { events, rest };
}

export type { AskEvent } from '../../../server/src/ai/contract';
