'use client';

import React, { useEffect, useState } from 'react';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { ProtectedRoute } from '../../../components/ProtectedRoute';
import { Search } from 'lucide-react';

interface AdminLayoutProps {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
  activePath: string;
  upcomingCount?: number | null;
  onSearch?: (query: string) => void;
}

export function AdminLayout({ children, title, subtitle, activePath, upcomingCount, onSearch }: AdminLayoutProps) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [query, setQuery] = useState('');
  useEffect(() => { setCollapsed(sessionStorage.getItem('tracker-sidebar-collapsed') === 'true'); }, []);
  function toggleMenu() {
    if (window.matchMedia('(max-width: 900px)').matches) setIsSidebarOpen(value => !value);
    else setCollapsed(value => {
      sessionStorage.setItem('tracker-sidebar-collapsed', String(!value));
      return !value;
    });
  }

  const showSearch = Boolean(onSearch);

  return (
    <ProtectedRoute>
      <div className={'tracker-shell ' + (collapsed ? 'is-collapsed' : '')}>
        <Sidebar activePath={activePath} isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)}/>
        <div className="tracker-main">
          <Topbar title={title} subtitle={subtitle}
            onMenuToggle={toggleMenu} isMenuOpen={isSidebarOpen || collapsed}/>
          <div className="tracker-strip">
            <div>
              <h1>{title}</h1>
              {subtitle && <p>{subtitle}</p>}
            </div>
            {showSearch && <label className="tracker-list-search"><Search size={15}/>
              <input type="search" aria-label="Search this list" placeholder="Search this list..." value={query}
                onChange={event => { setQuery(event.target.value); onSearch?.(event.target.value); }}/></label>}
          </div>
          <div className="admin-workspace tracker-page">
            {children}
          </div>
        </div>
      </div>
    </ProtectedRoute>
  );
}
