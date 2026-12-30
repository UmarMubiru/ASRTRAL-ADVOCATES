'use client';

import { FolderOpen, CalendarDays, Check, Clock3, Hourglass } from 'lucide-react';
import { AdminLayout } from '../components/AdminLayout';
import { useCollection, type Row } from '../../../components/tracker/data';
import { BackendStatus } from '../../../components/tracker/BackendStatus';

const compliance = [
  { title: 'Complete', icon: Check },
  { title: 'Open', icon: Clock3 },
  { title: 'Under Review', icon: Hourglass },
];

export default function Dashboard() {
  const cases = useCollection('/tracker/cases/');
  const tasks = useCollection('/tracker/tasks/');
  const upcoming = (tasks.data?.rows || []).filter((row: Row) =>
    row.due_at && !['completed', 'cancelled'].includes(String(row.status))
  ).slice(0, 5);
  const upcomingCount = tasks.data ? upcoming.length : null;
  return <AdminLayout title="Dashboard" subtitle="Your practice at a glance" activePath="/admin/dashboard" upcomingCount={upcomingCount}>
    <div className="tracker-reference-dashboard">
      <div className="tracker-reference-three">
        <section className="tracker-reference-card">
          <h3>Compliance Overview</h3>
          {compliance.map(({title,icon: Icon}) => <div className="tracker-reference-bar" key={title}>
            <i><Icon size={14}/></i><span>{title}</span><u/><b>—</b>
          </div>)}
          <p className="tracker-reference-muted">Compliance data is not yet available.</p>
        </section>
        <section className="tracker-reference-card">
          <h3>Upcoming Actions</h3>
          {!tasks.data && !tasks.error ? <div className="tracker-reference-empty">Loading actions…</div>
            : tasks.error ? <div className="tracker-reference-empty"><CalendarDays/><b>Actions unavailable</b><span>Could not load your tasks.</span></div>
            : upcoming.length ? <div className="tracker-reference-list">{upcoming.map((row: Row) =>
              <div key={String(row.id)}><b>{String(row.title || 'Task')}</b>
                <span>{row.due_at ? new Date(String(row.due_at)).toLocaleDateString() : 'No due date'}</span></div>)}</div>
            : <div className="tracker-reference-empty"><CalendarDays/><b>No upcoming actions</b><span>Tasks with due dates will appear here.</span></div>}
        </section>
        <section className="tracker-reference-card">
          <h3>Recent Cases <a href="/admin/cases">View All →</a></h3>
          {!cases.data && !cases.error ? <div className="tracker-reference-empty">Loading cases…</div>
            : cases.error ? <div className="tracker-reference-empty"><FolderOpen/><b>Cases unavailable</b><span>Could not load the case register.</span></div>
            : cases.data?.rows.length ? <div className="tracker-reference-list">{cases.data.rows.slice(0, 5).map((row: Row) =>
              <a href="/admin/cases" key={String(row.id)}><b>{String(row.reference || 'Case')}</b><span>{String(row.title || '')}</span></a>)}</div>
            : <div className="tracker-reference-empty"><FolderOpen/><b>No cases yet</b><span>New case records will appear here.</span></div>}
        </section>
      </div>
      <BackendStatus/>
    </div>
  </AdminLayout>;
}
