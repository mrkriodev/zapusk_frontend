#!/usr/bin/env bash
# e2e на мок-API для CI (T138): сборка уже есть в dist/, preview поднимается здесь.
# Внешних сервисов и LLM нет — все запросы к API перехватывает e2e/site_mock_api.py.
set -u
cp e2e/fixtures/test_chamber.stl /tmp/test_chamber.stl
OUT=${OUT:-e2e/out/ci}
mkdir -p "$OUT"
npx vite preview --port 4173 --strictPort >/tmp/ci_preview.log 2>&1 &
PREVIEW=$!
trap 'kill $PREVIEW 2>/dev/null' EXIT
for i in $(seq 1 30); do curl -sf http://localhost:4173/ >/dev/null && break; sleep 1; done

SCRIPTS=${SCRIPTS:-"$(cat e2e/ci_mock_e2e.list | grep -v '^#' | grep .)"}
fail=0
for s in $SCRIPTS; do
  start=$(date +%s)
  if BASE=http://localhost:4173 SITE_E2E_URL=http://localhost:4173 timeout 240 python e2e/$s "$OUT/${s%.py}" >"$OUT/${s%.py}.log" 2>&1; then
    echo "PASS $s $(( $(date +%s) - start ))s"
  else
    echo "FAIL $s $(( $(date +%s) - start ))s"; tail -25 "$OUT/${s%.py}.log"; fail=1
  fi
done
exit $fail
