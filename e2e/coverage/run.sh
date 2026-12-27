#!/usr/bin/env bash
# Покрытие кода сайта (src/) сценариями на моках. В CI не входит: медленнее обычного прогона, нужно для поиска пробелов.
#   e2e/coverage/run.sh                                  # весь список сайта из e2e/ci_mock_e2e.list
#   SCRIPTS="site_help.py site_about.py" e2e/coverage/run.sh
#   BUILD=0 KEEP=1 …                                     # не пересобирать и дополнить прошлый замер
#   SHARD=1/10 REPORT=0 …                                # часть списка без отчёта: снимки raw/ складываются из нескольких машин
#   SCRIPTS=none BUILD=1 KEEP=1 …                        # только отчёт по уже собранным raw/
# Нужны playwright==1.49.1 (PY=путь к python) и chromium. Отчёт: e2e/out/coverage/summary.txt
set -u
cd "$(dirname "$0")/../.."
PY=${PY:-python3}; JOBS=${JOBS:-2}; OUT=$PWD/e2e/out/coverage; DIST=${DIST:-/tmp/zapusk-ui-coverage}
export UI_COVERAGE_DIR=$OUT/raw PYTHONPATH=$PWD/e2e/coverage${PYTHONPATH:+:$PYTHONPATH}
[ "${KEEP:-0}" = 1 ] || rm -rf "$OUT/raw"
mkdir -p "$OUT/raw" "$OUT/logs" "$DIST"
[ -d node_modules/vite-plugin-istanbul ] || npm i --no-save vite-plugin-istanbul || exit 1
cp e2e/fixtures/test_chamber.stl /tmp/test_chamber.stl

# имя, порт, флаги — те же шесть сборок, что в e2e/ci_mock_e2e.sh
BUILDS=("main 4173" "uf 4174 VITE_USER_FILES_ENABLED=1" "ym 4175 VITE_YM_ID=114907777" "bill 4176 VITE_BILLING_ENABLED=1"
  "proj 4177 VITE_PROJECTS_ENABLED=1 VITE_USER_FILES_ENABLED=1" "pp 4178 VITE_USER_FILES_ENABLED=1 VITE_PART_PASSPORT_ENABLED=1")
PIDS=()
trap 'kill "${PIDS[@]}" 2>/dev/null' EXIT
for b in "${BUILDS[@]}"; do
  read -r name port flags <<<"$b"
  if [ "${BUILD:-1}" = 1 ]; then
    env $flags npx vite build -c e2e/coverage/vite.config.ts --outDir "$DIST/$name" --emptyOutDir >"$OUT/logs/build_$name.log" 2>&1 || { tail -20 "$OUT/logs/build_$name.log"; exit 1; }
    if [ "$name" = main ]; then  # готовые HTML-страницы и карта сайта, как в npm run build; скрипты работают с dist/
      rm -rf dist && cp -r "$DIST/main" dist && SITEMAP_MODELS=0 node scripts/sitemap.mjs >>"$OUT/logs/build_main.log" 2>&1 && PRERENDER_API=0 node scripts/prerender.mjs >>"$OUT/logs/build_main.log" 2>&1 \
        && rm -rf "$DIST/main" && cp -r dist "$DIST/main" || { tail -20 "$OUT/logs/build_main.log"; exit 1; }
    fi
  fi
  npx vite preview --outDir "$DIST/$name" --port "$port" --strictPort --bypass-lock >"$OUT/logs/preview_$name.log" 2>&1 &
  PIDS+=($!)
done
for port in 4173 4174 4175 4176 4177 4178; do
  for _ in $(seq 30); do curl -sf "http://localhost:$port/" >/dev/null && continue 2; sleep 1; done
  echo "предпросмотр на порту $port не поднялся, см. $OUT/logs"; exit 1
done

export BASE=http://localhost:4173 SITE_E2E_URL=http://localhost:4173 SITE_E2E_URL_USER_FILES=http://localhost:4174 SITE_E2E_URL_YM=http://localhost:4175 \
  SITE_E2E_URL_SBP=http://localhost:4176 SITE_E2E_URL_BILLING=http://localhost:4176 SITE_E2E_URL_PROJECTS=http://localhost:4177 SITE_E2E_URL_PART_PASSPORT=http://localhost:4178 PY OUT
one() { s=$1; t=$(date +%s); timeout 420 "$PY" "e2e/$s" "$OUT/shots/${s%.py}" >"$OUT/logs/$s.log" 2>&1 && r=PASS || r=FAIL; echo "$r $s $(( $(date +%s) - t ))s"; }
export -f one
SCRIPTS=${SCRIPTS:-$(grep -v '^#' e2e/ci_mock_e2e.list | grep -v '^admin/' | grep .)}
[ -z "${SHARD:-}" ] || SCRIPTS=$(printf '%s\n' $SCRIPTS | awk -v i="${SHARD%/*}" -v n="${SHARD#*/}" '(NR - 1) % n == i - 1')
[ "$SCRIPTS" = none ] || printf '%s\n' $SCRIPTS | xargs -P "$JOBS" -I{} bash -c 'one {}' | tee "$OUT/results.txt"
[ "${REPORT:-1}" = 1 ] || exit 0
"$PY" e2e/coverage/report.py "$OUT/raw" "$DIST" >"$OUT/summary.txt" && head -60 "$OUT/summary.txt"
