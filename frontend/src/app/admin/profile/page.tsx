'use client';

/* eslint-disable @next/next/no-img-element -- The local preview is a browser-created object URL. */

import { useState, type ChangeEvent, type FormEvent } from 'react';
import { ImagePlus, Save } from 'lucide-react';
import { AdminLayout } from '../components/AdminLayout';
import { useAuth } from '../../../contexts/AuthContext';
import { ProtectedAvatar } from '../../../components/tracker/ProtectedAvatar';
import { Panel } from '../../../components/tracker/UI';

export default function ProfilePage() {
  const { token, user, refreshUserData, logout } = useAuth();
  const [username, setUsername] = useState(user?.username || '');
  const [firstName, setFirstName] = useState(user?.first_name || '');
  const [lastName, setLastName] = useState(user?.last_name || '');
  const [picture, setPicture] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  function choosePicture(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] || null;
    setPicture(file);
    setPreview(file ? URL.createObjectURL(file) : '');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setBusy(true);
    setMessage('');
    const form = new FormData();
    form.append('username', username.trim());
    form.append('first_name', firstName.trim());
    form.append('last_name', lastName.trim());
    if (picture) form.append('avatar', picture);
    try {
      const response = await fetch('/api/tracker/profile/', {
        method: 'PATCH', headers: { Authorization: 'Bearer ' + token }, body: form,
      });
      if (response.status === 401) {
        setMessage('Your session has expired. Sign in again, then save your profile.');
        return;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.username?.[0] || result.avatar?.[0] || result.detail || result.error || 'Profile could not be saved.');
      await refreshUserData();
      setPicture(null);
      setPreview('');
      window.dispatchEvent(new Event('tracker-profile-updated'));
      setMessage('Profile updated.');
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Profile could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  return <AdminLayout title="My Profile" subtitle="Update your name, username and profile picture" activePath="/admin/profile">
    <Panel title="Profile details" description="Your email address is managed with your account and cannot be changed here.">
      <form className="tracker-profile-form" onSubmit={event => void save(event)}>
        <div className="tracker-profile-picture">
          {preview ? <img className="tracker-profile-preview" src={preview} alt="Selected profile preview"/>
            : <ProtectedAvatar className="tracker-profile-preview"/>}
          <label className="tracker-action"><ImagePlus size={16}/> Choose picture
            <input type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" onChange={choosePicture}/>
          </label>
          <small>JPG, PNG or WebP, up to 5 MB.</small>
        </div>
        <label>Username<input required maxLength={150} autoComplete="username" value={username}
          onChange={event => setUsername(event.target.value)}/></label>
        <label>First name<input maxLength={150} value={firstName} onChange={event => setFirstName(event.target.value)}/></label>
        <label>Last name<input maxLength={150} value={lastName} onChange={event => setLastName(event.target.value)}/></label>
        <label>Email address<input value={user?.email || ''} readOnly/></label>
        <div className="tracker-profile-actions"><button className="tracker-button" type="submit" disabled={busy}><Save size={16}/>{busy ? 'Saving…' : 'Save profile'}</button>
          {message && <p role="status">{message}</p>}
          {message.startsWith('Your session has expired') && <button className="tracker-text-button" type="button" onClick={logout}>Sign in again</button>}
        </div>
      </form>
    </Panel>
  </AdminLayout>;
}
