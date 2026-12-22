import csv
import json
import re
from datetime import datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

import requests
from django.conf import settings
from django.contrib.auth import logout
from django.contrib.auth.forms import AuthenticationForm
from django.contrib.auth.views import LoginView
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Avg, Count, Q
from django.db.models.functions import TruncDate
from django.http import HttpResponse
from django.shortcuts import redirect, render
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

from .models import PageView

WARSAW = ZoneInfo("Europe/Warsaw")
PAGES = {"home": "Strona główna", "wrapped": "Wrapped 2026", "sport": "Sportowa",
         "family": "Rodzinna", "small": "Kameralna", "ice": "Lodowisko"}
SOURCES = {"banner": "Baner", "facebook": "Facebook", "internal": "Z serwisu",
           "external": "Inna strona", "direct": "Bezpośrednie lub nieznane"}
SLIDES = ["Powitanie", "Rekord łączny", "Trzy pływalnie", "Rytm dnia", "Za kulisami", "Podsumowanie"]


def verify_turnstile(token):
    if not token or len(token) > 2048:
        return False
    try:
        response = requests.post(
            "https://challenges.cloudflare.com/turnstile/v0/siteverify",
            data={"secret": settings.TURNSTILE_SECRET_KEY, "response": token},
            timeout=(2, 3),
            allow_redirects=False,
        )
        if response.status_code != 200:
            return False
        result = response.json()
    except (requests.RequestException, ValueError):
        return False
    return (
        isinstance(result, dict)
        and result.get("success") is True
        and result.get("hostname") == settings.TURNSTILE_HOSTNAME
        and result.get("action") == "admin_login"
    )


class AdminForm(AuthenticationForm):
    def confirm_login_allowed(self, user):
        super().confirm_login_allowed(user)
        if not user.is_superuser:
            raise ValidationError("Brak dostępu")


class SignIn(LoginView):
    template_name = "analytics/login.html"
    authentication_form = AdminForm

    http_method_names = ["get", "head", "post", "options"]

    def dispatch(self, request, *args, **kwargs):
        site = settings.TURNSTILE_SITE_KEY
        secret = settings.TURNSTILE_SECRET_KEY
        local = settings.DEBUG and not site and not secret
        if not local and not (site and secret and settings.TURNSTILE_HOSTNAME):
            return HttpResponse("Logowanie tymczasowo niedostępne.", status=503)
        self.extra_context = {"turnstile_site_key": site}
        return super().dispatch(request, *args, **kwargs)

    def post(self, request, *args, **kwargs):
        if settings.TURNSTILE_SITE_KEY and not verify_turnstile(request.POST.get("cf-turnstile-response")):
            context = self.get_context_data(form=self.authentication_form(), verification_failed=True)
            return self.render_to_response(context, status=403)
        return super().post(request, *args, **kwargs)

    def get_success_url(self):
        return "/admin/"


@require_POST
def sign_out(request):
    logout(request)
    return redirect("/admin/login/")


@csrf_exempt
@require_POST
def collect(request):
    # No authentication cookies or session state. Require a same-origin JSON fetch.
    if (request.headers.get("Sec-Fetch-Site") != "same-origin"
            or request.content_type != "application/json"):
        return HttpResponse(status=403)
    if re.search(r"bot|crawler|spider|facebookexternalhit|preview|headless", request.headers.get("User-Agent", ""), re.I):
        return HttpResponse(status=204)
    try:
        data = json.loads(request.read(1025))
        key, visit = UUID(data["id"]), UUID(data["visit"])
        page, source = data["page"], data["source"]
        slides, seconds = data["slides"], data["seconds"]
        mobile = data["mobile"]
        if (key.version != 4 or visit.version != 4 or page not in PAGES or source not in SOURCES
                or type(mobile) is not bool or type(slides) is not int or type(seconds) is not int
                or not 0 <= slides <= 63 or not 0 <= seconds <= 3600
                or (page != "wrapped" and (slides or seconds)) or (seconds and not slides)):
            raise ValueError
    except (ValueError, KeyError, TypeError, AttributeError, OverflowError, RecursionError):
        return HttpResponse(status=400)
    with transaction.atomic():
        view, created = PageView.objects.select_for_update().get_or_create(
            pk=key, defaults=dict(visit=visit, page=page, source=source, mobile=mobile,
                                  slides=slides, seconds=seconds))
        if not created and view.visit == visit and view.page == page == "wrapped":
            view.slides |= slides
            view.seconds = max(view.seconds, seconds)
            view.save(update_fields=["slides", "seconds"])
    return HttpResponse(status=204)


def breakdown(query, field, labels):
    counts = dict(query.values_list(field).annotate(n=Count("pk")))
    return [(label, counts.get(key, 0)) for key, label in labels.items()]


@never_cache
@require_GET
def report(request):
    if not (request.user.is_active and request.user.is_superuser):
        return redirect("/admin/login/")
    period = request.GET.get("days", "30")
    if period not in ("1", "7", "30", "90", "all"):
        return HttpResponse(status=400)
    views = PageView.objects.all()
    if period != "all":
        day = timezone.localdate(timezone=WARSAW) - timedelta(days=int(period)-1)
        views = views.filter(created__gte=datetime.combine(day, time.min, WARSAW))
    wrapped = views.filter(page="wrapped")
    daily = views.annotate(day=TruncDate("created", tzinfo=WARSAW)).values("day").annotate(
        total=Count("pk"), visits=Count("visit", distinct=True),
        wrapped=Count("pk", filter=Q(page="wrapped")),
        starts=Count("pk", filter=Q(slides__gt=0)), complete=Count("pk", filter=Q(slides=63)),
    ).order_by("-day")
    if request.GET.get("format") == "csv":
        response = HttpResponse(content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = 'attachment; filename="pooltracker.csv"'
        writer = csv.writer(response)
        writer.writerow(["Data", "Odsłony", "Sesje", "Wrapped", "Otwarcia relacji", "Wszystkie plansze"])
        for row in daily:
            writer.writerow([row[k] for k in ("day", "total", "visits", "wrapped", "starts", "complete")])
        return response
    stats = wrapped.aggregate(total=Count("pk"), visits=Count("visit", distinct=True),
                              starts=Count("pk", filter=Q(slides__gt=0)),
                              complete=Count("pk", filter=Q(slides=63)),
                              duration=Avg("seconds", filter=Q(slides__gt=0)))
    masks = list(wrapped.values_list("slides").annotate(n=Count("pk")))
    slides = [(name, sum(n for mask, n in masks if mask & (1 << i))) for i, name in enumerate(SLIDES)]
    rows = list(daily)
    return render(request, "analytics/report.html", {
        "period": period, "stats": stats, "slides": slides, "daily": rows,
        "max_day": max((row["total"] for row in rows), default=1),
        "site": views.aggregate(total=Count("pk"), visits=Count("visit", distinct=True)),
        "pages": breakdown(views, "page", PAGES), "sources": breakdown(wrapped, "source", SOURCES),
        "devices": breakdown(wrapped, "mobile", {True: "Telefon / tablet", False: "Pozostałe"}),
    })
