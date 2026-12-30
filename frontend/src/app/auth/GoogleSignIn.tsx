'use client';

import Script from 'next/script';
import { useEffect, useState } from 'react';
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
          prompt: (callback?: (notice: { isNotDisplayed: () => boolean; isSkippedMoment: () => boolean }) => void) => void;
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

  useEffect(() => {
    if (!scriptReady || !clientId || !window.google) return;
    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: response => {
        setError('');
        void loginWithGoogle(response.credential).catch(() => {
          setError('Google sign-in could not be completed. Check the account and try again.');
        });
      },
    });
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
    window.google.accounts.id.prompt(notice => {
      if (notice.isNotDisplayed() || notice.isSkippedMoment()) {
        setError('Google sign-in could not open. Check the browser pop-up and account settings.');
      }
    });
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
