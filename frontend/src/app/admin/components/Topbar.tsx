'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, LogOut } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { ProtectedAvatar } from '../../../components/tracker/ProtectedAvatar';

interface TopbarProps {
  title: string;
  subtitle?: string;
  onSearch?: (query: string) => void;
  notificationCount?: number;
  onMenuToggle?: () => void;
  isMenuOpen?: boolean;
}
type Notice = { id: number; title: string; message: string; is_read: boolean; created_at: string; task?: number | null };
const notificationsUrl = '/api/tracker/notifications/';

export function Topbar({ onMenuToggle, isMenuOpen }: TopbarProps) {
  const { user, token, logout, refreshUserData } = useAuth();
  const pathname = usePathname();
  const [menu, setMenu] = useState<'notifications' | 'profile' | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (token) void refreshUserData();
  }, [token, refreshUserData]);

  useEffect(() => {
    if (!token) return;
    let current = true;
    const load = async () => {
      try {
        const headers = { Authorization: `Bearer ${token}` };
        const [list, unread] = await Promise.all([
          fetch(notificationsUrl, { headers }),
          fetch(notificationsUrl + 'unread_count/', { headers }),
        ]);
        if (list.ok && current) {
          const data = await list.json();
          if (current) setNotices((Array.isArray(data.results) ? data.results : Array.isArray(data) ? data : []).slice(0, 5));
        }
        if (unread.ok && current) {
          const data = await unread.json();
          if (current) setCount(data.count || 0);
        }
      } catch { /* Notifications are optional for the shell. */ }
    };
    void load();
    const timer = window.setInterval(load, 15000);
    return () => { current = false; window.clearInterval(timer); };
  }, [token]);

  async function markRead(id?: number) {
    if (!token) return;
    try {
      const response = await fetch(notificationsUrl + (id ? id + '/mark_read/' : 'mark_all_read/'), {
        method: 'POST', headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) return;
      setNotices(items => items.map(item => !id || item.id === id ? { ...item, is_read: true } : item));
      setCount(value => id ? Math.max(0, value - 1) : 0);
    } catch { /* The next refresh will retry. */ }
  }

  const quickLinks = [
    ['Cases', '/admin/cases'],
    ['Tasks', '/admin/tasks'],
    ['Reminders & Next Actions', '/admin/reminders'],
    ['Generated Documents', '/admin/documents/generated'],
    ['Reports', '/admin/reports'],
  ];
  return <header className="tracker-reference-topbar">
    <button className="tracker-burger" aria-label="Toggle menu" aria-expanded={!!isMenuOpen}
      onClick={onMenuToggle || (() => window.dispatchEvent(new Event('tracker-menu-toggle')))}>
      ☰ MENU
    </button>
    <nav className="tracker-header-quick" aria-label="Quick actions">
      {quickLinks.map(([label, href]) => <Link key={href} href={href} className={pathname === href ? 'active' : ''}>{label}</Link>)}
    </nav>
    <div className="tracker-popover-wrap">
      <button className="tracker-bell" aria-label="Notifications and reminders" aria-expanded={menu === 'notifications'}
        onClick={() => setMenu(menu === 'notifications' ? null : 'notifications')}>
        <Bell size={22}/>{count > 0 && <span className="tracker-bell-dot"/>}
      </button>
      {menu === 'notifications' && <div className="tracker-top-popover">
        <div className="tracker-popover-title"><strong>Notifications</strong>
          {count > 0 && <button onClick={() => void markRead()}>Mark all read</button>}</div>
        {!notices.length ? <p>No notifications</p> : notices.map(item =>
          <button key={item.id} className="tracker-notice" onClick={() => {
            if (!item.is_read) void markRead(item.id);
            if (item.task) window.location.href = '/admin/tasks';
          }}>
            <b>{item.title}</b><span>{item.message}</span>
          </button>)}
      </div>}
    </div>
    <div className="tracker-popover-wrap">
      <button className="tracker-account" aria-label="Account menu" aria-expanded={menu === 'profile'}
        onClick={() => setMenu(menu === 'profile' ? null : 'profile')}>
        <ProtectedAvatar className="tracker-top-avatar"/>
        <span>Hi, <b>{(user?.first_name || user?.username || 'Account').toUpperCase()}</b> ▾</span>
      </button>
      {menu === 'profile' && <div className="tracker-top-popover">
        <div className="tracker-popover-title"><strong>{user?.full_name || user?.username || 'Account'}</strong></div>
        <Link href="/admin/profile" onClick={() => setMenu(null)}>My Profile</Link>
        <button title="Logout" onClick={() => { localStorage.removeItem('profile_picture'); logout(); }}><LogOut size={16}/> Sign out</button>
      </div>}
    </div>
    <span className="sr-only">Current page {pathname}</span>
  </header>;
}
