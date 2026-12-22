import json
from datetime import datetime, timezone
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase


class ForecastReportsTests(TestCase):
    url = '/admin/prognozy/'

    def setUp(self):
        self.admin = get_user_model().objects.create_superuser('pilot-admin')
        self.snapshot = self.enterContext(patch('chart_app.forecast_reports.SNAPSHOT'))
        self.enterContext(patch('chart_app.forecast_reports.timezone.now',
                                return_value=datetime(2026, 12, 21, 23, 10, tzinfo=timezone.utc)))
        self.snapshot.read_text.return_value = json.dumps({
            'updated': '2026-12-22T00:05:00+01:00',
            'rows': [
                dict(day='2026-12-21', pool='family', horizon='30m', due=3, scored=2,
                     ml=3, base=6, hits=1, base_hits=0.5),
                dict(day='2026-12-21', pool='family', horizon='tomorrow', due=1, scored=0),
                dict(day='2026-12-10', pool='small', horizon='30m', due=1, scored=1,
                     ml=2, base=2, hits=1, base_hits=1),
            ],
        })

    def test_only_superusers_can_view_and_download(self):
        self.assertRedirects(self.client.get(self.url), '/admin/login/', fetch_redirect_response=False)
        self.client.force_login(get_user_model().objects.create_user('staff', is_staff=True))
        self.assertEqual(self.client.get(self.url + '?format=csv').status_code, 302)
        self.snapshot.read_text.assert_not_called()

    def test_report_and_export_use_warsaw_days_and_same_filters(self):
        self.client.force_login(self.admin)
        response = self.client.get(self.url)
        self.assertContains(response, '22.12.2026 · dzień w toku')
        self.assertContains(response, '21.12.2026')
        self.assertContains(response, 'Brak pomiarów')
        self.assertNotContains(response, '10.12.2026')
        self.assertEqual((response.context['scored'], response.context['missing']), (2, 2))
        self.assertFalse(response.context['stale'])
        self.assertIn('no-store', response['Cache-Control'])
        csv = self.client.get(self.url + '?series=family&format=csv')
        self.assertContains(csv, '2026-12-21,Rodzinna · 30 min,nie,3,2,1,3,6,3,100,50.0')
        self.assertNotContains(csv, 'kolejny dzień')
        self.assertContains(self.client.get(self.url + '?days=all&series=small'), 'Remis')
        self.assertEqual(self.client.get(self.url + '?series=ice').status_code, 400)

    def test_missing_and_stale_snapshots(self):
        self.client.force_login(self.admin)
        self.snapshot.read_text.return_value = '{"updated":"2026-12-20T08:00:00+01:00","rows":[]}'
        self.assertContains(self.client.get(self.url), 'nie był aktualizowany')
        self.snapshot.read_text.side_effect = FileNotFoundError
        self.assertContains(self.client.get(self.url), 'Brak raportu', status_code=503)
