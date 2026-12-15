// What the current page is showing, beyond the address: map colouring and layers, Insights ranking and band,
// the selected corridor and its ranking.
// Pages report it while mounted; Decisions sends it with each question so "what is this?" is about this screen.
import { useEffect } from 'react';
import type { ScreenContext } from '../../../server/src/ai/contract';

export type ScreenOptions = Pick<ScreenContext, 'colour' | 'layers' | 'by' | 'band' | 'c' | 'cby'>;

let current: ScreenOptions = {};

/** The options the mounted page reported, or none. */
export const screenOptions = (): ScreenOptions => current;

/** Report this page's options while it is mounted. Pass a stable key (e.g. JSON) so it updates only on change. */
export function useScreenOptions(options: ScreenOptions) {
  const key = JSON.stringify(options);
  useEffect(() => {
    current = JSON.parse(key) as ScreenOptions;
    return () => { current = {}; };
  }, [key]);
}
