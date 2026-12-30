'use client';

import { useState, type FormEvent } from 'react';
import { Check, Save, ShieldCheck, Trash2, X } from 'lucide-react';
import { AdminLayout } from '../../components/AdminLayout';
import { useAuth } from '../../../../contexts/AuthContext';
import { request, useCollection, type Row } from '../../../../components/tracker/data';
import { Panel, State } from '../../../../components/tracker/UI';

const MODULE_PERMISSIONS = [
  { name: 'Dashboard', key: 'dashboard', actions: ['view'] },
  { name: 'Cases', key: 'cases', actions: ['view', 'manage'] },
  { name: 'Tasks & Reminders', key: 'tasks', actions: ['view', 'manage'] },
  { name: 'Documents', key: 'documents', actions: ['view', 'manage'] },
  { name: 'Finance', key: 'finance', actions: ['view', 'manage'] },
  { name: 'Reports', key: 'reports', actions: ['view', 'manage'] },
  { name: 'Team', key: 'team', actions: ['view', 'manage'] },
];

type RoleForm = { id: string; name: string; description: string; permissions: string[]; is_system: boolean; account_count: number };
const blankRole: RoleForm = { id: '', name: '', description: '', permissions: [], is_system: false, account_count: 0 };

export default function TeamRolesPage() {
  const { token } = useAuth();
  const [refresh, setRefresh] = useState(0);
  const [form, setForm] = useState<RoleForm>(blankRole);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const roles = useCollection('/tracker/team/roles/?refresh=' + refresh);

  function edit(row: Row) {
    setForm({
      id: String(row.id), name: String(row.name), description: String(row.description || ''),
      permissions: Array.isArray(row.permissions) ? row.permissions as string[] : [],
      is_system: Boolean(row.is_system), account_count: Number(row.account_count || 0),
    });
    setMessage('');
  }

  function togglePermission(permission: string) {
    setForm(current => ({ ...current, permissions: current.permissions.includes(permission)
      ? current.permissions.filter(item => item !== permission) : [...current.permissions, permission] }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || form.is_system) return;
    setBusy(true);
    setMessage('');
    try {
      const path = form.id ? '/tracker/team/roles/' + form.id + '/' : '/tracker/team/roles/';
      await request(path, token, { method: form.id ? 'PATCH' : 'POST', body: JSON.stringify({
        name: form.name.trim(), description: form.description.trim(), permissions: form.permissions,
      }) });
      setForm(blankRole);
      setMessage('Role saved. Permission changes take effect on the next API request.');
      setRefresh(value => value + 1);
    } catch {
      setMessage('The role could not be saved. Check the role name and permissions.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: Row) {
    if (!token || row.is_system || !window.confirm('Delete role ' + String(row.name) + '?')) return;
    try {
      await request('/tracker/team/roles/' + String(row.id) + '/', token, { method: 'DELETE' });
      setMessage('Role deleted.');
      setRefresh(value => value + 1);
    } catch {
      setMessage('Unassign this role from every account before deleting it.');
    }
  }

  return <AdminLayout title="Roles & Permissions" subtitle="Control module access with editable roles" activePath="/admin/team/roles">
    <div className="tracker-team-grid">
      <Panel title={form.id ? 'Edit role' : 'Create role'} description="Select the Tracker modules and actions this role can use.">
        <form className="tracker-role-form" onSubmit={event => void save(event)}>
          <label>Role name<input required maxLength={80} value={form.name} disabled={form.is_system}
            onChange={event => setForm(current => ({ ...current, name: event.target.value }))}/></label>
          <label>Description<textarea rows={2} value={form.description} disabled={form.is_system}
            onChange={event => setForm(current => ({ ...current, description: event.target.value }))}/></label>
          <div className="tracker-permission-matrix">
            {MODULE_PERMISSIONS.map(module => <section key={module.key}><strong>{module.name}</strong>
              {module.actions.map(action => {
                const permission = module.key + '.' + action;
                return <label key={permission}><input type="checkbox" checked={form.permissions.includes(permission)} disabled={form.is_system}
                  onChange={() => togglePermission(permission)}/><span>{action === 'view' ? 'View' : 'Manage'}</span></label>;
              })}
            </section>)}
          </div>
          {form.is_system ? <p className="tracker-team-note"><ShieldCheck size={16}/> Admin is a protected full-access role. Use account status to suspend an administrator.</p>
            : <div className="tracker-role-form-actions"><button className="tracker-button" disabled={busy}><Save size={16}/>{busy ? 'Saving…' : form.id ? 'Save changes' : 'Create role'}</button>
              {form.id && <button type="button" className="tracker-text-button" onClick={() => setForm(blankRole)}><X size={16}/> Cancel</button>}</div>}
          {message && <p className="tracker-team-notice" role="status">{message}</p>}
        </form>
      </Panel>

      <Panel title="Role library" description="Starter roles: Admin, Lawyer, Paralegal and Staff. Adjust non-admin grants to match your approved access policy.">
        <State loading={!roles.data && !roles.error} error={roles.error}
          empty={roles.data && !roles.data.rows.length ? 'No roles created yet.' : undefined}>
          {roles.data?.rows.map((row: Row) => <article className="tracker-role-card" key={String(row.id)}>
            <div><strong>{String(row.name)}</strong><p>{String(row.description || 'Custom access role')}</p>
              <small>{String(row.account_count || 0)} account(s) · {Array.isArray(row.permissions) ? row.permissions.length : 0} permissions</small></div>
            <div className="tracker-account-actions">
              <button className="tracker-action" type="button" onClick={() => edit(row)}><Check size={15}/>{row.is_system ? 'View' : 'Edit'}</button>
              {!row.is_system && <button className="tracker-text-button danger" type="button" onClick={() => void remove(row)}><Trash2 size={15}/> Delete</button>}
            </div>
          </article>)}
        </State>
      </Panel>
    </div>
  </AdminLayout>;
}
