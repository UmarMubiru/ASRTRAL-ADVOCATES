'use client';

import { useState, type FormEvent } from 'react';
import { KeyRound, Search, ShieldCheck, UserPlus, UserRoundCheck, UserRoundX } from 'lucide-react';
import { AdminLayout } from '../components/AdminLayout';
import { useAuth } from '../../../contexts/AuthContext';
import { ProtectedAvatar } from '../../../components/tracker/ProtectedAvatar';
import { request, useCollection, type Row } from '../../../components/tracker/data';
import { Panel, State } from '../../../components/tracker/UI';

export default function TeamAccountsPage() {
  const { token } = useAuth();
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState('');
  const [state, setState] = useState('active');
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [roleId, setRoleId] = useState('');
  const [notice, setNotice] = useState('');
  const [setupUrl, setSetupUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const accounts = useCollection('/tracker/team/accounts/?state=' + state + '&search=' + encodeURIComponent(search) + '&refresh=' + refresh);
  const roles = useCollection('/tracker/team/roles/?refresh=' + refresh);

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !roleId) return;
    setBusy(true);
    setNotice('');
    setSetupUrl('');
    try {
      const account = await request('/tracker/team/accounts/', token, {
        method: 'POST', body: JSON.stringify({
          email: email.trim().toLowerCase(), first_name: firstName.trim(), last_name: lastName.trim(), roles: [Number(roleId)],
        }),
      }) as Row;
      const invite = await request('/tracker/team/accounts/' + String(account.id) + '/create_setup_link/', token, { method: 'POST' }) as Row;
      setEmail(''); setFirstName(''); setLastName('');
      setSetupUrl(String(invite.setup_url || ''));
      setNotice('Account created. Copy the one-time setup link and share it with the account holder securely.');
      setRefresh(value => value + 1);
    } catch {
      setNotice('The account could not be created. Check that the email is unique and the selected role is available.');
    } finally {
      setBusy(false);
    }
  }

  async function updateRoles(account: Row, selected: string[]) {
    if (!token) return;
    try {
      await request('/tracker/team/accounts/' + String(account.id) + '/', token, {
        method: 'PATCH', body: JSON.stringify({ roles: selected.map(Number) }),
      });
      setNotice('Role access updated.');
      setRefresh(value => value + 1);
    } catch {
      setNotice('Roles could not be updated. A manager must retain Team management access.');
    }
  }

  async function changeStatus(account: Row, action: 'suspend' | 'restore') {
    if (!token) return;
    const verb = action === 'suspend' ? 'Suspend' : 'Restore';
    if (!window.confirm(verb + ' access for ' + String(account.email) + '?')) return;
    try {
      await request('/tracker/team/accounts/' + String(account.id) + '/' + action + '/', token, { method: 'POST' });
      setNotice(action === 'suspend' ? 'Account suspended. Existing sessions will be rejected on their next request.' : 'Account restored.');
      setRefresh(value => value + 1);
    } catch {
      setNotice('The account status could not be changed.');
    }
  }

  async function makeSetupLink(account: Row) {
    if (!token) return;
    try {
      const invite = await request('/tracker/team/accounts/' + String(account.id) + '/create_setup_link/', token, { method: 'POST' }) as Row;
      setSetupUrl(String(invite.setup_url || ''));
      setNotice('One-time setup link created. Share it securely with the account holder.');
    } catch {
      setNotice('A setup link could not be created for this account.');
    }
  }

  async function copySetupLink() {
    if (!setupUrl) return;
    try {
      await navigator.clipboard.writeText(setupUrl);
      setNotice('Setup link copied. Share it with the account holder using a secure channel.');
    } catch {
      setNotice('Copy failed. Select and copy the setup link manually.');
    }
  }

  return <AdminLayout title="Team Accounts" subtitle="Manage access, roles and account status" activePath="/admin/team">
    <div className="tracker-stack">
      <Panel title="Create account" description="New accounts receive a one-time password setup link. No password is shown or sent by this screen.">
        <form className="tracker-team-create" onSubmit={event => void createAccount(event)}>
          <input type="email" required placeholder="Work email" value={email} onChange={event => setEmail(event.target.value)}/>
          <input placeholder="First name" value={firstName} onChange={event => setFirstName(event.target.value)}/>
          <input placeholder="Last name" value={lastName} onChange={event => setLastName(event.target.value)}/>
          <select aria-label="Initial role" required value={roleId} onChange={event => setRoleId(event.target.value)}>
            <option value="">Choose a role</option>
            {(roles.data?.rows || []).map(role => <option key={String(role.id)} value={String(role.id)}>{String(role.name)}</option>)}
          </select>
          <button className="tracker-button" type="submit" disabled={busy || !roleId}><UserPlus size={17}/>{busy ? 'Creating…' : 'Create account'}</button>
        </form>
        {notice && <p className="tracker-team-notice" role="status">{notice}</p>}
        {setupUrl && <div className="tracker-setup-link"><code>{setupUrl}</code><button type="button" className="tracker-action" onClick={() => void copySetupLink()}><KeyRound size={15}/> Copy setup link</button></div>}
      </Panel>

      <Panel title="Accounts">
        <div className="tracker-team-filters">
          <label><Search size={16}/><input aria-label="Search accounts" placeholder="Search name or email" value={search} onChange={event => setSearch(event.target.value)}/></label>
          <select aria-label="Account status" value={state} onChange={event => setState(event.target.value)}>
            <option value="active">Active</option><option value="suspended">Suspended</option><option value="all">All accounts</option>
          </select>
        </div>
        <State loading={!accounts.data && !accounts.error} error={accounts.error}
          empty={accounts.data && !accounts.data.rows.length ? 'No accounts match this filter.' : undefined}>
          {accounts.data?.rows.map((account: Row) => {
            const selected = Array.isArray(account.roles) ? (account.roles as number[]).map(String) : [];
            return <article className="tracker-account-card" key={String(account.id)}>
              <div className="tracker-account-identity"><ProtectedAvatar className="tracker-account-avatar" userId={String(account.id)}/>
                <div><strong>{String(account.full_name || account.email)}</strong><p>{String(account.email)} · {account.is_active ? 'Active' : 'Suspended'}</p></div>
                <span className={'tracker-account-status ' + (account.is_active ? 'active' : 'suspended')}>{account.is_active ? 'Active' : 'Suspended'}</span>
              </div>
              <div className="tracker-account-access">
                <label>Assigned roles
                  <select aria-label={'Roles for ' + String(account.email)} multiple value={selected}
                    onChange={event => void updateRoles(account, Array.from(event.currentTarget.selectedOptions, option => option.value))}>
                    {(roles.data?.rows || []).map(role => <option key={String(role.id)} value={String(role.id)}>{String(role.name)}</option>)}
                  </select>
                </label>
                <div className="tracker-account-actions">
                  <button type="button" className="tracker-action" onClick={() => void makeSetupLink(account)}><KeyRound size={15}/> Setup link</button>
                  {account.is_active
                    ? <button type="button" className="tracker-text-button danger" onClick={() => void changeStatus(account, 'suspend')}><UserRoundX size={16}/> Suspend</button>
                    : <button type="button" className="tracker-text-button" onClick={() => void changeStatus(account, 'restore')}><UserRoundCheck size={16}/> Restore</button>}
                </div>
              </div>
              {Boolean(account.is_staff) && <p className="tracker-team-admin-note"><ShieldCheck size={15}/> Tracker administrator</p>}
            </article>;
          })}
        </State>
      </Panel>
    </div>
  </AdminLayout>;
}
