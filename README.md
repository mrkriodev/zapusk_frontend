# Zapusk

## Сборка и SEO

- `npm run build` — сборка сайта: `tsc` → `vite build` → `scripts/sitemap.mjs` (dist/sitemap.xml) → `scripts/prerender.mjs` (готовый HTML публичных страниц, `spa.html`, `404.html`).
- `npm run build:spa` — то же без пререндера (быстро, для локальной проверки). Либо `PRERENDER=0 npm run build`.
- Список публичных страниц, их `title` и `description` — `src/seo/pages.json`; компонент мета-тегов — `src/seo/Seo.tsx`.
- Маршрутизация в nginx (`nginx.conf`): пререндеренные страницы по путям, приватные маршруты и `/modelplace/:id` — `spa.html`, остальное — `404.html` с кодом 404.
- Переменные сборки: `VITE_YM_ID` (Яндекс Метрика), `VITE_YANDEX_VERIFICATION`, `VITE_GOOGLE_SITE_VERIFICATION` — см. `.env.example`.
