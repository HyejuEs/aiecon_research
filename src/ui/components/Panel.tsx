import type { ReactNode } from 'react';

interface PanelProps {
  title?: string;
  children: ReactNode;
  className?: string;
}

/** White rounded container with a chunky bottom edge. */
export function Panel({ title, children, className = '' }: PanelProps) {
  return (
    <section className={`panel ${className}`.trim()}>
      {title && <h2 className="panel__title text-heading">{title}</h2>}
      {children}
    </section>
  );
}
