#!/usr/bin/env sh
set -eu

if [ "${RUN_MIGRATIONS:-0}" = "1" ]; then
  echo "Waiting for PostgreSQL..."
  python -c "
import os, socket, time
host = os.getenv('POSTGRES_HOST', 'postgres')
port = int(os.getenv('POSTGRES_PORT', '5432'))
for _ in range(30):
    try:
        with socket.create_connection((host, port), timeout=2):
            break
    except OSError:
        time.sleep(1)
else:
    raise RuntimeError('PostgreSQL did not become ready in time')
"
  python manage.py migrate --noinput
  python manage.py seed_clinic
  python manage.py collectstatic --noinput
fi

exec "$@"
