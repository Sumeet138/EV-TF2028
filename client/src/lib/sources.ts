import type { Meta } from '../types';

/** The logged source whose name contains `key`, e.g. findSource(meta, 'geoBoundaries'). */
export const findSource = (meta: Meta, key: string) => meta.sources.find((s) => s.name.includes(key));

/** The vintage a source states in brackets after its layer, e.g. "Road geometry (June 2022)" -> "June 2022". */
export const sourceVintage = (meta: Meta, key: string): string | null =>
  findSource(meta, key)?.layer.match(/\(([^)]+)\)/)?.[1] ?? null;
