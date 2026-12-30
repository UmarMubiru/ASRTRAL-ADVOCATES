'use client';

import { History } from 'lucide-react';
import { AdminLayout } from '../../components/AdminLayout';
import { useCollection, type Row } from '../../../../components/tracker/data';
import { Panel, State } from '../../../../components/tracker/UI';

export default function TeamActivityPage() {
  const events = useCollection('/tracker/team/activity/');
  return <AdminLayout title="Activity Center" subtitle="Review account, role and access activity" activePath="/admin/team/activity">
    <Panel title="Recent activity" description="Account, role and access changes recorded for review and accountability.">
      <State loading={!events.data && !events.error} error={events.error}
        empty={events.data && !events.data.rows.length ? 'No team activity recorded yet.' : undefined}>
        {events.data?.rows.map((event: Row) => <article className="tracker-team-event" key={String(event.id)}>
          <History size={17}/><div><strong>{String(event.action).replaceAll('_', ' ')}</strong>
            <p>{String(event.actor_name)} · {String(event.target_email || event.role_name || (event.details as Row | undefined)?.role_name || '')}</p>
            <small>{event.created_at ? new Date(String(event.created_at)).toLocaleString() : ''}</small></div>
        </article>)}
      </State>
    </Panel>
  </AdminLayout>;
}
