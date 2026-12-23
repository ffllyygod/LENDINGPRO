#!/usr/bin/env bash
# Keeps the free Render server awake. It sleeps after 15 minutes without a request.
#
#   bash scripts/keep-awake.sh          pings every 10 minutes, until you press Ctrl+C
#   bash scripts/keep-awake.sh --once   pings once (GitHub Actions uses this)
#
# The address does not touch the database, so Neon can still sleep.
set -uo pipefail

URL="${KEEP_AWAKE_URL:-https://lendingpro.onrender.com/api/health/live}"
EVERY_SECONDS=600

ping() {
  # A sleeping server can take a minute and may answer 502 first, so try again for up to two minutes.
  if curl --fail --silent --show-error --output /dev/null --max-time 60 \
    --retry 8 --retry-delay 10 --retry-max-time 120 --retry-all-errors "$URL"; then
    echo "$(date '+%F %T')  awake"
  else
    echo "$(date '+%F %T')  no answer" >&2
    return 1
  fi
}

if [[ "${1:-}" == "--once" ]]; then
  ping
  exit
fi

while true; do
  ping || true # one bad answer must not stop the script
  sleep "$EVERY_SECONDS"
done
