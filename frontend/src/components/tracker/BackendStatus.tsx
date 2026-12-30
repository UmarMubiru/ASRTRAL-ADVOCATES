'use client';

import { useEffect, useState } from 'react';

export function BackendStatus() {
  const [status, setStatus] = useState<'checking' | 'connected' | 'offline'>('checking');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/tracker/status', { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('Backend unavailable');
        const data = await response.json();
        if (data.status !== 'ready') throw new Error('Unexpected response');
        setStatus('connected');
      })
      .catch(() => { if (!controller.signal.aborted) setStatus('offline'); });
    return () => controller.abort();
  }, []);

  return <p className="tracker-backend-status" role="status">
    Django backend · {status === 'connected' ? 'Connected' : status === 'checking' ? 'Checking' : 'Offline'}
  </p>;
}
