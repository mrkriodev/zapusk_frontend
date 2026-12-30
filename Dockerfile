FROM node:20-alpine AS builder
WORKDIR /app/frontend

# Chromium для пререндера публичных страниц (scripts/prerender.mjs, SEO этап 1).
# Свой Chromium puppeteer не скачивает: на Alpine (musl) он не запускается.
# T226: пакеты Alpine — с зеркала Яндекса: dl-cdn с сервера отдаёт ~60 КБ/с, холодная сборка не укладывается в 10 мин деплоя.
# Если на зеркале нет части пакетов (404), недостающие берутся с dl-cdn: уже поставленные повторно не качаются
RUN sed -i 's#dl-cdn.alpinelinux.org#mirror.yandex.ru/mirrors#' /etc/apk/repositories \
    && { PKGS="chromium nss freetype harfbuzz ca-certificates ttf-freefont"; \
         apk add --no-cache $PKGS \
         || { sed -i 's#mirror.yandex.ru/mirrors#dl-cdn.alpinelinux.org#' /etc/apk/repositories \
              && apk add --no-cache $PKGS; }; }
ENV PUPPETEER_SKIP_DOWNLOAD=true

COPY package*.json ./

RUN npm install -g typescript

RUN npm install

COPY . .

ARG VITE_API_URL
ENV VITE_API_URL=$VITE_API_URL
ARG VITE_ENABLE_KOMPAS_LAB=0
ARG VITE_USER_FILES_ENABLED=0
ARG VITE_PROJECTS_ENABLED=0
ARG VITE_PART_PASSPORT_ENABLED=0
ARG VITE_STUDIO_SHEETS_ENABLED=0
ARG VITE_FACTORY_AGENT_ENABLED=0
# SEO и аналитика: номер счётчика Яндекс Метрики и коды подтверждения вебмастеров; пусто — не подключаются
ARG VITE_YM_ID=
ARG VITE_YANDEX_VERIFICATION=
ARG VITE_GOOGLE_SITE_VERIFICATION=

RUN export PUPPETEER_EXECUTABLE_PATH="$(command -v chromium-browser || command -v chromium)" \
 && VITE_ENABLE_KOMPAS_LAB="$VITE_ENABLE_KOMPAS_LAB" \
    VITE_USER_FILES_ENABLED="$VITE_USER_FILES_ENABLED" \
    VITE_PROJECTS_ENABLED="$VITE_PROJECTS_ENABLED" \
    VITE_PART_PASSPORT_ENABLED="$VITE_PART_PASSPORT_ENABLED" \
    VITE_STUDIO_SHEETS_ENABLED="$VITE_STUDIO_SHEETS_ENABLED" \
    VITE_FACTORY_AGENT_ENABLED="$VITE_FACTORY_AGENT_ENABLED" \
    VITE_YM_ID="$VITE_YM_ID" \
    VITE_YANDEX_VERIFICATION="$VITE_YANDEX_VERIFICATION" \
    VITE_GOOGLE_SITE_VERIFICATION="$VITE_GOOGLE_SITE_VERIFICATION" \
    npm run build

FROM nginx:alpine

COPY --from=builder /app/frontend/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
