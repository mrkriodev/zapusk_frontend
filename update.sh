#!/bin/bash
set -e  # Останавливаем скрипт при ошибке
set -o pipefail  # Учитываем статус выхода из команд в конвейере

# Функция для обработки ошибок
error_handler() {
    echo "Произошла ошибка в строке $1."
    exit 1
}

# Обработчик ошибок
trap 'error_handler $LINENO' ERR

# Параметры деплоя (prod по умолчанию)
BRANCH="${BRANCH:-main}"
SITE_NAME="${SITE_NAME:-zapusk.io}"
VITE_API_URL="${VITE_API_URL:-https://${SITE_NAME}/api}"
# «Мои файлы» (T146): включены на test и prod; выключить — VITE_USER_FILES_ENABLED=0
VITE_USER_FILES_ENABLED="${VITE_USER_FILES_ENABLED:-1}"
# Читатель КОМПАС и PDF в Лаборатории (T177): включён на test и prod; грузится лениво; выключить — VITE_ENABLE_KOMPAS_LAB=0
VITE_ENABLE_KOMPAS_LAB="${VITE_ENABLE_KOMPAS_LAB:-1}"
# «Проекты» (P2–P5, ТЗ 9.6): включены на test и prod с 14.12.2026; выключить — VITE_PROJECTS_ENABLED=0
VITE_PROJECTS_ENABLED="${VITE_PROJECTS_ENABLED:-1}"
# Технический паспорт детали в «Моих файлах» (D2, T95): включён на test и prod; выключить — VITE_PART_PASSPORT_ENABLED=0
VITE_PART_PASSPORT_ENABLED="${VITE_PART_PASSPORT_ENABLED:-1}"
# Студия, режим «Лист» (С1): включён на test и prod вместе с ограничением FREE (запись значений — на платных тарифах);
# выключить — VITE_STUDIO_SHEETS_ENABLED=0
VITE_STUDIO_SHEETS_ENABLED="${VITE_STUDIO_SHEETS_ENABLED:-1}"
# Агент фабриканта (T47 1г-1): раздел «Агент» в кабинете фабриканта; включён на test и prod с 27.12.2026;
# выключить — VITE_FACTORY_AGENT_ENABLED=0
VITE_FACTORY_AGENT_ENABLED="${VITE_FACTORY_AGENT_ENABLED:-1}"
# Яндекс Метрика: счётчик 114907777 — только в продовой сборке zapusk.io; на test и локально пусто (Метрика не грузится).
# Отключить на проде: VITE_YM_ID= ./update.sh
if [[ "$SITE_NAME" == "zapusk.io" ]]; then
    VITE_YM_ID="${VITE_YM_ID-114907777}"
else
    VITE_YM_ID="${VITE_YM_ID:-}"
fi
# Владелец файлов: явный DEPLOY_USER, иначе кто запустил скрипт (напр. SSH_USERNAME из Actions)
DEPLOY_USER="${DEPLOY_USER:-$(id -un)}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

echo "Deploy: branch=${BRANCH} site=${SITE_NAME} api=${VITE_API_URL} user_files=${VITE_USER_FILES_ENABLED} kompas_lab=${VITE_ENABLE_KOMPAS_LAB} projects=${VITE_PROJECTS_ENABLED} part_passport=${VITE_PART_PASSPORT_ENABLED} studio_sheets=${VITE_STUDIO_SHEETS_ENABLED} factory_agent=${VITE_FACTORY_AGENT_ENABLED} ym=${VITE_YM_ID:-off}"

echo "Обновляем репозиторий (origin/${BRANCH})..."
git fetch --all
git checkout "$BRANCH"
git reset --hard "origin/${BRANCH}"

echo "Останавливаем и удаляем старые контейнеры и образы..."
docker compose down --rmi all || true

echo "Очищаем директорию сайта..."
rm -rf html/*

echo "Запускаем контейнеры в фоне..."
export VITE_API_URL
export VITE_ENABLE_KOMPAS_LAB
export VITE_USER_FILES_ENABLED
export VITE_PROJECTS_ENABLED
export VITE_PART_PASSPORT_ENABLED
export VITE_STUDIO_SHEETS_ENABLED
export VITE_FACTORY_AGENT_ENABLED
export VITE_YM_ID
docker compose up -d --build

echo "Копируем статику из контейнера от пользователя $(id -un)..."
# tar на хосте создаёт файлы от текущего SSH-пользователя (не root из контейнера)
mkdir -p html
rm -rf html/*
docker compose exec -T zapusk-frontend \
  tar -C /usr/share/nginx/html -cf - . | tar -C html -xf -

echo "Останавливаем контейнер..."
docker compose down --rmi all

echo "Синхронизируем файлы с nginx (${SITE_NAME})..."
NGINX_SITE_DIR="$(cd "$SCRIPT_DIR/../../nginx/html/${SITE_NAME}" && pwd)"
mkdir -p "$NGINX_SITE_DIR"
rsync -r --delete html/ "$NGINX_SITE_DIR/"

# Best-effort: не падаем, если нет прав / нет passwordless sudo (CI без TTY)
echo "Выставляем владельца ${DEPLOY_USER}:${DEPLOY_USER} (best-effort)..."
if chown -R "${DEPLOY_USER}:${DEPLOY_USER}" html/ "$NGINX_SITE_DIR" 2>/dev/null; then
  echo "chown ok"
elif command -v sudo >/dev/null 2>&1 && sudo -n chown -R "${DEPLOY_USER}:${DEPLOY_USER}" html/ "$NGINX_SITE_DIR" 2>/dev/null; then
  echo "chown ok (sudo -n)"
else
  echo "Warning: chown skipped — files stay owned by $(id -un) (достаточно для nginx)"
fi

echo "Перезапускаем nginx..."
docker exec nginx bash -c "nginx -s reload"

echo "Скрипт выполнен успешно! Deployed ${BRANCH} → ${SITE_NAME}"
