import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { hrefFor, setParams, useRoute, type View } from '../lib/route';
import './Doc.css';

export interface TocPart { part: string; items: { id: string; label: string }[] }
export interface Fact { value: string; label: string; note?: ReactNode }

/**
 * A reading page: header with a band of figures, a contents list that follows the scroll, then the sections.
 * The address is hash-routed, so a section is addressed as ?sec=<id>, not as an #anchor.
 */
export function Doc({ title, lead, facts, toc, next, className, children }: {
  title: string; lead: ReactNode; facts: Fact[]; toc: TocPart[]; next?: { view: View; label: string }; className?: string; children: ReactNode;
}) {
  const route = useRoute();
  const ids = toc.flatMap((p) => p.items.map((i) => i.id)).join(' ');
  const [active, setActive] = useState(() => route.params.get('sec') ?? ids.split(' ')[0]);

  // Follow the scroll: the section crossing the upper third of the window is the current one.
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => { for (const e of entries) if (e.isIntersecting) setActive(e.target.id); },
      { rootMargin: '-35% 0px -60% 0px' },
    );
    for (const id of ids.split(' ')) { const el = document.getElementById(id); if (el) io.observe(el); }
    return () => io.disconnect();
  }, [ids]);

  // Arriving on a link to a section, and Back or Forward between sections. A TOC click scrolls itself (smoothly), so it is skipped here.
  const clicked = useRef<string | null>(null);
  const sec = route.params.get('sec');
  useEffect(() => {
    if (!sec) return;
    if (clicked.current === sec) { clicked.current = null; return; }
    setActive(sec);
    const t = requestAnimationFrame(() => document.getElementById(sec)?.scrollIntoView());
    return () => cancelAnimationFrame(t);
  }, [sec]);

  const go = (e: MouseEvent, id: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return; // let the browser open a new tab
    e.preventDefault();
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(id)?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    clicked.current = id;
    setParams({ sec: id });
    setActive(id);
  };

  return (
    <main id="main" className="doc">
      <header className="doc-wrap doc-head">
        <h1>{title}</h1>
        <p className="doc-lead">{lead}</p>
        <dl className="doc-facts">
          {facts.map((f) => (
            <div key={f.label}><dd>{f.value}</dd><dt>{f.label}</dt>{f.note && <p>{f.note}</p>}</div>
          ))}
        </dl>
      </header>
      <div className="doc-wrap doc-body">
        <nav className="doc-toc" aria-label="On this page">
          {toc.map((p) => (
            <div key={p.part}>
              <p>{p.part}</p>
              <ul>
                {p.items.map((i) => (
                  <li key={i.id}>
                    <a href={hrefFor(route.view, { sec: i.id })} onClick={(e) => go(e, i.id)} aria-current={active === i.id ? 'location' : undefined}>{i.label}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <article className={`doc-content${className ? ` ${className}` : ''}`}>
          {children}
          {next && <a className="doc-next" href={hrefFor(next.view)}><span>Next</span><strong>{next.label}</strong><ArrowRight aria-hidden="true" size={20} /></a>}
        </article>
      </div>
    </main>
  );
}

export function DocSection({ id, title, children }: { id: string; title: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="doc-sec" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>{title}</h2>
      {children}
    </section>
  );
}
