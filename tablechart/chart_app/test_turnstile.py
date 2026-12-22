from unittest.mock import patch

import requests
from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings


@override_settings(DEBUG=False, TURNSTILE_SITE_KEY="public-key", TURNSTILE_SECRET_KEY="private-key",
                   TURNSTILE_HOSTNAME="pool.example")
@patch("chart_app.analytics.requests.post")
class TurnstileTests(TestCase):
    url = "/admin/login/"
    credentials = {"username": "admin", "password": "sample"}
    payload = credentials | {"cf-turnstile-response": "token"}
    valid = {"success": True, "hostname": "pool.example", "action": "admin_login"}

    def test_widget_and_login(self, post):
        page = self.client.get(self.url)
        self.assertContains(page, 'data-sitekey="public-key"')
        self.assertContains(page, 'data-action="admin_login"')
        self.assertNotContains(page, "private-key")
        post.assert_not_called()
        get_user_model().objects.create_superuser(**self.credentials)
        post.return_value.status_code = 200
        post.return_value.json.return_value = self.valid
        self.assertRedirects(self.client.post(self.url, self.payload), "/admin/", fetch_redirect_response=False)
        post.assert_called_once_with(
            "https://challenges.cloudflare.com/turnstile/v0/siteverify",
            data={"secret": "private-key", "response": "token"}, timeout=(2, 3), allow_redirects=False,
        )

    def test_configuration_required(self, post):
        for site, secret in [("", ""), ("key", ""), ("", "key")]:
            with self.settings(TURNSTILE_SITE_KEY=site, TURNSTILE_SECRET_KEY=secret):
                self.assertEqual(self.client.get(self.url).status_code, 503)
                self.assertEqual(self.client.post(self.url, self.payload).status_code, 503)
        post.assert_not_called()

    @patch("django.contrib.auth.forms.authenticate")
    def test_reject_before_password_check(self, authenticate, post):
        self.assertEqual(self.client.post(self.url, self.credentials).status_code, 403)
        oversized = self.credentials | {"cf-turnstile-response": "x" * 2049}
        self.assertEqual(self.client.post(self.url, oversized).status_code, 403)
        post.assert_not_called()
        post.return_value.status_code = 200
        for result in [None, {"success": False}, self.valid | {"hostname": "other.example"},
                       self.valid | {"action": "other"}]:
            post.return_value.json.return_value = result
            self.assertEqual(self.client.post(self.url, self.payload).status_code, 403)
        post.return_value.json.side_effect = ValueError()
        self.assertEqual(self.client.post(self.url, self.payload).status_code, 403)
        post.side_effect = requests.Timeout()
        self.assertEqual(self.client.post(self.url, self.payload).status_code, 403)
        authenticate.assert_not_called()
