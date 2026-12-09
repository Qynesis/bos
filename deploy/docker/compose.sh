#!/bin/sh
# Docker Compose for the live server: the committed .env (development values, public) with .env.production
# (real secrets, never committed) layered on top, both for the containers and for the ${...} values in compose.yaml.
#   ./deploy/docker/compose.sh up -d --build
#   ./deploy/docker/compose.sh logs -f app
set -eu
cd "$(dirname "$0")/../.."
if [ ! -f .env.production ]; then
  echo "Missing .env.production. Copy deploy/docker/env.production.example to .env.production and fill it in." >&2
  exit 1
fi
COMPOSE_ENV_FILES=.env,.env.production exec docker compose "$@"
