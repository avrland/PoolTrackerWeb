from django.urls import path
from . import views, planning, analytics, forecast_reports

urlpatterns = [
    path('admin/', analytics.report),
    path('admin/prognozy/', forecast_reports.report),
    path('admin/login/', analytics.SignIn.as_view()),
    path('admin/logout/', analytics.sign_out),
    path('api/analytics/', analytics.collect),
    path('api/timetable/', planning.timetable),
    path('api/heatmap/', planning.heatmap),
    path('api/typical/', planning.typical),
    path('update_chart/stats<int:day>', views.update_chart),
    path('get_date_data/', views.get_date_data, name='get_date_data'),
    path('api/available-dates/', views.api_available_dates_view, name='api_available_dates'),
    path('api/current/', views.api_current_view, name='api_current'),
    path('api/weather/', views.api_weather_view, name='api_weather'),
]
