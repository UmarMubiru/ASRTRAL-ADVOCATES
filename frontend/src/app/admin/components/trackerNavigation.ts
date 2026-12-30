import {
  LayoutDashboard, FolderOpen, ClipboardList, Bell, FileText, Files, Wallet, BarChart3,
  UsersRound, ShieldCheck, History,
} from 'lucide-react';
import type { useAuth } from '../../../contexts/AuthContext';

type User = ReturnType<typeof useAuth>['user'];
export type NavigationItem = { label: string; href: string; icon: typeof LayoutDashboard };
export type NavigationGroup = { label: string; icon: typeof LayoutDashboard; items: NavigationItem[] };

export const dashboardItem: NavigationItem = { label: 'Dashboard', href: '/admin/dashboard', icon: LayoutDashboard };
export const navigationGroups: NavigationGroup[] = [
  { label: 'Legal Work', icon: FolderOpen, items: [
    { label: 'Cases', href: '/admin/cases', icon: FolderOpen },
    { label: 'Tasks', href: '/admin/tasks', icon: ClipboardList },
    { label: 'Reminders & Next Actions', href: '/admin/reminders', icon: Bell },
  ] },
  { label: 'Document Tools', icon: Files, items: [
    { label: 'Document Register', href: '/admin/documents', icon: FileText },
    { label: 'Templates', href: '/admin/documents/templates', icon: Files },
    { label: 'Document Builder', href: '/admin/documents/builder', icon: FileText },
    { label: 'Generated Documents', href: '/admin/documents/generated', icon: Files },
  ] },
  { label: 'Team', icon: UsersRound, items: [
    { label: 'Accounts', href: '/admin/team', icon: UsersRound },
    { label: 'Roles & Permissions', href: '/admin/team/roles', icon: ShieldCheck },
  ] },
  { label: 'Management', icon: BarChart3, items: [
    { label: 'Finance', href: '/admin/finance', icon: Wallet },
    { label: 'Activity Center', href: '/admin/team/activity', icon: History },
    { label: 'Reports', href: '/admin/reports', icon: BarChart3 },
  ] },
];

export function visibleNavigation(item: NavigationItem, user: User) {
  void item;
  void user;
  return true;
}

export function navigationMatches(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + '/');
}
