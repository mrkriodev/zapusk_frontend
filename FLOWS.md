# Laboratory regression checks

Since 2026-12-07 `/` is the public landing page and the Lab lives at `/lab` (see `docs/tz/routing-landing.md`).

- **Landing:** open `/` as a guest and as a signed-in user. One H1, the first screen is text plus a generated quarter-section Inconel 718 rocket-engine image (AVIF/WebP, eager, fetchpriority=high; below 1024 px a crop of the head and chamber), no interface screenshots, no «Тарифы» block and no final call-to-action block, «Попробовать бесплатно» for guests and «Перейти в Лабораторию» after sign-in. Type a part description and press the button: a guest gets the registration dialog and, after signing in, lands on `/lab` with the text in the composer; a signed-in user goes straight to `/lab` with the text. In «Производителям» an empty form, a bad e-mail and a missing consent show errors; a filled form leads (after sign-in) to `/factory/join` with the company, e-mail and technology prefilled. Nothing is sent to the server before the application is saved.
- **Redirects:** `/?conversation=<id>&version=<n>#x` opens `/lab` with the same query and hash; `/?lang=en` and `/?utm_source=…` stay on the landing. A guest on `/lab` stays in the Lab (no redirect to `/`).
- **Existing Lab:** open `/lab`. See the existing page heading and either «Новый объект» if there are no conversations, or the product catalog and composer with a selected conversation. Select an available product and verify the composer unlocks. Cancel the create dialog or switch to another existing conversation without saving anything.
- **Navigation:** open «Моделплейс» and return to «Лаборатория» (`/lab`) using the sidebar; the logo leads to the landing `/`. On a phone, open the side panel first. Existing language/account/idea controls remain visible.
- **New local reader:** on `test.zapusk.io` only, open «Локальный файл» without replacing the current chat. Confirm the HTTP warning, open synthesized local CAD and PDF fixtures, and verify limits, error states, the manual reset, and closing with Escape. Check that parsing generates no file-related network requests or storage entries. Verify the control is absent on `zapusk.io` and hostname look-alikes.

## Repeatable browser test

1. Run `npm ci && VITE_ENABLE_KOMPAS_LAB=1 npm run build`. Serve `dist/` on `127.0.0.1:4211` with an SPA fallback, e.g. `npx serve -s dist -l tcp://127.0.0.1:4211`.
2. With Playwright and its Chromium installed outside the application, run `PLAYWRIGHT_MODULE=/absolute/path/to/node_modules/playwright node scripts/test-local-documents.mjs`. If needed supply `CHROMIUM_PATH` for an existing browser binary. Set `KOMPAS_SCREENSHOTS` to capture screenshots outside the build directory.
3. The browser maps the exact test, production and look-alike hostnames to the local listener, with the existing API mocked and other network blocked. Synthetic CAD and PDF are generated in memory; no fixture documents are written or checked in.
