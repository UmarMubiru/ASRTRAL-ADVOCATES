"use client";

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Mail, Lock, Eye, EyeOff, ArrowRight } from 'lucide-react';
import { AuthScene } from '../AuthScene';
import { GoogleSignIn } from '../GoogleSignIn';
import { useAuth } from '../../../contexts/AuthContext';

export default function SignupPage() {
  const { signup } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (form.get('password') !== form.get('confirm_password')) {
      setError('Passwords do not match.');
      return;
    }
    form.delete('confirm_password');
    setLoading(true);
    setError('');
    try {
      await signup(form);
      window.location.href = '/admin/dashboard';
    } catch {
      setError('Registration is currently unavailable. Please contact your administrator.');
    } finally {
      setLoading(false);
    }
  }

  return <AuthScene>
    <header className="astral-auth-heading">
      <h1>Create Account</h1>
      <p>Sign up for ASTRAL Tracker</p>
      <i aria-hidden="true"/>
    </header>
    {error && <p className="astral-auth-error" role="alert">{error}</p>}
    <form className="astral-auth-form" onSubmit={submit}>
      <label className="astral-auth-field">
        <Mail size={21} aria-hidden="true"/><span className="sr-only">Email address</span>
        <input name="email" type="email" autoComplete="email" placeholder="Email Address" required/>
      </label>
      {['password', 'confirm_password'].map((name, index) => <label className="astral-auth-field" key={name}>
        <Lock size={21} aria-hidden="true"/><span className="sr-only">{index ? 'Confirm password' : 'Password'}</span>
        <input name={name} type={showPassword ? 'text' : 'password'} autoComplete="new-password"
          placeholder={index ? 'Confirm Password' : 'Password'} required/>
        {!index && <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'}
          onClick={e => { e.preventDefault(); setShowPassword(value => !value); }}>
          {showPassword ? <EyeOff size={20}/> : <Eye size={20}/>}
        </button>}
      </label>)}
      <button className="astral-auth-submit" type="submit" disabled={loading}>
        {loading ? 'Creating account…' : 'Sign Up'} <ArrowRight size={21} aria-hidden="true"/>
      </button>
    </form>
    <GoogleSignIn/>
    <p className="astral-auth-switch">Already have an account? <Link href="/auth/login">Login</Link></p>
  </AuthScene>;
}
