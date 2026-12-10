#!/bin/sh
# Apply migrations, load sample data into an empty database if asked, then start.
set -e
npx prisma migrate deploy
if [ "$SEED_SAMPLE_DATA" = "true" ]; then
  npx tsx prisma/seed.ts --if-empty
fi
exec npx next start
