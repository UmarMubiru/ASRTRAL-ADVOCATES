from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from tracker.models import AccountAuditEvent, TrackerRole


class Command(BaseCommand):
    help = 'Grant Tracker administrator access to an existing account by email.'

    def add_arguments(self, parser):
        parser.add_argument('email')

    def handle(self, *args, **options):
        email = options['email'].strip().lower()
        User = get_user_model()
        accounts = User.objects.filter(email__iexact=email)
        if accounts.count() != 1:
            raise CommandError('Provide the email address of one existing account.')
        account = accounts.get()
        if not account.is_staff:
            account.is_staff = True
            account.save(update_fields=['is_staff'])
        role = TrackerRole.objects.filter(name='Admin').first()
        if role:
            account.tracker_roles.add(role)
        AccountAuditEvent.objects.create(
            actor=account,
            target_user=account,
            action='tracker_admin_bootstrapped',
        )
        self.stdout.write(self.style.SUCCESS('Tracker administrator access is ready. Sign in again to refresh permissions.'))
