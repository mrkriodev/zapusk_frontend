#!/usr/bin/env bash
# e2e на мок-API для CI (T138): сборка уже есть в dist/, preview поднимается здесь.
# Внешних сервисов и LLM нет — все запросы к API перехватывает e2e/site_mock_api.py.
# Строки списка с префиксом admin/ — e2e админки (T145): одна сборка admin/dist и свой preview на :4240.
set -u
cp e2e/fixtures/test_chamber.stl /tmp/test_chamber.stl
OUT=${OUT:-e2e/out/ci}
mkdir -p "$OUT"
npx vite preview --port 4173 --strictPort >/tmp/ci_preview.log 2>&1 &
PREVIEW=$!
ADMIN_PREVIEW=
PREVIEW_UF=
PREVIEW_BILL=
PREVIEW_YM=
PREVIEW_PROJ=
PREVIEW_PP=
PREVIEW_SS=
# Вторая сборка с VITE_USER_FILES_ENABLED=1 (T146-F), если есть.
if [ -d dist-user-files ]; then
  npx vite preview --outDir dist-user-files --port 4174 --strictPort --bypass-lock >/tmp/ci_preview_uf.log 2>&1 &
  PREVIEW_UF=$!
fi
# Третья сборка со счётчиком Метрики VITE_YM_ID (site_metrica_consent.py), если есть.
if [ -d dist-ym ]; then
  npx vite preview --outDir dist-ym --port 4175 --strictPort --bypass-lock >/tmp/ci_preview_ym.log 2>&1 &
  PREVIEW_YM=$!
fi
# Четвёртая сборка с VITE_BILLING_ENABLED=1 (T179, оплата через СБП), если есть.
if [ -d dist-billing ]; then
  npx vite preview --outDir dist-billing --port 4176 --strictPort --bypass-lock >/tmp/ci_preview_bill.log 2>&1 &
  PREVIEW_BILL=$!
fi
# Пятая сборка с VITE_PROJECTS_ENABLED=1 (P2, «Проекты»; вместе с «Моими файлами» — проект один), если есть.
if [ -d dist-projects ]; then
  npx vite preview --outDir dist-projects --port 4177 --strictPort --bypass-lock >/tmp/ci_preview_proj.log 2>&1 &
  PREVIEW_PROJ=$!
fi
# Шестая сборка с VITE_PART_PASSPORT_ENABLED=1 (D2, технический паспорт детали), если есть.
if [ -d dist-part-passport ]; then
  npx vite preview --outDir dist-part-passport --port 4178 --strictPort --bypass-lock >/tmp/ci_preview_pp.log 2>&1 &
  PREVIEW_PP=$!
fi
# Седьмая — паспорт и Студия, режим «Лист» (С1, VITE_STUDIO_SHEETS_ENABLED=1); шестая остаётся без Студии, как на сайте.
if [ -d dist-studio-sheets ]; then
  npx vite preview --outDir dist-studio-sheets --port 4179 --strictPort --bypass-lock >/tmp/ci_preview_ss.log 2>&1 &
  PREVIEW_SS=$!
fi
trap 'kill $PREVIEW $ADMIN_PREVIEW $PREVIEW_UF $PREVIEW_YM $PREVIEW_BILL $PREVIEW_PROJ $PREVIEW_PP $PREVIEW_SS 2>/dev/null' EXIT
for i in $(seq 1 30); do curl -sf http://localhost:4173/ >/dev/null && break; sleep 1; done
if [ -n "$PREVIEW_UF" ]; then
  for i in $(seq 1 30); do curl -sf http://localhost:4174/ >/dev/null && break; sleep 1; done
  curl -sf http://localhost:4174/ >/dev/null || { echo "preview :4174 не поднялся"; tail -20 /tmp/ci_preview_uf.log; }
fi
SBP_ENV=()
if [ -n "$PREVIEW_BILL" ]; then
  for i in $(seq 1 30); do curl -sf http://localhost:4176/ >/dev/null && break; sleep 1; done
  curl -sf http://localhost:4176/ >/dev/null || { echo "preview :4176 не поднялся"; tail -20 /tmp/ci_preview_bill.log; }
  SBP_ENV=(SITE_E2E_URL_SBP=http://localhost:4176)
fi
PROJ_ENV=()
if [ -n "$PREVIEW_PROJ" ]; then
  for i in $(seq 1 30); do curl -sf http://localhost:4177/ >/dev/null && break; sleep 1; done
  curl -sf http://localhost:4177/ >/dev/null || { echo "preview :4177 не поднялся"; tail -20 /tmp/ci_preview_proj.log; }
  PROJ_ENV=(SITE_E2E_URL_PROJECTS=http://localhost:4177)
fi
PP_ENV=()
if [ -n "$PREVIEW_PP" ]; then
  for i in $(seq 1 30); do curl -sf http://localhost:4178/ >/dev/null && break; sleep 1; done
  curl -sf http://localhost:4178/ >/dev/null || { echo "preview :4178 не поднялся"; tail -20 /tmp/ci_preview_pp.log; }
  PP_ENV=(SITE_E2E_URL_PART_PASSPORT=http://localhost:4178)
fi
SS_ENV=()
if [ -n "$PREVIEW_SS" ]; then
  for i in $(seq 1 30); do curl -sf http://localhost:4179/ >/dev/null && break; sleep 1; done
  curl -sf http://localhost:4179/ >/dev/null || { echo "preview :4179 не поднялся"; tail -20 /tmp/ci_preview_ss.log; }
  SS_ENV=(SITE_E2E_URL_STUDIO_SHEETS=http://localhost:4179)
fi

if [ -n "$PREVIEW_YM" ]; then
  for i in $(seq 1 30); do curl -sf http://localhost:4175/ >/dev/null && break; sleep 1; done
  curl -sf http://localhost:4175/ >/dev/null || { echo "preview :4175 не поднялся"; tail -20 /tmp/ci_preview_ym.log; }
fi

SCRIPTS=${SCRIPTS:-"$(cat e2e/ci_mock_e2e.list | grep -v '^#' | grep .)"}
# SHARD=i/n — часть i из n для параллельных джоб CI; части равны по времени, а не по числу сценариев (e2e/ci_shard.py)
if [ -n "${SHARD:-}" ]; then
  SCRIPTS=$(echo "$SCRIPTS" | python e2e/ci_shard.py "$SHARD") || exit 1
  [ -n "$SCRIPTS" ] || { echo "шард $SHARD пуст"; exit 1; }
  echo "шард $SHARD: $(echo "$SCRIPTS" | wc -l) скриптов"
fi
fail=0

start_admin() {
  [ -n "$ADMIN_PREVIEW" ] && return 0
  if ! npx vite build -c admin/vite.config.ts >/tmp/ci_admin_build.log 2>&1; then
    echo "FAIL admin build"; tail -25 /tmp/ci_admin_build.log; return 1
  fi
  npx vite preview -c admin/vite.config.ts --port 4240 --strictPort >/tmp/ci_admin_preview.log 2>&1 &
  ADMIN_PREVIEW=$!
  for i in $(seq 1 30); do curl -sf http://localhost:4240/ >/dev/null && break; sleep 1; done
}

for s in $SCRIPTS; do
  start=$(date +%s)
  name=$(basename "$s" .py)
  if [ "${s#admin/}" != "$s" ]; then
    start_admin || { fail=1; continue; }
    cmd=(env BASE=http://localhost:4240 timeout 240 python "$s" "$OUT/admin_$name")
    log="$OUT/admin_$name.log"
  else
    cmd=(env BASE=http://localhost:4173 SITE_E2E_URL=http://localhost:4173 SITE_E2E_URL_USER_FILES=http://localhost:4174 SITE_E2E_URL_YM=http://localhost:4175 "${SBP_ENV[@]}" "${PROJ_ENV[@]}" "${PP_ENV[@]}" "${SS_ENV[@]}" timeout 240 python "e2e/$s" "$OUT/$name")
    log="$OUT/$name.log"
  fi
  if "${cmd[@]}" >"$log" 2>&1; then
    echo "PASS $s $(( $(date +%s) - start ))s"
  else
    echo "FAIL $s $(( $(date +%s) - start ))s"; tail -25 "$log"; fail=1
  fi
done
exit $fail
