'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { dashboardItem, navigationGroups, navigationMatches, visibleNavigation, type NavigationItem } from './trackerNavigation';
import { ProtectedAvatar } from '../../../components/tracker/ProtectedAvatar';

export function Sidebar({ activePath, onNavigate, isOpen, onClose }: {
  activePath: string; onNavigate?: (path: string) => void; isOpen?: boolean; onClose?: () => void;
}) {
  const pathname = usePathname() || activePath;
  const { user } = useAuth();
  const [localOpen, setLocalOpen] = useState(false);
  const [selection, setSelection] = useState<{ path: string; group: string | null } | null>(null);
  const items = [dashboardItem, ...navigationGroups.flatMap(group => group.items)];
  const matched = items.filter(item => navigationMatches(pathname, item.href))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const active = matched;
  const activeGroup = navigationGroups.find(group => group.items.some(item => item.href === active))?.label ?? null;
  const openGroup = selection?.path === pathname ? selection.group : activeGroup;
  const mobileOpen = isOpen ?? localOpen;
  const close = () => { setLocalOpen(false); onClose?.(); };

  useEffect(() => {
    if (isOpen !== undefined) return;
    const toggle = () => setLocalOpen(value => !value);
    window.addEventListener('tracker-menu-toggle', toggle);
    return () => window.removeEventListener('tracker-menu-toggle', toggle);
  }, [isOpen]);

  function itemLink(item: NavigationItem) {
    const Icon = item.icon;
    return <Link key={item.href} href={item.href} className={'tracker-nav-item ' + (active === item.href ? 'active' : '')}
      aria-current={active === item.href ? 'page' : undefined}
      onClick={() => { onNavigate?.(item.href); close(); }}>
      <Icon aria-hidden="true"/><span>{item.label}</span>
    </Link>;
  }

  return <>
    {mobileOpen && <button className="tracker-scrim" aria-label="Close navigation" onClick={close}/>}
    <aside className={'tracker-sidebar ' + (mobileOpen ? 'is-open' : '')}>
      <Link href="/admin/dashboard" className="tracker-reference-brand" onClick={close}>
        <Image className="tracker-sidebar-logo" src="/images/astral-logo-white.png"
          alt="ASTRAL Advocates" width={1720} height={592} unoptimized/>
        <em>Justice. Integrity. Results.</em>
      </Link>
      <div className="tracker-reference-label">TRACKER</div>
      <nav aria-label="Tracker navigation" className="tracker-reference-nav">
        {itemLink(dashboardItem)}
        {navigationGroups.map(group => {
          const children = group.items.filter(item => visibleNavigation(item, user));
          if (!children.length) return null;
          const Icon = group.icon;
          const open = openGroup === group.label;
          return <div className={'tracker-nav-section ' + (open ? 'open' : '')} key={group.label}>
            <button className="tracker-nav-item" aria-expanded={open}
              onClick={() => setSelection({ path: pathname, group: open ? null : group.label })}>
              <Icon aria-hidden="true"/><span>{group.label}</span><ChevronDown className="tracker-chevron"/>
            </button>
            <div className="tracker-nav-children" inert={!open}><div>{children.map(itemLink)}</div></div>
          </div>;
        })}
      </nav>
      <Link href="/admin/profile" className="tracker-reference-profile" aria-label="Open my profile" onClick={close}>
        <ProtectedAvatar className="tracker-sidebar-avatar"/>
        <div><strong>{user?.full_name || user?.username || 'Account'}</strong>
          <small>{user?.role || user?.job_title || 'Account'}</small></div>
      </Link>
    </aside>
  </>;
}
