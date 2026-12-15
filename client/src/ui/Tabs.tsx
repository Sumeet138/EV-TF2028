import type { KeyboardEvent } from 'react';

export interface TabsProps<V extends string> {
  /** Tabs get id `${id}-${tab}` and aria-controls `${id}-panel`; give the panel that id and role="tabpanel". */
  id?: string;
  label: string;
  value: V;
  items: { id: V; label: string }[];
  onChange: (v: V) => void;
  className?: string;
}
/** Tab buttons only; the view renders the matching panel (see `id`). */
export function Tabs<V extends string>({ id, label, value, items, onChange, className = '' }: TabsProps<V>) {
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = items.findIndex((t) => t.id === value);
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const next = e.key === 'Home' ? items[0] : e.key === 'End' ? items[items.length - 1] : items[(i + step + items.length) % items.length];
    onChange(next.id);
    (e.currentTarget.querySelector(`[data-tab="${next.id}"]`) as HTMLElement | null)?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className={`tabs ${className}`} onKeyDown={onKey}>
      {items.map((t) => (
        <button
          key={t.id}
          role="tab"
          id={id && `${id}-${t.id}`}
          aria-controls={id && `${id}-panel`}
          type="button"
          data-tab={t.id}
          aria-selected={t.id === value}
          tabIndex={t.id === value ? 0 : -1}
          onClick={() => onChange(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
