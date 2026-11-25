#!/bin/sh
set -eu
sed '/^LogFile /d; /^AlertExceedsMax /d' /etc/clamav/clamd.conf > /tmp/clamd.conf
printf '\nAlertExceedsMax yes\n' >> /tmp/clamd.conf
if [ "${CLAMAV_NO_FRESHCLAMD:-false}" != true ]; then
  sed '/^UpdateLogFile /d; /^NotifyClamd /d' /etc/clamav/freshclam.conf > /tmp/freshclam.conf
  if [ ! -f /var/lib/clamav/main.cvd ] && [ ! -f /var/lib/clamav/main.cld ]; then
    freshclam --foreground --stdout --config-file=/tmp/freshclam.conf
  fi
  printf '\nNotifyClamd /tmp/clamd.conf\n' >> /tmp/freshclam.conf
  freshclam --daemon --foreground --stdout --checks="${FRESHCLAM_CHECKS:-1}" --config-file=/tmp/freshclam.conf &
fi
exec clamd --foreground --config-file=/tmp/clamd.conf
