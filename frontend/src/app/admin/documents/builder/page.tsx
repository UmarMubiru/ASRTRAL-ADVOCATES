'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Download, FileText, WandSparkles } from 'lucide-react';
import { AdminLayout } from '../../components/AdminLayout';
import { useAuth } from '../../../../contexts/AuthContext';
import { request, useCollection } from '../../../../components/tracker/data';
import { Panel } from '../../../../components/tracker/UI';

type TemplateField = { key: string; label: string; required: boolean; help_text?: string };
type Generated = { id: number; name: string; version: number; review_status: string; download_url: string; quality_issues: string[] };

export default function DocumentBuilderPage() {
  const { token } = useAuth();
  const templates = useCollection('/tracker/document-templates/');
  const cases = useCollection('/tracker/cases/');
  const [templateId, setTemplateId] = useState('');
  const [caseId, setCaseId] = useState('');
  const [previousId, setPreviousId] = useState(() => typeof window === 'undefined'
    ? '' : new URLSearchParams(window.location.search).get('previous_version') || '');
  const [editedValues, setEditedValues] = useState<Record<string, string>>({});
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<Generated | null>(null);
  const [refresh, setRefresh] = useState(0);
  const generatedDocs = useCollection('/tracker/generated-documents/?refresh=' + refresh);

  const activeTemplates = (templates.data?.rows || []).filter(row => row.is_active);
  const prior = generatedDocs.data?.rows.find(row => String(row.id) === previousId && row.review_status === 'approved');
  const effectiveTemplateId = templateId || String(prior?.template || '');
  const selected = activeTemplates.find(row => String(row.id) === effectiveTemplateId);
  const fields = Array.isArray(selected?.fields) ? selected.fields as TemplateField[] : [];
  const baseValues = prior?.values && typeof prior.values === 'object' ? prior.values as Record<string, string> : {};
  const values = { ...baseValues, ...editedValues };

  function selectTemplate(value: string) {
    setTemplateId(value);
    setPreviousId('');
    setResult(null);
    const next = activeTemplates.find(row => String(row.id) === value);
    const detected = Array.isArray(next?.fields) ? next.fields as TemplateField[] : [];
    setEditedValues(Object.fromEntries(detected.map(field => [field.key, ''])));
    setName(String(next?.name || ''));
  }

  async function generate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !effectiveTemplateId) return;
    setBusy(true);
    setMessage('');
    setResult(null);
    try {
      const response = await fetch('/api/tracker/document-builder/generate/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({
          template: Number(effectiveTemplateId),
          case: caseId || (prior?.case ? String(prior.case) : null),
          previous_version: previousId || null,
          name: name.trim() || String(prior?.name || selected?.name || 'Generated document'),
          values,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        const missing = Array.isArray(data.missing_fields) ? data.missing_fields.join(', ') : '';
        throw new Error(missing ? 'Complete these required fields: ' + missing : data.detail || 'Generation failed.');
      }
      setResult(data as Generated);
      setMessage('Word document generated as a draft for staff review.');
      setRefresh(value => value + 1);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Generation failed.');
    } finally {
      setBusy(false);
    }
  }

  async function download(url: string, filename: string) {
    if (!token) return;
    try {
      const response = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
      if (!response.ok) throw new Error('Download failed.');
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = window.document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.click();
      URL.revokeObjectURL(objectUrl);
    } catch {
      setMessage('The generated file could not be downloaded.');
    }
  }

  async function approve(id: number) {
    if (!token || !window.confirm('Mark this version approved for release?')) return;
    try {
      await request('/tracker/generated-documents/' + id + '/approve/', token, { method: 'POST' });
      setRefresh(value => value + 1);
      if (result?.id === id) setResult({ ...result, review_status: 'approved' });
    } catch {
      setMessage('The document could not be approved.');
    }
  }

  return <AdminLayout title="Document Builder" subtitle="Complete template fields and create a Word draft"
    activePath="/admin/documents/builder">
    <div className="tracker-stack">
      <Panel title="Prepare a document" description="The uploaded Word template controls the document layout.">
        <form className="tracker-document-builder" onSubmit={generate}>
          <label>Template
            <select value={effectiveTemplateId} onChange={event => selectTemplate(event.target.value)} required>
              <option value="">Choose a template</option>
              {activeTemplates.map(row => <option key={String(row.id)} value={String(row.id)}>{String(row.name)}</option>)}
            </select>
          </label>
          {effectiveTemplateId && !fields.length && <p className="tracker-document-message">
            This template has no detected fields. Add {'{{field_name}}'} placeholders in Word or choose another template.
          </p>}
          {fields.map(field => <label key={field.key}>{field.label}{field.required ? ' *' : ''}
            <textarea rows={field.key.toLowerCase().includes('address') || field.key.toLowerCase().includes('body') ? 3 : 1}
              value={values[field.key] || ''} required={field.required}
              onChange={event => setEditedValues(current => ({ ...current, [field.key]: event.target.value }))}/>
            {field.help_text && <small>{field.help_text}</small>}
          </label>)}
          <label>Link to case (optional)
            <select value={caseId || String(prior?.case || '')} onChange={event => setCaseId(event.target.value)}>
              <option value="">No case linked</option>
              {(cases.data?.rows || []).map(row => <option key={String(row.id)} value={String(row.id)}>
                {String(row.reference)} · {String(row.title)}
              </option>)}
            </select>
          </label>
          <label>Document name
            <input value={name || String(prior?.name || '')} onChange={event => setName(event.target.value)} placeholder="Name for this generated document"/>
          </label>
          {previousId && <p className="tracker-document-message">This will create the next version of the selected approved document.</p>}
          <button className="tracker-button" type="submit" disabled={busy || !effectiveTemplateId || !fields.length}>
            <WandSparkles size={17}/>{busy ? 'Generating…' : 'Generate Word draft'}
          </button>
          {message && <p className="tracker-document-message" role="status">{message}</p>}
        </form>
      </Panel>
      {result && <Panel title="Review generated draft" description="Generated content remains a draft until a staff member reviews and approves it.">
        <div className="tracker-generated-result">
          <FileText size={22}/>
          <div><strong>{result.name} · v{result.version}</strong>
            <p>Status: {result.review_status === 'approved' ? 'Approved' : 'Draft for review'}</p>
            {!!result.quality_issues?.length && <ul>{result.quality_issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
          </div>
          <button type="button" className="tracker-action" onClick={() => void download(result.download_url, result.name + '-v' + result.version + '.docx')}>
            <Download size={16}/> Download Word file
          </button>
          {result.review_status !== 'approved' && <button type="button" className="tracker-text-button" onClick={() => void approve(result.id)}>Approve</button>}
        </div>
      </Panel>}
      <p className="tracker-document-note">PDF files can be uploaded to the document register. PDF export from templates needs a document converter, which can be configured with the official headed-paper template later.</p>
      <p><Link className="tracker-action" href="/admin/documents/templates">Manage templates</Link></p>
    </div>
  </AdminLayout>;
}
