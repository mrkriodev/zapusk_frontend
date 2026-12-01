# Панель администратора ZAPUSK (admin.zapusk.io), этап 1

Отдельное приложение в том же репозитории. Стек как у основного сайта: React 19, Vite, Tailwind 4, react-router, lucide-react, three (3D-просмотр STL переиспользует `src/viewer/stlScene.ts`), токены цветов и шрифт из `src/index.css`.

## Команды

```bash
npm ci
npm run dev:admin        # http://localhost:5174
npm run build:admin      # tsc + vite build → admin/dist
npm run preview:admin    # http://localhost:4174 (раздаёт admin/dist)
```

API: `VITE_API_URL` (по умолчанию `/api`, тот же origin). Контракт: `admin-api-contract.md` (пути `/v1/admin/*`, nginx проксирует `/api/` → `/v1/`).
`stl_url`/`step_url` вида `/v1/admin/...` превращаются в `${VITE_API_URL}/admin/...`; файлы загружаются как blob с заголовком `Authorization: Bearer <админ-токен>`.

Токен админ-сессии хранится в `sessionStorage` (закрыл вкладку — вышел). 401 → экран входа, 403 → «Нет доступа».

## Раздача (nginx)

SPA: все неизвестные пути — на `index.html`.

```nginx
server {
    server_name admin.zapusk.io;
    root /usr/share/nginx/admin;
    location /api/ { proxy_pass http://rocket-api:8089/v1/; }
    location / { try_files $uri $uri/ /index.html; }
    add_header X-Frame-Options DENY;
    add_header X-Robots-Tag "noindex, nofollow";
}
```

## Проверки на мок-API (Playwright, python)

```bash
npm run build:admin
npx vite preview -c admin/vite.config.ts --port 4174 &
python3 admin/e2e/screenshots.py /path/to/out   # сценарии + скриншоты
```

Моки — `admin/e2e/mock_api.py` (вход: пароль `secret`, код `123456`; почта, начинающаяся с `new`, — первичная настройка 2FA).
