from django.contrib.auth import get_user_model
from pathlib import Path

from rest_framework import serializers

from .models import (AccountAuditEvent, Case, Document, DocumentActivity,
                     DocumentTemplate, GeneratedDocument, Task, TrackerNotification,
                     TrackerRole, UserProfile)
from .access import PERMISSION_KEYS


User = get_user_model()


class UserSummarySerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()
    role = serializers.SerializerMethodField()
    module_permissions = serializers.SerializerMethodField()
    roles = serializers.SerializerMethodField()
    permissions = serializers.SerializerMethodField()
    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ('id', 'username', 'email', 'first_name', 'last_name', 'full_name', 'role',
                  'roles', 'permissions', 'module_permissions', 'is_active', 'is_staff', 'is_superuser', 'avatar_url')
        read_only_fields = fields

    def get_full_name(self, user):
        return user.get_full_name() or user.username

    def get_role(self, user):
        if user.is_superuser or user.is_staff:
            return 'Administrator'
        names = list(user.tracker_roles.values_list('name', flat=True))
        return ', '.join(names) if names else None

    def get_module_permissions(self, user):
        return {permission: True for permission in self.get_permissions(user)}

    def get_roles(self, user):
        return list(user.tracker_roles.values_list('name', flat=True))

    def get_permissions(self, user):
        if user.is_superuser or user.is_staff:
            return list(PERMISSION_KEYS)
        return sorted({permission for role in user.tracker_roles.all() for permission in role.permissions})

    def get_avatar_url(self, user):
        try:
            return '/api/tracker/profile/avatar/' if user.tracker_profile.avatar else None
        except UserProfile.DoesNotExist:
            return None


class ProfileSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150, required=False)
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    email = serializers.EmailField(read_only=True)
    avatar = serializers.FileField(required=False, write_only=True)
    avatar_url = serializers.SerializerMethodField()

    def validate_username(self, value):
        value = value.strip()
        if User.objects.filter(username__iexact=value).exclude(pk=self.instance.pk).exists():
            raise serializers.ValidationError('This username is already in use.')
        return value

    def validate_avatar(self, file):
        if Path(file.name).suffix.lower() not in {'.jpg', '.jpeg', '.png', '.webp'}:
            raise serializers.ValidationError('Use a JPG, PNG or WebP image.')
        if file.size > 5 * 1024 * 1024:
            raise serializers.ValidationError('Profile pictures must be 5 MB or smaller.')
        file.seek(0)
        signature = file.read(16)
        file.seek(0)
        valid = (signature.startswith(b'\x89PNG\r\n\x1a\n') or signature.startswith(b'\xff\xd8\xff') or
                 (signature.startswith(b'RIFF') and signature[8:12] == b'WEBP'))
        if not valid:
            raise serializers.ValidationError('The uploaded file is not a supported image.')
        return file

    def get_avatar_url(self, user):
        try:
            return '/api/tracker/profile/avatar/' if user.tracker_profile.avatar else None
        except UserProfile.DoesNotExist:
            return None

    def to_representation(self, user):
        return {
            'id': user.pk,
            'username': user.username,
            'first_name': user.first_name,
            'last_name': user.last_name,
            'full_name': user.get_full_name() or user.username,
            'email': user.email,
            'avatar_url': self.get_avatar_url(user),
        }

    def update(self, user, validated_data):
        avatar = validated_data.pop('avatar', None)
        changed = []
        for field in ('username', 'first_name', 'last_name'):
            if field in validated_data:
                setattr(user, field, validated_data[field])
                changed.append(field)
        if changed:
            user.save(update_fields=changed)
        if avatar is not None:
            profile, _ = UserProfile.objects.get_or_create(user=user)
            profile.avatar.save(avatar.name, avatar, save=True)
        return user


class TrackerRoleSerializer(serializers.ModelSerializer):
    account_count = serializers.SerializerMethodField()

    class Meta:
        model = TrackerRole
        fields = ('id', 'name', 'description', 'permissions', 'account_count', 'is_system', 'created_at', 'updated_at')
        read_only_fields = ('id', 'account_count', 'is_system', 'created_at', 'updated_at')

    def get_account_count(self, role):
        return role.accounts.count()

    def validate_permissions(self, value):
        if not isinstance(value, list) or any(permission not in PERMISSION_KEYS for permission in value):
            raise serializers.ValidationError('Choose permissions from the available Tracker modules.')
        return sorted(set(value))


class TeamAccountSerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()
    avatar_url = serializers.SerializerMethodField()
    roles = serializers.PrimaryKeyRelatedField(
        source='tracker_roles', queryset=TrackerRole.objects.all(), many=True, required=False,
    )
    role_names = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ('id', 'email', 'username', 'first_name', 'last_name', 'full_name', 'is_active',
                  'is_staff', 'roles', 'role_names', 'avatar_url', 'last_login', 'date_joined')
        read_only_fields = ('id', 'username', 'full_name', 'is_active', 'is_staff', 'last_login', 'date_joined')

    def get_full_name(self, user):
        return user.get_full_name() or user.email or user.username

    def get_role_names(self, user):
        return list(user.tracker_roles.values_list('name', flat=True))

    def get_avatar_url(self, user):
        try:
            return f'/api/tracker/profile/avatar/?user_id={user.pk}' if user.tracker_profile.avatar else None
        except UserProfile.DoesNotExist:
            return None

    def validate_email(self, value):
        value = value.strip().lower()
        query = User.objects.filter(email__iexact=value)
        if self.instance:
            query = query.exclude(pk=self.instance.pk)
        if query.exists():
            raise serializers.ValidationError('An account with this email already exists.')
        return value

    def validate_roles(self, roles):
        request = self.context.get('request')
        actor = getattr(request, 'user', None)
        if any(role.name == 'Admin' and role.is_system for role in roles) and not (
            actor and (actor.is_superuser or actor.is_staff)
        ):
            raise serializers.ValidationError('Only a Tracker administrator can assign the protected Admin role.')
        if self.instance and self.instance.is_active and not (self.instance.is_staff or self.instance.is_superuser):
            had_team_access = any('team.manage' in role.permissions for role in self.instance.tracker_roles.all())
            keeps_team_access = any('team.manage' in role.permissions for role in roles)
            if had_team_access and not keeps_team_access:
                has_another_admin = User.objects.filter(is_active=True, is_staff=True).exclude(pk=self.instance.pk).exists()
                if not has_another_admin:
                    has_another_admin = any(
                        other.pk != self.instance.pk and any('team.manage' in role.permissions for role in other.tracker_roles.all())
                        for other in User.objects.filter(is_active=True).prefetch_related('tracker_roles')
                    )
                if not has_another_admin:
                    raise serializers.ValidationError('Keep Team management access assigned to at least one active account.')
        return roles

    def create(self, validated_data):
        roles = validated_data.pop('tracker_roles', [])
        email = validated_data['email']
        account = User.objects.create_user(
            username=email,
            email=email,
            first_name=validated_data.get('first_name', ''),
            last_name=validated_data.get('last_name', ''),
        )
        account.set_unusable_password()
        account.save(update_fields=['password'])
        account.tracker_roles.set(roles)
        return account


class AccountAuditSerializer(serializers.ModelSerializer):
    actor_name = serializers.SerializerMethodField()
    target_email = serializers.EmailField(source='target_user.email', read_only=True, default='')
    role_name = serializers.CharField(source='role.name', read_only=True, default='')

    class Meta:
        model = AccountAuditEvent
        fields = ('id', 'actor_name', 'target_email', 'role_name', 'action', 'details', 'created_at')
        read_only_fields = fields

    def get_actor_name(self, event):
        if not event.actor:
            return 'System'
        return event.actor.get_full_name() or event.actor.email or event.actor.username


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=8)

    def validate_email(self, value):
        value = value.strip().lower()
        if User.objects.filter(username__iexact=value).exists() or User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError('An account with this email already exists.')
        return value

    def create(self, validated_data):
        email = validated_data['email']
        user = User.objects.create_user(username=email, email=email, password=validated_data['password'])
        return user


class CaseSerializer(serializers.ModelSerializer):
    assigned_to_name = serializers.SerializerMethodField()

    class Meta:
        model = Case
        fields = '__all__'
        read_only_fields = ('created_at', 'updated_at')

    def get_assigned_to_name(self, case):
        return case.assigned_to.get_full_name() or case.assigned_to.username if case.assigned_to else ''


class TaskSerializer(serializers.ModelSerializer):
    assigned_to_name = serializers.SerializerMethodField()
    case_reference = serializers.CharField(source='case.reference', read_only=True, default='')
    assigned_to = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.filter(is_active=True), required=False, allow_null=True,
    )

    class Meta:
        model = Task
        fields = '__all__'
        read_only_fields = ('created_at', 'updated_at')

    def get_assigned_to_name(self, task):
        return task.assigned_to.get_full_name() or task.assigned_to.username if task.assigned_to else ''


class DocumentSerializer(serializers.ModelSerializer):
    case_reference = serializers.CharField(source='case.reference', read_only=True, default='')
    uploaded_by_name = serializers.SerializerMethodField()
    file = serializers.FileField(write_only=True)
    file_name = serializers.SerializerMethodField()
    download_url = serializers.SerializerMethodField()

    class Meta:
        model = Document
        fields = ('id', 'name', 'file', 'file_name', 'download_url', 'case', 'case_reference',
                  'uploaded_by', 'uploaded_by_name', 'created_at')
        read_only_fields = ('id', 'uploaded_by', 'created_at')

    def validate_file(self, file):
        allowed = {'.pdf', '.doc', '.docx'}
        if Path(file.name).suffix.lower() not in allowed:
            raise serializers.ValidationError('Upload a PDF or Word document.')
        if file.size > 30 * 1024 * 1024:
            raise serializers.ValidationError('Documents must be 30 MB or smaller.')
        return file

    def get_uploaded_by_name(self, document):
        user = document.uploaded_by
        return (user.get_full_name() or user.username) if user else ''

    def get_file_name(self, document):
        return document.file.name.rsplit('/', 1)[-1]

    def get_download_url(self, document):
        return f'/api/tracker/documents/{document.pk}/download/'


class DocumentTemplateSerializer(serializers.ModelSerializer):
    created_by_name = serializers.SerializerMethodField()
    fields = serializers.JSONField(required=False)
    is_active = serializers.BooleanField(required=False, default=True)
    file = serializers.FileField(write_only=True)
    file_name = serializers.SerializerMethodField()
    download_url = serializers.SerializerMethodField()

    class Meta:
        model = DocumentTemplate
        fields = ('id', 'name', 'description', 'file', 'file_name', 'download_url', 'fields',
                  'is_active', 'created_by', 'created_by_name', 'created_at', 'updated_at')
        read_only_fields = ('id', 'created_by', 'created_at', 'updated_at')

    def validate_file(self, file):
        if Path(file.name).suffix.lower() != '.docx':
            raise serializers.ValidationError('Template upload currently supports Word .docx files.')
        if file.size > 30 * 1024 * 1024:
            raise serializers.ValidationError('Templates must be 30 MB or smaller.')
        try:
            from .documents import discover_fields
            discover_fields(file)
        except Exception as error:
            raise serializers.ValidationError('The file could not be read as a valid Word document.') from error
        return file

    def get_created_by_name(self, template):
        user = template.created_by
        return (user.get_full_name() or user.username) if user else ''

    def get_file_name(self, template):
        return template.file.name.rsplit('/', 1)[-1]

    def get_download_url(self, template):
        return f'/api/tracker/document-templates/{template.pk}/download/'


class GeneratedDocumentSerializer(serializers.ModelSerializer):
    file_name = serializers.SerializerMethodField()
    download_url = serializers.SerializerMethodField()
    template_name = serializers.CharField(source='template.name', read_only=True, default='')
    case_reference = serializers.CharField(source='case.reference', read_only=True, default='')
    created_by_name = serializers.SerializerMethodField()
    quality_issues = serializers.SerializerMethodField()

    class Meta:
        model = GeneratedDocument
        fields = ('id', 'name', 'file_name', 'download_url', 'template', 'template_name',
                  'case', 'case_reference', 'previous_version', 'version', 'values',
                  'review_status', 'created_by', 'created_by_name', 'created_at',
                  'quality_issues')
        read_only_fields = ('id', 'version', 'review_status', 'created_by', 'created_at')

    def get_file_name(self, generated):
        return generated.file.name.rsplit('/', 1)[-1]

    def get_download_url(self, generated):
        return f'/api/tracker/generated-documents/{generated.pk}/download/'

    def get_created_by_name(self, generated):
        user = generated.created_by
        return (user.get_full_name() or user.username) if user else ''

    def get_quality_issues(self, generated):
        from .documents import document_quality_issues
        try:
            return document_quality_issues(generated)
        except Exception:
            return ['The generated document could not be checked.']


class DocumentActivitySerializer(serializers.ModelSerializer):
    performed_by_name = serializers.SerializerMethodField()

    class Meta:
        model = DocumentActivity
        fields = ('id', 'action', 'performed_by', 'performed_by_name', 'details', 'created_at')
        read_only_fields = fields

    def get_performed_by_name(self, activity):
        user = activity.performed_by
        return (user.get_full_name() or user.username) if user else ''


class TrackerNotificationSerializer(serializers.ModelSerializer):
    actor_name = serializers.SerializerMethodField()
    task_title = serializers.CharField(source='task.title', read_only=True, default='')

    class Meta:
        model = TrackerNotification
        fields = ('id', 'title', 'message', 'is_read', 'task', 'task_title', 'actor_name', 'created_at')
        read_only_fields = fields

    def get_actor_name(self, notice):
        if not notice.actor:
            return 'System'
        return notice.actor.get_full_name() or notice.actor.email or notice.actor.username
