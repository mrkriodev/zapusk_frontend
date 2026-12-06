FROM node:20-alpine AS builder
WORKDIR /app/frontend

COPY package*.json ./

RUN npm install -g typescript

RUN npm install

COPY . .

ARG VITE_API_URL
ENV VITE_API_URL=$VITE_API_URL
ARG VITE_ENABLE_KOMPAS_LAB=0
ARG VITE_USER_FILES_ENABLED=0
# Номер счётчика Яндекс Метрики; пусто — Метрика и баннер cookie не подключаются
ARG VITE_YM_ID=

RUN VITE_ENABLE_KOMPAS_LAB="$VITE_ENABLE_KOMPAS_LAB" VITE_USER_FILES_ENABLED="$VITE_USER_FILES_ENABLED" VITE_YM_ID="$VITE_YM_ID" npm run build

FROM nginx:alpine

COPY --from=builder /app/frontend/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
