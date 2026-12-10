#!/bin/sh
# Entry point for the tools and dev containers: make sure node_modules (a Docker volume)
# holds exactly the locked packages, then run the given command.
set -e
STAMP=node_modules/.lock-stamp
if ! cmp -s package-lock.json "$STAMP" 2>/dev/null; then
  echo "Installing locked packages (first run or package-lock.json changed)..."
  npm ci --no-audit --no-fund
  cp package-lock.json "$STAMP"
fi
if [ "$#" -eq 0 ]; then exec sh; fi
exec "$@"
