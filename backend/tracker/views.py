from difflib import unified_diff
import logging

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.contrib.auth import authenticate, get_user_model
from django.db.models import Q
from django.utils import timezone
from rest_framework import generics, permissions, serializers, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from .models import (AccountAuditEvent, Case, Document, DocumentActivity,
                     DocumentTemplate, GeneratedDocument, Task, TrackerNotification,
                     TrackerRole, UserProfile)
from .access import TeamManagerPermission
from .documents import create_generated_document, discover_fields, generated_word_text
from .serializers import (CaseSerializer, DocumentActivitySerializer, DocumentSerializer,
                          DocumentTemplateSerializer, GeneratedDocumentSerializer,
                          RegisterSerializer, TaskSerializer, UserSummarySerializer,
                          TeamAccountSerializer, TrackerRoleSerializer, AccountAuditSerializer,
                          ProfileSerializer, TrackerNotificationSerializer)


User = get_user_model()
logger = logging.getLogger(__name__)


def token_response(user):
    refresh = RefreshToken.for_user(user)
    profile = UserSummarySerializer(user).data
    refresh['permissions'] = profile['permissions']
    refresh['roles'] = profile['roles']
    return {
        'token': str(refresh.access_token),
        'access': str(refresh.access_token),
        'refresh': str(refresh),
        'user': profile,
    }


class LoginView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        identifier = str(request.data.get('username') or request.data.get('email') or '').strip()
        password = request.data.get('password', '')
        user = authenticate(request, username=identifier, password=password)
        if user is None and '@' in identifier:
            account = User.objects.filter(email__iexact=identifier).first()
            if account:
                user = authenticate(request, username=account.username, password=password)
        if user is None or not user.is_active:
            return Response({'error': 'Invalid email or password.'}, status=status.HTTP_400_BAD_REQUEST)
        return Response(token_response(user))


class RegisterView(generics.GenericAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        if not settings.ALLOW_SELF_REGISTRATION:
            return Response({'error': 'Account registration is currently closed.'}, status=status.HTTP_403_FORBIDDEN)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        staff_role = TrackerRole.objects.filter(name='Staff').first()
        if staff_role:
            user.tracker_roles.add(staff_role)
        return Response(token_response(user), status=status.HTTP_201_CREATED)


class GoogleLoginView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        client_id = settings.GOOGLE_OAUTH_CLIENT_ID
        credential = request.data.get('credential')
        if not client_id:
            logger.error('Google sign-in unavailable: GOOGLE_OAUTH_CLIENT_ID is not configured.')
            return Response({'error': 'Google sign-in needs an OAuth client ID.'}, status=503)
        if not credential:
            logger.warning('Google sign-in request rejected: credential is missing.')
            return Response({'error': 'Google credential is required.'}, status=400)

        try:
            from google.auth.exceptions import GoogleAuthError
            from google.auth.transport.requests import Request as GoogleRequest
            from google.oauth2 import id_token

            claims = id_token.verify_oauth2_token(
                credential,
                GoogleRequest(),
                audience=client_id,
            )
        except ValueError:
            logger.warning('Google sign-in rejected: credential is invalid or expired.')
            return Response({'error': 'Google credential is invalid or expired.'}, status=400)
        except ImportError:
            logger.error('Google sign-in unavailable: Google requests transport dependency could not be imported.')
            return Response({'error': 'Google sign-in is not available on this server.'}, status=503)
        except (GoogleAuthError, OSError) as exc:
            logger.warning('Google credential verification failed (%s).', type(exc).__name__)
            return Response({'error': 'Google sign-in could not be verified right now.'}, status=503)

        email = str(claims.get('email', '')).strip().lower()
        if not email or claims.get('email_verified') is not True:
            logger.warning('Google sign-in rejected: verified email claim is missing.')
            return Response({'error': 'Google must provide a verified email address.'}, status=400)

        user = User.objects.filter(email__iexact=email).first()
        if user is None:
            if not settings.ALLOW_SELF_REGISTRATION:
                logger.warning('Google sign-in rejected: self-registration is disabled for an unknown account.')
                return Response({'error': 'Account registration is currently closed.'}, status=403)
            if User.objects.filter(username__iexact=email).exists():
                logger.warning('Google sign-in rejected: the username conflicts with an existing account.')
                return Response({'error': 'This Google account cannot be linked automatically.'}, status=409)
            user = User.objects.create_user(
                username=email,
                email=email,
                first_name=str(claims.get('given_name', ''))[:150],
                last_name=str(claims.get('family_name', ''))[:150],
            )
            staff_role = TrackerRole.objects.filter(name='Staff').first()
            if staff_role:
                user.tracker_roles.add(staff_role)
        if not user.is_active:
            logger.warning('Google sign-in rejected: matching account is inactive.')
            return Response({'error': 'This account is inactive.'}, status=403)
        return Response(token_response(user))


class CurrentUserView(APIView):
    def get(self, request):
        return Response(UserSummarySerializer(request.user).data)


class ProfileView(APIView):
    def get(self, request):
        return Response(ProfileSerializer(request.user).data)

    def patch(self, request):
        serializer = ProfileSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        AccountAuditEvent.objects.create(actor=user, target_user=user, action='profile_updated')
        return Response(ProfileSerializer(user).data)


class ProfileAvatarView(APIView):
    def get(self, request):
        try:
            account_id = request.query_params.get('user_id')
            account = User.objects.get(pk=account_id, is_active=True) if account_id else request.user
            profile = account.tracker_profile
        except (UserProfile.DoesNotExist, User.DoesNotExist, ValueError, TypeError):
            return Response(status=404)
        if not profile.avatar:
            return Response(status=404)
        profile.avatar.open('rb')
        return FileResponse(profile.avatar, as_attachment=False, filename=profile.avatar.name.rsplit('/', 1)[-1])


class TrackerNotificationViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = TrackerNotificationSerializer

    def get_queryset(self):
        return TrackerNotification.objects.filter(recipient=self.request.user).select_related('actor', 'task')

    @action(detail=False, methods=['get'])
    def unread_count(self, request):
        return Response({'count': self.get_queryset().filter(is_read=False).count()})

    @action(detail=True, methods=['post'])
    def mark_read(self, request, pk=None):
        notice = self.get_object()
        if not notice.is_read:
            notice.is_read = True
            notice.save(update_fields=['is_read'])
        return Response(self.get_serializer(notice).data)

    @action(detail=False, methods=['post'])
    def mark_all_read(self, request):
        self.get_queryset().filter(is_read=False).update(is_read=True)
        return Response({'detail': 'Notifications marked as read.'})


class TeamAccountViewSet(viewsets.ModelViewSet):
    serializer_class = TeamAccountSerializer
    permission_classes = [TeamManagerPermission]
    queryset = User.objects.prefetch_related('tracker_roles').order_by('email', 'username')

    def get_queryset(self):
        queryset = super().get_queryset()
        search = self.request.query_params.get('search', '').strip()
        state = self.request.query_params.get('state', '')
        if search:
            queryset = queryset.filter(
                Q(email__icontains=search) | Q(first_name__icontains=search) |
                Q(last_name__icontains=search) | Q(username__icontains=search)
            )
        if state == 'active':
            queryset = queryset.filter(is_active=True)
        elif state == 'suspended':
            queryset = queryset.filter(is_active=False)
        return queryset

    def perform_create(self, serializer):
        account = serializer.save()
        AccountAuditEvent.objects.create(
            actor=self.request.user,
            target_user=account,
            action='account_created',
            details={'roles': list(account.tracker_roles.values_list('name', flat=True))},
        )

    def perform_update(self, serializer):
        current = serializer.instance
        selected_roles = serializer.validated_data.get('tracker_roles')
        actor = self.request.user
        if selected_roles is not None and current.pk == actor.pk and not (actor.is_staff or actor.is_superuser):
            if not any('team.manage' in role.permissions for role in selected_roles):
                raise serializers.ValidationError({'roles': 'Keep a role with Team management access assigned to your own account.'})
        account = serializer.save()
        AccountAuditEvent.objects.create(
            actor=self.request.user,
            target_user=account,
            action='account_updated',
            details={'roles': list(account.tracker_roles.values_list('name', flat=True))},
        )

    def destroy(self, request, *args, **kwargs):
        return Response({'detail': 'Accounts are retained for audit history. Suspend the account instead.'}, status=405)

    @action(detail=True, methods=['post'])
    def suspend(self, request, pk=None):
        account = self.get_object()
        if account.pk == request.user.pk:
            return Response({'detail': 'You cannot suspend your own account.'}, status=400)
        protected_admin = account.is_staff or account.is_superuser or account.tracker_roles.filter(name='Admin').exists()
        if protected_admin and not request.user.is_superuser:
            return Response({'detail': 'Only a superuser can suspend a Tracker administrator.'}, status=403)
        if account.is_active:
            account.is_active = False
            account.save(update_fields=['is_active'])
            AccountAuditEvent.objects.create(actor=request.user, target_user=account, action='account_suspended')
        return Response(self.get_serializer(account).data)

    @action(detail=True, methods=['post'])
    def restore(self, request, pk=None):
        account = self.get_object()
        if not account.is_active:
            account.is_active = True
            account.save(update_fields=['is_active'])
            AccountAuditEvent.objects.create(actor=request.user, target_user=account, action='account_restored')
        return Response(self.get_serializer(account).data)

    @action(detail=True, methods=['post'])
    def create_setup_link(self, request, pk=None):
        account = self.get_object()
        if not account.is_active:
            return Response({'detail': 'Restore this account before creating a setup link.'}, status=400)
        uid = urlsafe_base64_encode(force_bytes(account.pk))
        token = default_token_generator.make_token(account)
        base = getattr(settings, 'FRONTEND_URL', 'http://127.0.0.1:3000').rstrip('/')
        url = f'{base}/auth/set-password?uid={uid}&token={token}'
        AccountAuditEvent.objects.create(actor=request.user, target_user=account, action='setup_link_created')
        return Response({'setup_url': url})


class TeamDirectoryView(APIView):
    def get(self, request):
        accounts = User.objects.filter(is_active=True).order_by('first_name', 'last_name', 'email')
        return Response([{
            'id': account.pk,
            'full_name': account.get_full_name() or account.email or account.username,
            'email': account.email,
        } for account in accounts])


class TrackerRoleViewSet(viewsets.ModelViewSet):
    serializer_class = TrackerRoleSerializer
    permission_classes = [TeamManagerPermission]
    queryset = TrackerRole.objects.prefetch_related('accounts').all()

    def perform_create(self, serializer):
        role = serializer.save()
        AccountAuditEvent.objects.create(actor=self.request.user, role=role, action='role_created',
                                         details={'permissions': role.permissions})

    def perform_update(self, serializer):
        if serializer.instance.is_system:
            raise serializers.ValidationError('System roles cannot be edited.')
        old_permissions = set(serializer.instance.permissions)
        new_permissions = set(serializer.validated_data.get('permissions', serializer.instance.permissions))
        if 'team.manage' in old_permissions and 'team.manage' not in new_permissions:
            for account in serializer.instance.accounts.filter(is_active=True):
                if not account.is_staff and not account.is_superuser:
                    other_access = any(
                        'team.manage' in other.permissions
                        for other in account.tracker_roles.exclude(pk=serializer.instance.pk)
                    )
                    if not other_access:
                        raise serializers.ValidationError('Keep Team management access assigned to at least one active account.')
        role = serializer.save()
        AccountAuditEvent.objects.create(actor=self.request.user, role=role, action='role_updated',
                                         details={'permissions': role.permissions})

    def destroy(self, request, *args, **kwargs):
        role = self.get_object()
        if role.is_system:
            return Response({'detail': 'System roles cannot be deleted.'}, status=400)
        if role.accounts.exists():
            return Response({'detail': 'Remove this role from assigned accounts before deleting it.'}, status=409)
        AccountAuditEvent.objects.create(
            actor=request.user,
            role=role,
            action='role_deleted',
            details={'role_name': role.name},
        )
        role.delete()
        return Response(status=204)


class AccountAuditViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = AccountAuditSerializer
    permission_classes = [TeamManagerPermission]
    queryset = AccountAuditEvent.objects.select_related('actor', 'target_user', 'role').all()


class SetPasswordView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        try:
            account_id = force_str(urlsafe_base64_decode(request.data.get('uid', '')))
            account = User.objects.get(pk=account_id, is_active=True)
        except (TypeError, ValueError, OverflowError, User.DoesNotExist):
            return Response({'error': 'This account setup link is invalid or expired.'}, status=400)
        if not default_token_generator.check_token(account, request.data.get('token', '')):
            return Response({'error': 'This account setup link is invalid or expired.'}, status=400)
        try:
            validate_password(request.data.get('password', ''), account)
        except ValidationError as error:
            return Response({'password': list(error.messages)}, status=400)
        account.set_password(request.data['password'])
        account.save(update_fields=['password'])
        AccountAuditEvent.objects.create(actor=account, target_user=account, action='password_set')
        return Response({'detail': 'Password set. You can now sign in.'})


class SetPasswordView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        uid = request.data.get('uid', '')
        token = request.data.get('token', '')
        password = request.data.get('password', '')
        try:
            user_id = force_str(urlsafe_base64_decode(uid))
            account = User.objects.get(pk=user_id, is_active=True)
        except (TypeError, ValueError, OverflowError, User.DoesNotExist):
            return Response({'error': 'This account setup link is invalid or expired.'}, status=400)
        if not default_token_generator.check_token(account, token):
            return Response({'error': 'This account setup link is invalid or expired.'}, status=400)
        try:
            validate_password(password, account)
        except ValidationError as error:
            return Response({'password': list(error.messages)}, status=400)
        account.set_password(password)
        account.save(update_fields=['password'])
        AccountAuditEvent.objects.create(actor=account, target_user=account, action='password_set')
        return Response({'detail': 'Password set. You can now sign in.'})


class TeamAccountViewSet(viewsets.ModelViewSet):
    serializer_class = TeamAccountSerializer
    permission_classes = [TeamManagerPermission]
    queryset = User.objects.prefetch_related('tracker_roles').order_by('email', 'username')

    def get_queryset(self):
        queryset = super().get_queryset()
        search = self.request.query_params.get('search', '').strip()
        state = self.request.query_params.get('state', '')
        if search:
            queryset = queryset.filter(
                Q(email__icontains=search) | Q(first_name__icontains=search) |
                Q(last_name__icontains=search) | Q(username__icontains=search)
            )
        if state == 'active':
            queryset = queryset.filter(is_active=True)
        elif state == 'suspended':
            queryset = queryset.filter(is_active=False)
        return queryset

    def perform_create(self, serializer):
        account = serializer.save()
        AccountAuditEvent.objects.create(
            actor=self.request.user,
            target_user=account,
            action='account_created',
            details={'roles': list(account.tracker_roles.values_list('name', flat=True))},
        )

    def perform_update(self, serializer):
        account = serializer.save()
        AccountAuditEvent.objects.create(
            actor=self.request.user,
            target_user=account,
            action='account_updated',
            details={'roles': list(account.tracker_roles.values_list('name', flat=True))},
        )

    def destroy(self, request, *args, **kwargs):
        return Response({'detail': 'Accounts are retained for audit history. Suspend the account instead.'}, status=405)

    @action(detail=True, methods=['post'])
    def suspend(self, request, pk=None):
        account = self.get_object()
        if account.pk == request.user.pk:
            return Response({'detail': 'You cannot suspend your own account.'}, status=400)
        if account.is_superuser and not request.user.is_superuser:
            return Response({'detail': 'Only a superuser can suspend another superuser.'}, status=403)
        if account.is_active:
            account.is_active = False
            account.save(update_fields=['is_active'])
            AccountAuditEvent.objects.create(actor=request.user, target_user=account, action='account_suspended')
        return Response(self.get_serializer(account).data)

    @action(detail=True, methods=['post'])
    def restore(self, request, pk=None):
        account = self.get_object()
        if not account.is_active:
            account.is_active = True
            account.save(update_fields=['is_active'])
            AccountAuditEvent.objects.create(actor=request.user, target_user=account, action='account_restored')
        return Response(self.get_serializer(account).data)

    @action(detail=True, methods=['post'])
    def create_setup_link(self, request, pk=None):
        account = self.get_object()
        if not account.is_active:
            return Response({'detail': 'Restore this account before creating a setup link.'}, status=400)
        uid = urlsafe_base64_encode(force_bytes(account.pk))
        token = default_token_generator.make_token(account)
        base = getattr(settings, 'FRONTEND_URL', 'http://127.0.0.1:3000').rstrip('/')
        url = f'{base}/auth/set-password?uid={uid}&token={token}'
        AccountAuditEvent.objects.create(
            actor=request.user, target_user=account, action='setup_link_created',
        )
        return Response({'setup_url': url})


class TrackerRoleViewSet(viewsets.ModelViewSet):
    serializer_class = TrackerRoleSerializer
    permission_classes = [TeamManagerPermission]
    queryset = TrackerRole.objects.prefetch_related('accounts').all()

    def perform_create(self, serializer):
        role = serializer.save()
        AccountAuditEvent.objects.create(
            actor=self.request.user,
            role=role,
            action='role_created',
            details={'permissions': role.permissions},
        )

    def perform_update(self, serializer):
        if serializer.instance.is_system:
            raise ValidationError('System roles cannot be edited.')
        role = serializer.save()
        AccountAuditEvent.objects.create(
            actor=self.request.user,
            role=role,
            action='role_updated',
            details={'permissions': role.permissions},
        )

    def destroy(self, request, *args, **kwargs):
        role = self.get_object()
        if role.is_system:
            return Response({'detail': 'System roles cannot be deleted.'}, status=400)
        if role.accounts.exists():
            return Response({'detail': 'Remove this role from assigned accounts before deleting it.'}, status=409)
        AccountAuditEvent.objects.create(actor=request.user, role=role, action='role_deleted')
        role.delete()
        return Response(status=204)


class AccountAuditViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = AccountAuditSerializer
    permission_classes = [TeamManagerPermission]
    queryset = AccountAuditEvent.objects.select_related('actor', 'target_user', 'role').all()


class CaseViewSet(viewsets.ModelViewSet):
    serializer_class = CaseSerializer
    queryset = Case.objects.select_related('assigned_to').all()

    def get_queryset(self):
        queryset = super().get_queryset()
        search = self.request.query_params.get('search', '').strip()
        if search:
            queryset = queryset.filter(
                Q(reference__icontains=search) | Q(title__icontains=search) |
                Q(client_name__icontains=search)
            )
        status_filter = self.request.query_params.get('status')
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        return queryset


class TaskViewSet(viewsets.ModelViewSet):
    serializer_class = TaskSerializer
    queryset = Task.objects.select_related('case', 'assigned_to').all()

    def create_assignment_notice(self, task, previous_assignee_id=None):
        assignee = task.assigned_to
        if not assignee or assignee.pk == self.request.user.pk or assignee.pk == previous_assignee_id:
            return
        reassigned = previous_assignee_id is not None
        actor_name = self.request.user.get_full_name() or self.request.user.email or self.request.user.username
        title = 'Task reassigned to you' if reassigned else 'Task assigned to you'
        message = f'{actor_name} assigned “{task.title}” to you.'
        TrackerNotification.objects.create(
            recipient=assignee,
            actor=self.request.user,
            task=task,
            title=title,
            message=message,
        )

    def perform_create(self, serializer):
        with transaction.atomic():
            task = serializer.save()
            self.create_assignment_notice(task)

    def perform_update(self, serializer):
        previous_assignee_id = serializer.instance.assigned_to_id
        with transaction.atomic():
            task = serializer.save()
            if task.assigned_to_id != previous_assignee_id:
                self.create_assignment_notice(task, previous_assignee_id)

    def get_queryset(self):
        queryset = super().get_queryset()
        status_filter = self.request.query_params.get('status')
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        case_id = self.request.query_params.get('case')
        if case_id:
            queryset = queryset.filter(case_id=case_id)
        return queryset


@api_view(['GET'])
@permission_classes([permissions.IsAuthenticated])
def dashboard_summary(request):
    today = timezone.localdate()
    cases = Case.objects.all()
    tasks = Task.objects.all()
    return Response({
        'cases': {
            'total': cases.count(),
            'open': cases.exclude(status=Case.Status.CLOSED).count(),
            'recent': CaseSerializer(cases[:5], many=True).data,
        },
        'tasks': {
            'open': tasks.exclude(status__in=[Task.Status.COMPLETED, Task.Status.CANCELLED]).count(),
            'due_soon': tasks.filter(
                due_at__date__gte=today,
                due_at__date__lte=today + timezone.timedelta(days=7),
            ).exclude(status__in=[Task.Status.COMPLETED, Task.Status.CANCELLED]).count(),
            'recent': TaskSerializer(tasks[:5], many=True).data,
        },
    })


@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def application_status(request):
    return Response({'application': 'ASTRAL Tracker', 'status': 'ready'})


class DocumentViewSet(viewsets.ModelViewSet):
    serializer_class = DocumentSerializer
    queryset = Document.objects.select_related('case', 'uploaded_by').all()

    def perform_create(self, serializer):
        serializer.save(uploaded_by=self.request.user)


    @action(detail=True, methods=['get'])
    def download(self, request, pk=None):
        document = self.get_object()
        document.file.open('rb')
        return FileResponse(
            document.file,
            as_attachment=True,
            filename=document.file.name.rsplit('/', 1)[-1],
        )


class DocumentTemplateViewSet(viewsets.ModelViewSet):
    serializer_class = DocumentTemplateSerializer
    queryset = DocumentTemplate.objects.select_related('created_by').all()

    @action(detail=True, methods=['get'])
    def download(self, request, pk=None):
        template = self.get_object()
        template.file.open('rb')
        return FileResponse(
            template.file,
            as_attachment=True,
            filename=template.file.name.rsplit('/', 1)[-1],
        )

    def perform_create(self, serializer):
        serializer.save(
            created_by=self.request.user,
            fields=discover_fields(serializer.validated_data['file']),
        )


class GenerateDocumentView(APIView):
    def post(self, request):
        template_id = request.data.get('template')
        values = request.data.get('values', {})
        if not isinstance(values, dict):
            return Response({'values': 'Provide template values as an object.'}, status=400)

        template = get_object_or_404(DocumentTemplate, pk=template_id, is_active=True)
        field_schema = template.fields if isinstance(template.fields, list) else []
        required = [
            field.get('key') for field in field_schema
            if isinstance(field, dict) and field.get('key') and field.get('required', True)
        ]
        missing = [key for key in required if not str(values.get(key, '')).strip()]
        if missing:
            return Response({
                'missing_fields': missing,
                'detail': 'Complete the required fields before generating the document.',
            }, status=400)

        clean_values = {
            str(key): str(value).strip()
            for key, value in values.items()
            if isinstance(key, str) and isinstance(value, (str, int, float, bool))
        }
        for field in field_schema:
            if isinstance(field, dict) and field.get('key'):
                clean_values.setdefault(str(field['key']), '')
        name = str(request.data.get('name') or template.name).strip()[:200]
        case_id = request.data.get('case') or None
        case = get_object_or_404(Case, pk=case_id) if case_id else None
        previous_id = request.data.get('previous_version') or None
        previous = None
        if previous_id:
            previous = get_object_or_404(
                GeneratedDocument,
                pk=previous_id,
                template=template,
                review_status=GeneratedDocument.ReviewStatus.APPROVED,
            )
            if previous.next_versions.exists():
                return Response({'detail': 'Create the next version from the latest approved version.'}, status=400)

        try:
            generated = create_generated_document(
                template=template,
                values=clean_values,
                name=name,
                case=case,
                user=request.user,
                previous=previous,
            )
        except ValueError as error:
            return Response({'detail': str(error)}, status=400)
        return Response(GeneratedDocumentSerializer(generated, context={'request': request}).data, status=201)


class GeneratedDocumentViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = GeneratedDocumentSerializer
    queryset = GeneratedDocument.objects.select_related(
        'template', 'case', 'created_by', 'previous_version'
    ).all()

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        generated = self.get_object()
        if generated.review_status == GeneratedDocument.ReviewStatus.APPROVED:
            return Response(self.get_serializer(generated).data)
        generated.review_status = GeneratedDocument.ReviewStatus.APPROVED
        generated.save(update_fields=['review_status'])
        DocumentActivity.objects.create(
            document=generated,
            action='approved',
            performed_by=request.user,
            details={'version': generated.version},
        )
        return Response(self.get_serializer(generated).data)

    @action(detail=True, methods=['get'])
    def download(self, request, pk=None):
        generated = self.get_object()
        DocumentActivity.objects.create(
            document=generated,
            action='downloaded',
            performed_by=request.user,
            details={'version': generated.version},
        )
        generated.file.open('rb')
        response = FileResponse(
            generated.file,
            as_attachment=True,
            filename=generated.file.name.rsplit('/', 1)[-1],
        )
        return response

    @action(detail=True, methods=['get'])
    def versions(self, request, pk=None):
        generated = self.get_object()
        root = generated
        while root.previous_version_id:
            root = root.previous_version
        versions = []
        current = root
        versions.append(current)
        while True:
            following = current.next_versions.order_by('version').first()
            if following is None:
                break
            versions.append(following)
            current = following
        return Response(self.get_serializer(versions, many=True).data)

    @action(detail=True, methods=['get'])
    def activity(self, request, pk=None):
        generated = self.get_object()
        events = generated.activity.select_related('performed_by').all()
        return Response(DocumentActivitySerializer(events, many=True).data)

    @action(detail=True, methods=['get'])
    def compare(self, request, pk=None):
        generated = self.get_object()
        other_id = request.query_params.get('with')
        if not other_id:
            return Response({'detail': 'Provide the other version id in the with parameter.'}, status=400)
        other = get_object_or_404(GeneratedDocument, pk=other_id)
        current_text = generated_word_text(generated).splitlines()
        other_text = generated_word_text(other).splitlines()
        changes = list(unified_diff(
            other_text,
            current_text,
            fromfile=f'{other.name} v{other.version}',
            tofile=f'{generated.name} v{generated.version}',
            lineterm='',
        ))
        DocumentActivity.objects.create(
            document=generated,
            action='compared',
            performed_by=request.user,
            details={'with_document_id': other.pk, 'with_version': other.version},
        )
        return Response({'changes': changes})
