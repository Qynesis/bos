#!/bin/sh
# One-off setup run by the `migrate` service before the app starts:
# apply database migrations, make sure the storage bucket exists, then seed (idempotent).
set -eu
./node_modules/.bin/prisma migrate deploy
node deploy/docker/ensure-bucket.mjs
./node_modules/.bin/tsx prisma/seed.ts
