#!/bin/bash
# Staging deploy → http://test.zapusk.io (HTTPS later, when cert includes test.zapusk.io)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

export BRANCH="${BRANCH:-test}"
export SITE_NAME="${SITE_NAME:-test.zapusk.io}"
export VITE_ENABLE_KOMPAS_LAB=1
# «Мои файлы» (T146): включено на test, затем переносится в main
export VITE_USER_FILES_ENABLED="${VITE_USER_FILES_ENABLED:-1}"
# Пока нет валидного TLS на test — API ходит на prod.
# Когда сертификат будет готов: VITE_API_URL=https://test.zapusk.io/api
export VITE_API_URL="${VITE_API_URL:-https://zapusk.io/api}"

exec "$SCRIPT_DIR/update.sh"
