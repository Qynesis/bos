#!/bin/sh
# Docker Compose for the live server: settings and secrets from .env.production (never committed), over an
# optional .env, both for the containers and for the ${...} values in compose.yaml.
#   ./deploy/docker/compose.sh up -d --build
#   ./deploy/docker/compose.sh logs -f app
set -eu
cd "$(dirname "$0")/../.."
if [ ! -f .env.production ]; then
  echo "Missing .env.production. Copy deploy/docker/env.production.example to .env.production and fill it in." >&2
  exit 1
fi
files=.env.production
[ -f .env ] && files=.env,.env.production
COMPOSE_ENV_FILES=$files exec docker compose "$@"
