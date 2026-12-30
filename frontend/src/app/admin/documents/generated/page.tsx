'use client';

import { useState } from 'react';
import { Check, Download, FileText, GitCompareArrows, History } from 'lucide-react';
import { AdminLayout } from '../../components/AdminLayout';
import { useAuth } from '../../../../contexts/AuthContext';
import { request, useCollection, type Row } from '../../../../components/tracker/data';
import { Panel, State } from '../../../../components/tracker/UI';

export default function GeneratedDocumentsPage() {
  const { token } = useAuth();
  const [refresh, setRefresh] = useState(0);
  const [message, setMessage] = useState('');
  const [versions, setVersions] = useState<Row[]>([]);
  const [changes, setChanges] = useState<string[]>([]);
  const [activity, setActivity] = useState<Row[]>([]);
  const docs = useCollection('/tracker/generated-documents/?refresh=' + refresh);

  async function download(row: Row) {
    if (!token) return;
    try {
      const response = await fetch(String(row.download_url), { headers: { Authorization: 'Bearer ' + token } });
      if (!response.ok) throw new Error('Download failed.');
      const objectUrl = URL.createObjectURL(await response.blob());
      const anchor = window.document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = String(row.file_name || row.name || 'document.docx');
      anchor.click();
      URL.revokeObjectURL(objectUrl);
    } catch {
      setMessage('The generated document could not be downloaded.');
    }
  }

  async function approve(id: unknown) {
    if (!token || !window.confirm('Approve this version for release?')) return;
    try {
      await request('/tracker/generated-documents/' + String(id) + '/approve/', token, { method: 'POST' });
      setMessage('Version approved.');
      setRefresh(value => value + 1);
    } catch {
      setMessage('The version could not be approved.');
    }
  }

  async function inspect(id: unknown) {
    if (!token) return;
    try {
      const [versionData, activityData] = await Promise.all([
        request('/tracker/generated-documents/' + String(id) + '/versions/', token),
        request('/tracker/generated-documents/' + String(id) + '/activity/', token),
      ]);
      setVersions(Array.isArray(versionData) ? versionData as Row[] : []);
      setActivity(Array.isArray(activityData) ? activityData as Row[] : []);
      setChanges([]);
    } catch {
      setMessage('Version history could not be loaded.');
    }
  }

  async function compare(current: Row, earlier: Row) {
    if (!token) return;
    try {
      const result = await request('/tracker/generated-documents/' + String(current.id) + '/compare/?with=' + String(earlier.id), token);
      setChanges(Array.isArray(result.changes) ? result.changes as string[] : []);
    } catch {
      setMessage('The two versions could not be compared.');
    }
  }

  return <AdminLayout title="Generated Documents" subtitle="Review drafts, approved versions and document history"
    activePath="/admin/documents/generated">
    <div className="tracker-stack">
      {message && <p className="tracker-document-message" role="status">{message}</p>}
      <Panel title="Generated document history" description="New files remain drafts until reviewed and approved.">
        <State loading={!docs.data && !docs.error} error={docs.error}
          empty={docs.data && !docs.data.rows.length ? 'No documents have been generated yet.' : undefined}>
          {docs.data?.rows.map((row: Row) => <div className="tracker-row" key={String(row.id)}>
            <div className="tracker-document-title"><FileText size={19}/><div>
              <strong>{String(row.name)} · v{String(row.version)}</strong>
              <p>{String(row.template_name || 'Template unavailable')} · {String(row.case_reference || 'No linked case')} · {String(row.review_status)}</p>
              {!!(row.quality_issues as unknown[] | undefined)?.length && <p>{(row.quality_issues as string[]).join(' ')}</p>}
            </div></div>
            <div className="tracker-document-actions">
              <button className="tracker-action" type="button" onClick={() => void download(row)}><Download size={16}/> Download</button>
              <button className="tracker-action" type="button" onClick={() => void inspect(row.id)}><History size={16}/> History</button>
              {row.review_status === 'approved' && !docs.data?.rows.some(candidate => String(candidate.previous_version) === String(row.id)) &&
                <button className="tracker-action" type="button" onClick={() => {
                  const query = new URLSearchParams({ previous_version: String(row.id) });
                  window.location.href = '/admin/documents/builder?' + query.toString();
                }}>Create next version</button>}
              {row.review_status !== 'approved' && <button className="tracker-text-button" type="button" onClick={() => void approve(row.id)}><Check size={16}/> Approve</button>}
            </div>
          </div>)}
        </State>
      </Panel>
      {!!versions.length && <Panel title="Version history">
        {versions.map((version: Row) => <div className="tracker-row" key={String(version.id)}>
          <div><strong>v{String(version.version)} · {String(version.review_status)}</strong>
            <p>{version.created_at ? new Date(String(version.created_at)).toLocaleString() : ''}</p></div>
          {versions.length > 1 && version.id !== versions[versions.length - 1]?.id &&
            <button className="tracker-action" type="button" onClick={() => void compare(versions[versions.length - 1], version)}>
              <GitCompareArrows size={16}/> Compare with latest
            </button>}
        </div>)}
        {!!changes.length && <pre className="tracker-document-diff">{changes.join('\n')}</pre>}
        {!changes.length && <p className="tracker-document-note">Choose a comparison to see changed text. An empty result means no text differences were found.</p>}
        <h3>Activity</h3>
        {activity.length ? activity.map((event: Row) => <p key={String(event.id)}>{String(event.action)} · {String(event.performed_by_name || 'System')} · {event.created_at ? new Date(String(event.created_at)).toLocaleString() : ''}</p>) : <p>No activity recorded for this version.</p>}
      </Panel>}
    </div>
  </AdminLayout>;
}
