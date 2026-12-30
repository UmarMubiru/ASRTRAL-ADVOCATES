'use client';

import { useState } from 'react';
import { AdminLayout } from '../components/AdminLayout';
import { useCollection, type Row } from '../../../components/tracker/data';
import { Panel, State, Status } from '../../../components/tracker/UI';

export default function CasesPage() {
  const [search, setSearch] = useState('');
  const { data, error } = useCollection('/tracker/cases/' + (search ? '?search=' + encodeURIComponent(search) : ''));
  return <AdminLayout title="Cases" subtitle="Legal case management" activePath="/admin/cases" onSearch={setSearch}>
    <div className="tracker-stack">
      <Panel title="Case register" description="Search and review the matters recorded in ASTRAL Tracker.">
        <State loading={!data && !error} error={error}
          empty={data && !data.rows.length ? 'No cases have been added yet.' : undefined}>
          {data?.rows.map((row: Row) => <div className="tracker-row" key={String(row.id)}>
            <div><strong>{String(row.reference || 'Unnumbered case')} · {String(row.title || '')}</strong>
              <p>{String(row.client_name || '')}</p></div><Status value={String(row.status || '')}/>
          </div>)}
        </State>
      </Panel>
    </div>
  </AdminLayout>;
}
