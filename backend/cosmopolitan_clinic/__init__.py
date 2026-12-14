"""Cosmopolitan Clinic Django package."""

try:
    from .celery import app as celery_app
except ImportError:  # Allow running Django before Celery is installed if needed
    celery_app = None

__all__ = ("celery_app",)
