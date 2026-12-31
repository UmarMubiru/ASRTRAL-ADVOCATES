from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APITestCase
from unittest.mock import patch
from io import BytesIO
from docx import Document as WordDocument

from .models import Case, DocumentActivity, DocumentTemplate, GeneratedDocument, Task
from .models import AccountAuditEvent, TrackerNotification, TrackerRole


User = get_user_model()


class ApplicationStatusTests(APITestCase):
    def test_status(self):
        response = self.client.get(reverse('tracker:status'))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {'application': 'ASTRAL Tracker', 'status': 'ready'})

    def test_status_is_read_only(self):
        self.assertEqual(self.client.post(reverse('tracker:status')).status_code, 405)


class AuthenticationTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='lawyer@example.invalid',
            email='lawyer@example.invalid',
            password='ExampleStrongPass!908',
        )

    def test_login_returns_token_and_user(self):
        response = self.client.post(reverse('tracker:login'), {
            'username': 'lawyer@example.invalid',
            'password': 'ExampleStrongPass!908',
        })
        self.assertEqual(response.status_code, 200)
        self.assertIn('token', response.data)
        self.assertEqual(response.data['user']['email'], self.user.email)

    def test_login_rejects_invalid_password(self):
        response = self.client.post(reverse('tracker:login'), {
            'username': 'lawyer@example.invalid',
            'password': 'incorrect',
        })
        self.assertEqual(response.status_code, 400)

    @override_settings(ALLOW_SELF_REGISTRATION=True)
    def test_registration_creates_account_and_returns_token(self):
        response = self.client.post(reverse('tracker:register'), {
            'email': 'newuser@example.invalid',
            'password': 'AnotherStrongPass!908',
        }, format='multipart')
        self.assertEqual(response.status_code, 201)
        self.assertTrue(User.objects.filter(username='newuser@example.invalid').exists())
        self.assertIn('token', response.data)

    @override_settings(ALLOW_SELF_REGISTRATION=False)
    def test_registration_can_be_disabled(self):
        response = self.client.post(reverse('tracker:register'), {
            'email': 'newuser@example.invalid',
            'password': 'AnotherStrongPass!908',
        }, format='multipart')
        self.assertEqual(response.status_code, 403)


class CaseAndTaskTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='lawyer@example.invalid',
            email='lawyer@example.invalid',
            password='ExampleStrongPass!908',
        )
        self.user.is_staff = True
        self.user.save(update_fields=['is_staff'])
        self.case = Case.objects.create(
            reference='AST-2026-001',
            title='Example matter',
            client_name='Synthetic Client',
        )
        self.task = Task.objects.create(title='Review filing', case=self.case)

    def test_cases_require_login(self):
        self.assertEqual(self.client.get(reverse('tracker:case-list')).status_code, 401)

    def test_logged_in_user_can_read_cases_and_tasks(self):
        self.client.force_authenticate(self.user)
        cases = self.client.get(reverse('tracker:case-list'))
        tasks = self.client.get(reverse('tracker:task-list'))
        self.assertEqual(cases.status_code, 200)
        self.assertEqual(cases.data[0]['reference'], 'AST-2026-001')
        self.assertEqual(tasks.status_code, 200)
        self.assertEqual(tasks.data[0]['case_reference'], self.case.reference)

    def test_dashboard_summary_counts_cases_and_tasks(self):
        self.client.force_authenticate(self.user)
        response = self.client.get(reverse('tracker:dashboard'))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['cases']['total'], 1)
        self.assertEqual(response.data['tasks']['open'], 1)


class GoogleLoginTests(APITestCase):
    @override_settings(GOOGLE_OAUTH_CLIENT_ID='')
    def test_google_login_requires_configured_client_id(self):
        response = self.client.post(reverse('tracker:google-login'), {'credential': 'sample'})
        self.assertEqual(response.status_code, 503)

    @override_settings(GOOGLE_OAUTH_CLIENT_ID='astral-test-client.apps.googleusercontent.com')
    @patch('google.oauth2.id_token.verify_oauth2_token')
    def test_google_login_creates_account_from_verified_claims(self, verify):
        verify.return_value = {
            'email': 'google-user@example.invalid',
            'email_verified': True,
            'given_name': 'Google',
            'family_name': 'User',
        }
        response = self.client.post(reverse('tracker:google-login'), {'credential': 'synthetic'})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(User.objects.filter(email='google-user@example.invalid').exists())
        self.assertIn('token', response.data)

    @override_settings(GOOGLE_OAUTH_CLIENT_ID='astral-test-client.apps.googleusercontent.com')
    @patch('google.oauth2.id_token.verify_oauth2_token', side_effect=ValueError('invalid token'))
    def test_google_login_logs_invalid_credential_without_logging_token(self, verify):
        credential = 'synthetic-sensitive-credential'
        with self.assertLogs('tracker.views', level='WARNING') as captured:
            response = self.client.post(reverse('tracker:google-login'), {'credential': credential})

        self.assertEqual(response.status_code, 400)
        self.assertIn('credential is invalid or expired', '\n'.join(captured.output))
        self.assertNotIn(credential, '\n'.join(captured.output))


class DocumentTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='lawyer@example.invalid',
            email='lawyer@example.invalid',
            password='ExampleStrongPass!908',
        )
        self.user.is_staff = True
        self.user.save(update_fields=['is_staff'])
        self.client.force_authenticate(self.user)

    def test_pdf_can_be_uploaded_and_listed(self):
        from tempfile import TemporaryDirectory
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.enterContext(override_settings(MEDIA_ROOT=temporary.name))
        upload = SimpleUploadedFile('court-filing.pdf', b'%PDF synthetic', content_type='application/pdf')
        response = self.client.post(reverse('tracker:document-list'), {
            'name': 'Court filing',
            'file': upload,
        }, format='multipart')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['name'], 'Court filing')
        listing = self.client.get(reverse('tracker:document-list'))
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.data[0]['name'], 'Court filing')

    def test_unsupported_document_type_is_rejected(self):
        upload = SimpleUploadedFile('notes.txt', b'synthetic', content_type='text/plain')
        response = self.client.post(reverse('tracker:document-list'), {
            'name': 'Notes',
            'file': upload,
        }, format='multipart')
        self.assertEqual(response.status_code, 400)

    def make_template(self):
        word = WordDocument()
        word.add_paragraph('Client: {{client_name}}')
        word.add_paragraph('Matter: {{matter_name}}')
        output = BytesIO()
        word.save(output)
        return SimpleUploadedFile(
            'synthetic-template.docx', output.getvalue(),
            content_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        )

    def test_template_upload_detects_fields_and_can_be_downloaded(self):
        from tempfile import TemporaryDirectory
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.enterContext(override_settings(MEDIA_ROOT=temporary.name))
        response = self.client.post(reverse('tracker:document-template-list'), {
            'name': 'Synthetic template', 'file': self.make_template(),
        }, format='multipart')
        self.assertEqual(response.status_code, 201)
        self.assertEqual([item['key'] for item in response.data['fields']], ['client_name', 'matter_name'])
        download = self.client.get(reverse('tracker:document-template-download', args=[response.data['id']]))
        self.assertEqual(download.status_code, 200)
        b''.join(download.streaming_content)
        download.close()

    def test_builder_requires_fields_then_generates_word_draft(self):
        from tempfile import TemporaryDirectory
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.enterContext(override_settings(MEDIA_ROOT=temporary.name))
        upload_response = self.client.post(reverse('tracker:document-template-list'), {
            'name': 'Synthetic template', 'file': self.make_template(),
        }, format='multipart')
        self.assertEqual(upload_response.status_code, 201, upload_response.data)
        template_id = upload_response.data['id']
        self.assertTrue(DocumentTemplate.objects.filter(pk=template_id, is_active=True).exists(), upload_response.data)

        missing = self.client.post(reverse('tracker:generate-document'), {
            'template': template_id, 'values': {'client_name': 'Synthetic Client'},
        }, format='json')
        self.assertEqual(missing.status_code, 400)
        self.assertEqual(missing.data['missing_fields'], ['matter_name'])

        generated = self.client.post(reverse('tracker:generate-document'), {
            'template': template_id,
            'values': {'client_name': 'Synthetic Client', 'matter_name': 'Example matter'},
        }, format='json')
        self.assertEqual(generated.status_code, 201)
        record = GeneratedDocument.objects.get(pk=generated.data['id'])
        self.assertEqual(record.review_status, GeneratedDocument.ReviewStatus.DRAFT)
        self.assertEqual(record.version, 1)
        self.assertEqual(DocumentActivity.objects.filter(document=record, action='generated').count(), 1)
        download = self.client.get(reverse('tracker:generated-document-download', args=[record.pk]))
        self.assertEqual(download.status_code, 200)
        body = b''.join(download.streaming_content)
        download.close()
        rendered = WordDocument(BytesIO(body))
        self.assertIn('Synthetic Client', '\n'.join(p.text for p in rendered.paragraphs))
        self.assertIn('Example matter', '\n'.join(p.text for p in rendered.paragraphs))

    def test_approved_version_can_be_versioned_and_drafts_cannot_be_used_as_parent(self):
        from tempfile import TemporaryDirectory
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.enterContext(override_settings(MEDIA_ROOT=temporary.name))
        template = DocumentTemplate.objects.create(
            name='Synthetic template', file=self.make_template(),
            fields=[{'key': 'client_name', 'required': True}, {'key': 'matter_name', 'required': True}],
        )
        initial = self.client.post(reverse('tracker:generate-document'), {
            'template': template.pk,
            'values': {'client_name': 'Synthetic Client', 'matter_name': 'Example matter'},
        }, format='json')
        self.assertEqual(initial.status_code, 201)
        draft_id = initial.data['id']
        denied = self.client.post(reverse('tracker:generate-document'), {
            'template': template.pk, 'previous_version': draft_id,
            'values': {'client_name': 'Synthetic Client', 'matter_name': 'Example matter'},
        }, format='json')
        self.assertEqual(denied.status_code, 404)
        self.client.post(reverse('tracker:generated-document-approve', args=[draft_id]))
        self.client.post(reverse('tracker:generated-document-approve', args=[draft_id]))
        self.assertEqual(DocumentActivity.objects.filter(document_id=draft_id, action='approved').count(), 1)
        revised = self.client.post(reverse('tracker:generate-document'), {
            'template': template.pk, 'previous_version': draft_id,
            'values': {'client_name': 'Synthetic Client', 'matter_name': 'Example matter revised'},
        }, format='json')
        self.assertEqual(revised.status_code, 201)
        self.assertEqual(revised.data['version'], 2)
        self.assertEqual(revised.data['previous_version'], draft_id)

    def test_document_download_requires_authentication(self):
        document = self.client.get(reverse('tracker:document-list'))
        self.assertEqual(document.status_code, 200)
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get(reverse('tracker:document-download', args=[1])).status_code, 401)


class TeamManagementTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username='admin@example.invalid', email='admin@example.invalid',
            password='ExampleStrongPass!908', is_staff=True,
        )
        self.client.force_authenticate(self.admin)

    def test_starter_roles_are_available(self):
        self.assertEqual(
            set(TrackerRole.objects.values_list('name', flat=True)),
            {'Admin', 'Lawyer', 'Paralegal', 'Staff'},
        )
        self.assertTrue(TrackerRole.objects.get(name='Admin').is_system)

    def test_team_manager_can_create_account_assign_role_and_create_setup_link(self):
        staff = TrackerRole.objects.get(name='Staff')
        response = self.client.post(reverse('tracker:team-account-list'), {
            'email': 'new-staff@example.invalid',
            'first_name': 'New',
            'last_name': 'Staff',
            'roles': [staff.pk],
        }, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        account = User.objects.get(email='new-staff@example.invalid')
        self.assertFalse(account.has_usable_password())
        self.assertEqual(list(account.tracker_roles.values_list('name', flat=True)), ['Staff'])
        self.assertTrue(AccountAuditEvent.objects.filter(target_user=account, action='account_created').exists())
        invite = self.client.post(reverse('tracker:team-account-create-setup-link', args=[account.pk]))
        self.assertEqual(invite.status_code, 200)
        self.assertIn('/auth/set-password?uid=', invite.data['setup_url'])

    def test_setup_link_sets_password_and_can_only_be_used_once(self):
        account = User.objects.create_user(
            username='invitee@example.invalid', email='invitee@example.invalid', password=None,
        )
        invite = self.client.post(reverse('tracker:team-account-create-setup-link', args=[account.pk]))
        from urllib.parse import urlparse, parse_qs
        query = parse_qs(urlparse(invite.data['setup_url']).query)
        data = {'uid': query['uid'][0], 'token': query['token'][0], 'password': 'NewSecurePass!4938'}
        first = self.client.post(reverse('tracker:set-password'), data, format='json')
        second = self.client.post(reverse('tracker:set-password'), data, format='json')
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 400)
        self.assertTrue(User.objects.get(pk=account.pk).check_password(data['password']))

    def test_suspending_account_blocks_login_and_restore_reenables_account(self):
        account = User.objects.create_user(
            username='member@example.invalid', email='member@example.invalid', password='ExampleStrongPass!908',
        )
        suspended = self.client.post(reverse('tracker:team-account-suspend', args=[account.pk]))
        self.assertEqual(suspended.status_code, 200)
        login = self.client.post(reverse('tracker:login'), {
            'email': account.email, 'password': 'ExampleStrongPass!908',
        })
        self.assertEqual(login.status_code, 400)
        restored = self.client.post(reverse('tracker:team-account-restore', args=[account.pk]))
        self.assertEqual(restored.status_code, 200)
        login_again = self.client.post(reverse('tracker:login'), {
            'email': account.email, 'password': 'ExampleStrongPass!908',
        })
        self.assertEqual(login_again.status_code, 200)

    def test_module_role_restrictions_are_deferred(self):
        member = User.objects.create_user(
            username='paralegal@example.invalid', email='paralegal@example.invalid', password='ExampleStrongPass!908',
        )
        member.tracker_roles.add(TrackerRole.objects.get(name='Staff'))
        self.client.force_authenticate(member)
        self.assertEqual(self.client.get(reverse('tracker:task-list')).status_code, 200)
        self.assertEqual(self.client.get(reverse('tracker:case-list')).status_code, 200)
        self.assertEqual(self.client.get(reverse('tracker:document-list')).status_code, 200)

    def test_role_changes_are_audited_and_assigned_roles_cannot_be_deleted(self):
        role = TrackerRole.objects.create(name='Case reviewer', permissions=['cases.view'])
        account = User.objects.create_user(username='reviewer@example.invalid', email='reviewer@example.invalid')
        account.tracker_roles.add(role)
        changed = self.client.patch(reverse('tracker:tracker-role-detail', args=[role.pk]), {
            'permissions': ['cases.view', 'reports.view'],
        }, format='json')
        self.assertEqual(changed.status_code, 200)
        self.assertTrue(AccountAuditEvent.objects.filter(role=role, action='role_updated').exists())
        blocked = self.client.delete(reverse('tracker:tracker-role-detail', args=[role.pk]))
        self.assertEqual(blocked.status_code, 409)


class TaskNotificationAndProfileTests(APITestCase):
    def setUp(self):
        self.actor = User.objects.create_user(
            username='assigner@example.invalid', email='assigner@example.invalid',
            password='ExampleStrongPass!908', is_staff=True,
        )
        self.assignee = User.objects.create_user(
            username='assignee@example.invalid', email='assignee@example.invalid',
            password='ExampleStrongPass!908',
        )
        self.client.force_authenticate(self.actor)

    def test_task_assignment_and_reassignment_notify_the_new_assignee(self):
        created = self.client.post(reverse('tracker:task-list'), {
            'title': 'Prepare filing', 'assigned_to': self.assignee.pk,
        }, format='json')
        self.assertEqual(created.status_code, 201, created.data)
        first_notice = TrackerNotification.objects.get(recipient=self.assignee)
        self.assertEqual(first_notice.title, 'Task assigned to you')
        self.assertEqual(first_notice.task_id, created.data['id'])

        same_assignee = self.client.patch(reverse('tracker:task-detail', args=[created.data['id']]), {
            'assigned_to': self.assignee.pk,
        }, format='json')
        self.assertEqual(same_assignee.status_code, 200)
        self.assertEqual(TrackerNotification.objects.filter(recipient=self.assignee).count(), 1)

        second = User.objects.create_user(
            username='second@example.invalid', email='second@example.invalid', password='ExampleStrongPass!908',
        )
        reassigned = self.client.patch(reverse('tracker:task-detail', args=[created.data['id']]), {
            'assigned_to': second.pk,
        }, format='json')
        self.assertEqual(reassigned.status_code, 200)
        self.assertEqual(TrackerNotification.objects.filter(recipient=second, title='Task reassigned to you').count(), 1)

        self.client.force_authenticate(second)
        listing = self.client.get(reverse('tracker:notification-list'))
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.data[0]['task_title'], 'Prepare filing')
        self.assertEqual(self.client.get(reverse('tracker:notification-unread-count')).data['count'], 1)
        self.client.post(reverse('tracker:notification-mark-read', args=[listing.data[0]['id']]))
        self.assertEqual(self.client.get(reverse('tracker:notification-unread-count')).data['count'], 0)

    def test_profile_can_update_username_name_and_private_avatar(self):
        from tempfile import TemporaryDirectory
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.enterContext(override_settings(MEDIA_ROOT=temporary.name))
        image = SimpleUploadedFile('profile.png', b'\x89PNG\r\n\x1a\n' + b'profile-bytes', content_type='image/png')
        response = self.client.patch(reverse('tracker:profile'), {
            'username': 'astral.lawyer', 'first_name': 'Amina', 'last_name': 'Counsel', 'avatar': image,
        }, format='multipart')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['full_name'], 'Amina Counsel')
        self.assertTrue(response.data['avatar_url'])
        avatar = self.client.get(reverse('tracker:profile-avatar'))
        self.assertEqual(avatar.status_code, 200)
        self.assertEqual(b''.join(avatar.streaming_content), b'\x89PNG\r\n\x1a\nprofile-bytes')
        avatar.close()
