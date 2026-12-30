from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (AccountAuditViewSet, CaseViewSet, CurrentUserView, DocumentTemplateViewSet,
                    DocumentViewSet, GenerateDocumentView, GeneratedDocumentViewSet,
                    GoogleLoginView, LoginView, ProfileAvatarView, ProfileView, RegisterView,
                    SetPasswordView, TeamDirectoryView, TrackerNotificationViewSet,
                    TaskViewSet, TeamAccountViewSet, TrackerRoleViewSet,
                    application_status, dashboard_summary)

app_name = 'tracker'
router = DefaultRouter()
router.register('cases', CaseViewSet, basename='case')
router.register('tasks', TaskViewSet, basename='task')
router.register('documents', DocumentViewSet, basename='document')
router.register('document-templates', DocumentTemplateViewSet, basename='document-template')
router.register('generated-documents', GeneratedDocumentViewSet, basename='generated-document')
router.register('team/accounts', TeamAccountViewSet, basename='team-account')
router.register('team/roles', TrackerRoleViewSet, basename='tracker-role')
router.register('team/activity', AccountAuditViewSet, basename='account-audit')
router.register('notifications', TrackerNotificationViewSet, basename='notification')

urlpatterns = [
    path('status/', application_status, name='status'),
    path('status', application_status, name='status-no-slash'),
    path('auth/login/', LoginView.as_view(), name='login'),
    path('auth/register/', RegisterView.as_view(), name='register'),
    path('auth/google/', GoogleLoginView.as_view(), name='google-login'),
    path('auth/set-password/', SetPasswordView.as_view(), name='set-password'),
    path('auth/me/', CurrentUserView.as_view(), name='me'),
    path('profile/', ProfileView.as_view(), name='profile'),
    path('profile/avatar/', ProfileAvatarView.as_view(), name='profile-avatar'),
    path('team/directory/', TeamDirectoryView.as_view(), name='team-directory'),
    path('dashboard/', dashboard_summary, name='dashboard'),
    path('document-builder/generate/', GenerateDocumentView.as_view(), name='generate-document'),
    path('', include(router.urls)),
]
