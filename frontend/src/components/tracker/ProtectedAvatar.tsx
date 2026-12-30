'use client';

/* eslint-disable @next/next/no-img-element -- Avatar URLs are authenticated object URLs, not public image paths. */

import { useEffect, useState } from 'react';
import { UserRound } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

export function ProtectedAvatar({ className = '', userId }: { className?: string; userId?: string | number }) {
  const { token } = useAuth();
  const [loaded, setLoaded] = useState<{ token: string; source: string } | null>(null);

  useEffect(() => {
    if (!token) return;
    let live = true;
    let objectUrl = '';
    const load = async () => {
      try {
        const path = '/api/tracker/profile/avatar/' + (userId ? '?user_id=' + encodeURIComponent(String(userId)) : '');
        const response = await fetch(path, { headers: { Authorization: 'Bearer ' + token } });
        if (!response.ok) return;
        const nextUrl = URL.createObjectURL(await response.blob());
        if (live) {
          if (objectUrl) URL.revokeObjectURL(objectUrl);
          objectUrl = nextUrl;
          setLoaded({ token, source: nextUrl });
        } else URL.revokeObjectURL(nextUrl);
      } catch { /* The default avatar remains visible if no picture is available. */ }
    };
    void load();
    window.addEventListener('tracker-profile-updated', load);
    return () => {
      live = false;
      window.removeEventListener('tracker-profile-updated', load);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [token, userId]);

  return loaded?.token === token && loaded.source
    ? <img className={className} src={loaded.source} alt="Profile" />
    : <span className={className + ' tracker-avatar-fallback'}><UserRound aria-hidden="true" fill="currentColor"/></span>;
}
