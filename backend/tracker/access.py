from rest_framework.permissions import BasePermission


MODULES = ('dashboard', 'cases', 'tasks', 'documents', 'finance', 'reports', 'team')
PERMISSION_KEYS = tuple(
    f'{module}.{level}'
    for module in MODULES
    for level in ('view', 'manage')
)
PERMISSION_LABELS = {
    'dashboard.view': 'View dashboard',
    'cases.view': 'View cases',
    'cases.manage': 'Create and update cases',
    'tasks.view': 'View tasks and reminders',
    'tasks.manage': 'Create and update tasks',
    'documents.view': 'View documents and templates',
    'documents.manage': 'Upload, generate and approve documents',
    'finance.view': 'View finance',
    'finance.manage': 'Manage finance',
    'reports.view': 'View reports and analytics',
    'reports.manage': 'Manage report settings',
    'team.view': 'View team directory',
    'team.manage': 'Manage accounts and roles',
}


def user_has_permission(user, permission):
    if not user or not user.is_authenticated or not user.is_active:
        return False
    if user.is_superuser or user.is_staff:
        return True
    return any(permission in role.permissions for role in user.tracker_roles.all())


class ModulePermission(BasePermission):
    message = 'Your account does not have permission to use this module.'

    def has_permission(self, request, view):
        module = getattr(view, 'tracker_module', None)
        if not module:
            return bool(request.user and request.user.is_authenticated)
        level = 'view' if request.method in ('GET', 'HEAD', 'OPTIONS') else 'manage'
        return user_has_permission(request.user, f'{module}.{level}')


class TeamManagerPermission(BasePermission):
    message = 'A team management role is required to manage accounts and roles.'

    def has_permission(self, request, view):
        return user_has_permission(request.user, 'team.manage')


class DashboardPermission(BasePermission):
    def has_permission(self, request, view):
        return user_has_permission(request.user, 'dashboard.view')
