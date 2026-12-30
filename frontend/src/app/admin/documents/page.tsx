'use client';

import { useState, type ChangeEvent } from 'react';
import { FileText, Download, Upload, Trash2, Files, PenLine } from 'lucide-react';
import Link from 'next/link';
import { AdminLayout } from '../components/AdminLayout';
import { useAuth } from '../../../contexts/AuthContext';
import { request, useCollection, type Row } from '../../../components/tracker/data';
import { Panel, State } from '../../../components/tracker/UI';

export default function DocumentsPage() {
  const { token } = useAuth();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const { data, error } = useCollection('/tracker/documents/?refresh=' + refresh);

  async function download(url: unknown, filename: unknown) {
    if (!token || !url) return;
    try {
      const response = await fetch(String(url), { headers: { Authorization: 'Bearer ' + token } });
      if (!response.ok) throw new Error('Download failed.');
      const objectUrl = URL.createObjectURL(await response.blob());
      const anchor = window.document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = String(filename || 'document');
      anchor.click();
      URL.revokeObjectURL(objectUrl);
    } catch {
      setMessage('The document could not be downloaded.');
    }
  }

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !token) return;
    const form = new FormData();
    form.append('name', file.name.replace(/.[^.]+$/, ''));
    form.append('file', file);
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/tracker/documents/', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        body: form,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.file?.[0] || result.detail || result.error || 'Upload failed.');
      setMessage('Document uploaded.');
      setRefresh(value => value + 1);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Upload failed.');
    } finally {
      setBusy(false);
      event.target.value = '';
    }
  }

  async function remove(id: unknown) {
    if (!token || !window.confirm('Delete this document?')) return;
    try {
      await request('/tracker/documents/' + String(id) + '/', token, { method: 'DELETE' });
      setRefresh(value => value + 1);
    } catch {
      setMessage('The document could not be deleted.');
    }
  }

  return <AdminLayout title="Documents" subtitle="PDF and Word files for the practice" activePath="/admin/documents">
    <div className="tracker-stack">
      <div className="tracker-document-tools">
        <Link href="/admin/documents/templates"><Files size={18}/> Templates</Link>
        <Link href="/admin/documents/builder"><PenLine size={18}/> Build a document</Link>
        <Link href="/admin/documents/generated"><FileText size={18}/> Generated documents</Link>
      </div>
      <Panel title="Add a document" description="Upload a PDF or Word file, up to 30 MB.">
        <label className="tracker-document-upload">
          <Upload size={18}/><span>{busy ? 'Uploading…' : 'Choose PDF or Word file'}</span>
          <input type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            disabled={busy} onChange={upload}/>
        </label>
        {message && <p className="tracker-document-message" role="status">{message}</p>}
      </Panel>
      <Panel title="Document register">
        <State loading={!data && !error} error={error}
          empty={data && !data.rows.length ? 'No documents have been uploaded yet.' : undefined}>
          {data?.rows.map((row: Row) => <div className="tracker-row" key={String(row.id)}>
            <div className="tracker-document-title"><FileText size={19}/>
              <div><strong>{String(row.name || 'Document')}</strong>
                <p>{row.created_at ? new Date(String(row.created_at)).toLocaleDateString() : ''}
                  {row.uploaded_by_name ? ' · ' + String(row.uploaded_by_name) : ''}</p></div>
            </div>
            <div className="tracker-document-actions">
              {Boolean(row.download_url) && <button className="tracker-action" type="button"
                onClick={() => void download(row.download_url, row.file_name)}><Download size={16}/> Download</button>}
              <button className="tracker-text-button" type="button" aria-label={'Delete ' + String(row.name)}
                onClick={() => void remove(row.id)}><Trash2 size={16}/></button>
            </div>
          </div>)}
        </State>
      </Panel>
    </div>
  </AdminLayout>;
}
