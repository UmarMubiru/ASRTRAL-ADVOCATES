'use client';

import { useState, type ChangeEvent } from 'react';
import { Upload, Save, Power, Download } from 'lucide-react';
import { AdminLayout } from '../../components/AdminLayout';
import { useAuth } from '../../../../contexts/AuthContext';
import { request, useCollection, type Row } from '../../../../components/tracker/data';
import { Panel, State } from '../../../../components/tracker/UI';

type TemplateField = { key: string; label: string; required: boolean; help_text?: string };

export default function TemplatesPage() {
  const { token } = useAuth();
  const [refresh, setRefresh] = useState(0);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const { data, error } = useCollection('/tracker/document-templates/?refresh=' + refresh);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !token) return;
    const form = new FormData();
    form.append('name', name.trim() || file.name.replace(/\.[^.]+$/, ''));
    form.append('file', file);
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/tracker/document-templates/', {
        method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: form,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.file?.[0] || result.detail || 'Template upload failed.');
      setName('');
      setMessage('Template uploaded. Fields in double braces were detected automatically.');
      setRefresh(value => value + 1);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Template upload failed.');
    } finally {
      setBusy(false);
      event.target.value = '';
    }
  }

  async function saveFields(id: unknown, fields: TemplateField[]) {
    if (!token) return;
    try {
      await request('/tracker/document-templates/' + String(id) + '/', token, {
        method: 'PATCH', body: JSON.stringify({ fields }),
      });
      setMessage('Template fields saved.');
      setRefresh(value => value + 1);
    } catch {
      setMessage('Template fields could not be saved.');
    }
  }

  async function setActive(id: unknown, active: boolean) {
    if (!token) return;
    try {
      await request('/tracker/document-templates/' + String(id) + '/', token, {
        method: 'PATCH', body: JSON.stringify({ is_active: active }),
      });
      setRefresh(value => value + 1);
    } catch {
      setMessage('Template status could not be changed.');
    }
  }

  async function download(row: Row) {
    if (!token || !row.download_url) return;
    try {
      const response = await fetch(String(row.download_url), { headers: { Authorization: 'Bearer ' + token } });
      if (!response.ok) throw new Error('Download failed.');
      const objectUrl = URL.createObjectURL(await response.blob());
      const anchor = window.document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = String(row.file_name || 'template.docx');
      anchor.click();
      URL.revokeObjectURL(objectUrl);
    } catch {
      setMessage('The template could not be downloaded.');
    }
  }

  return <AdminLayout title="Document Templates" subtitle="Upload Word templates and confirm their detected fields"
    activePath="/admin/documents/templates">
    <div className="tracker-stack">
      <Panel title="Add a Word template" description="Upload a .docx template. Use placeholders such as {{'{{client_name}}'}} where information should be inserted.">
        <div className="tracker-document-template-upload">
          <input aria-label="Template name" placeholder="Template name" value={name}
            onChange={event => setName(event.target.value)}/>
          <label className="tracker-document-upload"><Upload size={18}/><span>{busy ? 'Uploading…' : 'Choose .docx template'}</span>
            <input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              disabled={busy} onChange={upload}/>
          </label>
          {message && <p role="status">{message}</p>}
        </div>
      </Panel>
      <Panel title="Template library">
        <State loading={!data && !error} error={error}
          empty={data && !data.rows.length ? 'No templates have been uploaded yet.' : undefined}>
          {data?.rows.map((row: Row) => {
            const source = Array.isArray(row.fields) ? row.fields as TemplateField[] : [];
            return <TemplateEditor key={String(row.id)} row={row} initialFields={source}
              onSave={fields => void saveFields(row.id, fields)}
              onToggle={() => void setActive(row.id, !row.is_active)}
              onDownload={() => void download(row)}/>;
          })}
        </State>
      </Panel>
    </div>
  </AdminLayout>;
}

function TemplateEditor({ row, initialFields, onSave, onToggle, onDownload }: {
  row: Row; initialFields: TemplateField[];
  onSave: (fields: TemplateField[]) => void; onToggle: () => void; onDownload: () => void;
}) {
  const [fields, setFields] = useState(initialFields);
  return <section className="tracker-template-card">
    <header><div><strong>{String(row.name || 'Template')}</strong>
      <p>{String(row.description || '')} · {initialFields.length} detected field(s)
        {row.is_active ? ' · Active' : ' · Inactive'}</p></div>
      <div className="tracker-document-actions">
        <button type="button" className="tracker-action" onClick={onDownload}><Download size={16}/> Template file</button>
        <button type="button" className="tracker-text-button" onClick={onToggle}><Power size={16}/>{row.is_active ? 'Deactivate' : 'Activate'}</button>
      </div>
    </header>
    {!fields.length ? <p className="tracker-document-message">No {'{{field_name}}'} placeholders were found in this template.</p>
      : fields.map((field, index) => <div className="tracker-template-field" key={field.key}>
        <code>{'{{' + field.key + '}}'}</code>
        <input aria-label={'Label for ' + field.key} value={field.label}
          onChange={event => setFields(current => changeField(current, index, { label: event.target.value }))}/>
        <label><input type="checkbox" checked={field.required}
          onChange={event => setFields(current => changeField(current, index, { required: event.target.checked }))}/> Required</label>
      </div>)}
    {!!fields.length && <button type="button" className="tracker-button" onClick={() => onSave(fields)}>
      <Save size={16}/> Save field labels
    </button>}
  </section>;
}

function changeField(fields: TemplateField[], index: number, changes: Partial<TemplateField>) {
  return fields.map((field, fieldIndex) => fieldIndex === index ? { ...field, ...changes } : field);
}
