'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (options: {
            client_id: string;
            callback: (response: { credential: string }) => void;
          }) => void;
          prompt: () => void;
        };
      };
    };
  }
}

const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';

export function GoogleSignIn() {
  const { loginWithGoogle } = useAuth();
  const [scriptReady, setScriptReady] = useState(false);
  const [error, setError] = useState('');
  const initialized = useRef(false);

  useEffect(() => {
    if (!scriptReady || !clientId || !window.google || initialized.current) return;
    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: response => {
        setError('');
        void loginWithGoogle(response.credential).catch(() => {
          setError('Google sign-in could not be completed. Check the account and try again.');
        });
      },
    });
    initialized.current = true;
  }, [scriptReady, loginWithGoogle]);

  function signIn() {
    if (!clientId) {
      setError('Google sign-in needs NEXT_PUBLIC_GOOGLE_CLIENT_ID to be configured.');
      return;
    }
    if (!window.google) {
      setError('Google sign-in is still loading. Please try again.');
      return;
    }
    setError('');
    // FedCM no longer provides reliable display/skip-moment notifications.
    // The credential callback below remains the authoritative sign-in result.
    window.google.accounts.id.prompt();
  }

  return <>
    <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive"
      onLoad={() => setScriptReady(true)} />
    <div className="astral-auth-divider"><span/>or<span/></div>
    <button className="astral-auth-google" type="button" onClick={signIn}>
      <b aria-hidden="true">G</b> Continue with Google
    </button>
    {error && <p className="astral-auth-preview-note" role="alert">{error}</p>}
  </>;
}
