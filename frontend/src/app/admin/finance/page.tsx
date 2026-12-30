'use client';

import { useState } from 'react';
import { AdminLayout } from '../components/AdminLayout';
import { useCollection } from '../../../components/tracker/data';
import { Panel, State, Status } from '../../../components/tracker/UI';

export default function FinancePage() {
  const [tab, setTab] = useState<'invoices' | 'payments'>('invoices');
  const [page, setPage] = useState(1);
  const { data, error } = useCollection('/finance/' + tab + '/?page=' + page);
  return <AdminLayout title="Finance" subtitle="Invoices and payments" activePath="/admin/finance">
    <Panel title="Financial register" description="Existing invoice and payment records.">
      <div className="tracker-filter flex gap-3">{(['invoices','payments'] as const).map(t =>
        <button key={t} className={tab === t ? 'tracker-button' : 'tracker-text-button'} onClick={() => { setTab(t); setPage(1); }}>{t === 'invoices' ? 'Invoices' : 'Payments'}</button>)}</div>
      <State loading={!data && !error} error={error} empty={data && !data.rows.length ? 'No records to display.' : undefined}>
        {data?.rows.map(row => <div className="tracker-row" key={String(row.id)}>
          <div><strong>{String(row.invoice_number || row.payment_number || row.reference || row.id)}</strong>
            <p>{tab === 'invoices' ? 'Total: ' + String(row.total_amount ?? '—') + ' · Balance: ' + String(row.balance_due ?? '—') : 'Amount: ' + String(row.amount ?? '—')}</p></div>
          <Status value={String(row.status || '')}/>
        </div>)}
      </State>
      <div className="tracker-pagination"><button disabled={page === 1} onClick={() => setPage(page-1)}>Previous</button>
        <span>Page {page}</span><button disabled={!data?.next} onClick={() => setPage(page+1)}>Next</button></div>
    </Panel>
  </AdminLayout>;
}
