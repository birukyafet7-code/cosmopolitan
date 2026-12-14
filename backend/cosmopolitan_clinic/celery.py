"""Celery application bootstrap for Cosmopolitan Clinic."""

import os
from celery import Celery

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "cosmopolitan_clinic.settings")

app = Celery("cosmopolitan_clinic")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()
