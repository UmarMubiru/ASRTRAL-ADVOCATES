'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, Mail, ArrowRight } from 'lucide-react';
import { AuthScene } from '../AuthScene';

export default function ForgotPasswordPage() {
  const [preview, setPreview] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPreview(true);
  }

  return <AuthScene>
    <header className="astral-auth-heading">
      <h1>Forgot Password?</h1>
      <p>Enter your email to recover your account</p>
      <i aria-hidden="true"/>
    </header>
    <form className="astral-auth-form" onSubmit={submit}>
      <label className="astral-auth-field">
        <Mail size={21} aria-hidden="true"/><span className="sr-only">Email address</span>
        <input type="email" autoComplete="email" placeholder="Email Address" required
          onChange={() => setPreview(false)}/>
      </label>
      <button className="astral-auth-submit" type="submit">
        Send Reset Link <ArrowRight size={21} aria-hidden="true"/>
      </button>
    </form>
    {preview && <p className="astral-auth-preview-note" role="status">
      Password recovery is a UI preview. No email has been sent.
    </p>}
    <p className="astral-auth-switch"><Link className="astral-auth-back" href="/auth/login">
      <ArrowLeft size={17} aria-hidden="true"/> Back to Login
    </Link></p>
  </AuthScene>;
}
