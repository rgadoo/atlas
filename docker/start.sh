#!/bin/sh
# Apply migrations, add any missing reference data (technology catalog, data sources),
# load the fictional sample into an empty database if asked, then start.
set -e
npx prisma migrate deploy
npx tsx prisma/catalog.ts
if [ "$SEED_SAMPLE_DATA" = "true" ]; then
  npx tsx prisma/seed.ts --if-empty
fi
exec npx next start
