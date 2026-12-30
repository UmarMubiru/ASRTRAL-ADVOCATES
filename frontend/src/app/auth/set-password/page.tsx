'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, LockKeyhole } from 'lucide-react';
import { AuthScene } from '../AuthScene';

export default function SetPasswordPage() {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirmPassword) {
      setMessage('The passwords do not match.');
      return;
    }
    const query = new URLSearchParams(window.location.search);
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/tracker/auth/set-password/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: query.get('uid'), token: query.get('token'), password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || result.password?.join(' ') || 'Password setup failed.');
      setDone(true);
      setMessage('Your password is ready. Sign in to open ASTRAL Tracker.');
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Password setup failed.');
    } finally {
      setBusy(false);
    }
  }

  return <AuthScene>
    <header className="astral-auth-heading"><h1>Set your password</h1>
      <p>Choose a secure password for your ASTRAL Tracker account.</p><i aria-hidden="true"/></header>
    <form className="astral-auth-form" onSubmit={event => void submit(event)}>
      <label className="astral-auth-field"><LockKeyhole size={19} aria-hidden="true"/>
        <span className="sr-only">Password</span><input type="password" autoComplete="new-password" required minLength={8}
          placeholder="Password" value={password} onChange={event => setPassword(event.target.value)}/></label>
      <label className="astral-auth-field"><LockKeyhole size={19} aria-hidden="true"/>
        <span className="sr-only">Confirm password</span><input type="password" autoComplete="new-password" required minLength={8}
          placeholder="Confirm password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)}/></label>
      {message && <p role="status" className="astral-auth-error">{message}</p>}
      {done ? <Link className="astral-auth-submit" href="/auth/login">Continue to sign in <ArrowRight size={17}/></Link>
        : <button className="astral-auth-submit" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Set password'} <ArrowRight size={17}/></button>}
    </form>
  </AuthScene>;
}
