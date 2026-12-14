#!/bin/bash
# Run ON THE SERVER: start or stop paper trading Squeeze Breakout on the DEMO account.
#   bash deploy/paper-squeeze.sh          start (dry run first, then the 5-minute timer)
#   bash deploy/paper-squeeze.sh stop     stop (state and log are kept)
set -euo pipefail
cd /opt/trading-bot
if [ "${1:-}" = "stop" ]; then
  systemctl disable --now paper-squeeze.timer >/dev/null 2>&1 || true
  echo "Squeeze Breakout paper trading stopped."
  exit 0
fi
install -m 644 deploy/paper-squeeze.service /etc/systemd/system/paper-squeeze.service
install -m 644 deploy/paper-squeeze.timer /etc/systemd/system/paper-squeeze.timer
systemctl daemon-reload
echo "== Dry run (live prices, no orders)"
runuser -u bot -- /opt/node/bin/node --dns-result-order=ipv4first scripts/paper-trader.js --squeeze --dry-run || true
systemctl enable --now paper-squeeze.timer >/dev/null
echo
echo "== Squeeze Breakout paper trading is on: one step every 5 minutes."
echo "Status:  runuser -u bot -- node scripts/paper-trader.js --squeeze --status"
