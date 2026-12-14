from django.urls import path
from clinic import views

urlpatterns = [
    path("health/", views.health_view, name="api-health"),
    path("bootstrap/", views.bootstrap_view, name="api-bootstrap"),
    path("availability/", views.availability_view, name="api-availability"),
    path("visa-requirements/", views.visa_requirements_view, name="api-visa-requirements"),
    path("appointments/", views.appointment_create_view, name="api-appointment-create"),
    path("appointments/manage/<str:token>/", views.appointment_manage_view, name="api-appointment-manage"),
    path("appointments/manage/<str:token>/cancel/", views.appointment_cancel_view, name="api-appointment-cancel"),
    path("telegram/webhook/", views.telegram_webhook_view, name="api-telegram-webhook"),
    path("mini-app/auth/", views.mini_app_auth_view, name="api-mini-app-auth"),
    path("mini-app/appointments/", views.mini_app_appointments_view, name="api-mini-app-appointments"),
    path(
        "mini-app/appointments/<str:reference_code>/reschedule/",
        views.mini_app_reschedule_view,
        name="api-mini-app-reschedule",
    ),
    path(
        "mini-app/appointments/<str:reference_code>/cancel/",
        views.mini_app_cancel_view,
        name="api-mini-app-cancel",
    ),
]
