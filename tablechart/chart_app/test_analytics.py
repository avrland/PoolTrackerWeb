from uuid import uuid4

from django.contrib.auth import get_user_model
from django.test import Client, TestCase, override_settings

from .models import PageView


class AnalyticsTests(TestCase):
    def setUp(self):
        self.payload = dict(id=str(uuid4()), visit=str(uuid4()), page="wrapped", source="banner",
                            slides=0, seconds=0, mobile=False)

    def send(self, **changes):
        return self.client.post("/api/analytics/", self.payload | changes, content_type="application/json",
                                headers={"Sec-Fetch-Site": "same-origin"})

    @override_settings(DEBUG=True, TURNSTILE_SITE_KEY="", TURNSTILE_SECRET_KEY="")
    def test_requires_superuser_and_post_logout(self):
        self.assertEqual(self.client.get("/admin/?format=csv").status_code, 302)
        self.assertContains(self.client.get("/admin/login/"), "Login")
        user = get_user_model().objects.create_user("test", password="sample", is_staff=True)
        self.client.force_login(user)
        self.assertEqual(self.client.get("/admin/").status_code, 302)
        self.assertEqual(self.client.post("/admin/login/", {"username":"test","password":"sample"}).status_code, 200)
        user.is_superuser = True
        user.save()
        self.assertEqual(self.client.post("/admin/login/", {"username":"test","password":"sample"}).status_code, 302)
        self.assertContains(self.client.get("/admin/"), "Brak zarejestrowanych")
        self.assertEqual(self.client.get("/admin/logout/").status_code, 405)
        self.client.post("/admin/logout/")
        self.assertEqual(self.client.get("/admin/").status_code, 302)
        self.assertEqual(Client(enforce_csrf_checks=True).post("/admin/login/").status_code, 403)

    def test_duplicate_and_out_of_order_updates(self):
        self.send(slides=63, seconds=12)
        self.send(slides=1, seconds=2)
        self.send()
        self.send(id=str(uuid4()), source="facebook", slides=32)
        self.send(id=str(uuid4()), page="home", source="direct")
        self.client.force_login(get_user_model().objects.create_superuser("admin"))
        response = self.client.get("/admin/")
        self.assertEqual(response.context["site"], dict(total=3, visits=1))
        self.assertEqual(response.context["stats"], dict(total=2, visits=1, starts=2, complete=1, duration=6))
        self.assertEqual(response.context["slides"][-1][1], 2)
        self.assertEqual(response.context["sources"][:2], [("Baner",1),("Facebook",1)])
        self.assertContains(response, "50%")
        self.assertContains(self.client.get("/admin/?format=csv"), ",3,1,2,2,1")

    def test_rejects_invalid_events(self):
        self.assertEqual(self.client.post("/api/analytics/", {}).status_code, 403)
        for changes in (dict(page="unknown"), dict(slides=64), dict(seconds=-1),
                        dict(source="https://example.com"), dict(id=None), dict(mobile=1)):
            self.assertEqual(self.send(**changes).status_code, 400)
        self.client.post("/api/analytics/", self.payload, content_type="application/json",
                         headers={"Sec-Fetch-Site":"same-origin","User-Agent":"facebookexternalhit"})
        self.assertFalse(PageView.objects.exists())
