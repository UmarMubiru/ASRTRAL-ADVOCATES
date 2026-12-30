from django.db.models import Count, Q, F
from django.utils import timezone
from datetime import timedelta
from rest_framework import viewsets, generics
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated, IsAdminUser, AllowAny

from .models import SystemActivity, Alert, MetricSnapshot, SavedReport, ScheduledReport
from .serializers import (
    SystemActivitySerializer, AlertSerializer, MetricSnapshotSerializer,
    SavedReportSerializer, ScheduledReportSerializer,
)
from .permissions import get_visible_modules


class SystemActivityView(generics.ListAPIView):
    """Read-only, ever. No create/update/delete action — writes only via log_activity()."""
    serializer_class = SystemActivitySerializer
    permission_classes = [AllowAny]
    authentication_classes = []
    filterset_fields = ['module', 'action_type']

    def get_queryset(self):
        modules = get_visible_modules(self.request.user)
        qs = SystemActivity.objects.select_related('performed_by').all()
        if modules is not None:
            qs = qs.filter(module__in=modules)

        # Dashboard consumers request a small, current activity feed.  Keep the
        # default behaviour for the Activity Center, while protecting the API
        # from an unbounded client-supplied limit.
        try:
            limit = int(self.request.query_params.get('limit', 0))
        except (TypeError, ValueError):
            limit = 0
        return qs[:min(limit, 100)] if limit > 0 else qs


class SecurityStatsView(APIView):
    """Security-tab counters derived from the existing append-only activity log."""
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        security_events = SystemActivity.objects.filter(
            Q(module='security') | Q(action_type__in=['failed_login', 'successful_login'])
        )
        return Response({
            'successful_logins': security_events.filter(action_type='successful_login').count(),
            'failed_logins': security_events.filter(action_type='failed_login').count(),
            'password_resets': SystemActivity.objects.filter(action__icontains='password reset').count(),
            'locked_accounts': SystemActivity.objects.filter(action__icontains='account locked').count(),
        })


class AlertViewSet(viewsets.ModelViewSet):
    queryset = Alert.objects .all()
    serializer_class = AlertSerializer
    permission_classes = [AllowAny]
    authentication_classes = []
    http_method_names = ['get', 'post', 'patch']  # no manual delete — resolve, don't erase

    def get_queryset(self):
        modules = get_visible_modules(self.request.user)
        qs = Alert.objects.filter(status='open')
        return qs if modules is None else qs.filter(module__in=modules)


class ResolveAlertView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request, alert_id):
        alert = Alert.objects.get(id=alert_id)
        alert.status = 'resolved'
        alert.resolved_by = request.user if request.user.is_authenticated else None
        alert.resolved_at = timezone.now()
        alert.save()
        return Response({'status': 'resolved'})






class SavedReportViewSet(viewsets.ModelViewSet):
    queryset = SavedReport.objects.all()
    serializer_class = SavedReportSerializer
    permission_classes = [AllowAny]
    authentication_classes = []

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user if self.request.user.is_authenticated else None)


class ScheduledReportViewSet(viewsets.ModelViewSet):
    queryset = ScheduledReport.objects.all()
    serializer_class = ScheduledReportSerializer
    permission_classes = [AllowAny]
    authentication_classes = []




class InsightsView(APIView):
    """Reads pre-computed MetricSnapshot rows — never live-computes trend percentages."""
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        today = timezone.now().date()
        last_30 = today - timedelta(days=30)

        snapshots = MetricSnapshot.objects.filter(snapshot_date__gte=last_30)
        by_key = {}
        for s in snapshots:
            by_key.setdefault(s.metric_key, []).append({'date': s.snapshot_date, 'value': float(s.value)})

        return Response({'metrics': by_key})
