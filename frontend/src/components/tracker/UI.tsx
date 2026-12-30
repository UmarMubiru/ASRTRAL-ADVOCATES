import Link from 'next/link';
import type { ReactNode } from 'react';

export function Panel({ title, description, action, children }: {
  title: string; description?: string; action?: ReactNode; children: ReactNode;
}) {
  return <section className="tracker-panel">
    <div className="tracker-panel-heading"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{action}</div>
    {children}
  </section>;
}

export function State({ loading, error, empty, children }: {
  loading?: boolean; error?: boolean; empty?: string; children?: ReactNode;
}) {
  if (loading) return <p className="tracker-state" role="status">Loading…</p>;
  if (error) return <p className="tracker-state" role="status">Unable to load this information. Please try again.</p>;
  if (empty) return <p className="tracker-state">{empty}</p>;
  return <>{children}</>;
}

export function ActionLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link className="tracker-action" href={href}>{children}</Link>;
}

export function Status({ value }: { value: string }) {
  return <span className="tracker-status">{value.replaceAll('_', ' ')}</span>;
}
