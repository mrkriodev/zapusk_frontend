# Laboratory regression checks

- **Existing Lab landing:** open `/`. See the existing page heading and either «Новый объект» if there are no conversations, or the product catalog and composer with a selected conversation. Select an available product and verify the composer unlocks. Cancel the create dialog or switch to another existing conversation without saving anything.
- **Navigation:** open «Моделплейс» and return to «Лаборатория» using the sidebar. On a phone, open the side panel first. Existing language/account/idea controls remain visible.
- **New local reader:** on `test.zapusk.io` only, open «Локальный файл» without replacing the current chat. Confirm the HTTP warning, open synthesized local CAD and PDF fixtures, and verify limits, error states, the manual reset, and closing with Escape. Check that parsing generates no file-related network requests or storage entries. Verify the control is absent on `zapusk.io` and hostname look-alikes.

## Repeatable browser test

1. Run `npm ci && VITE_ENABLE_KOMPAS_LAB=1 npm run build`. Serve `dist/` on `127.0.0.1:4211` with an SPA fallback, e.g. `npx serve -s dist -l tcp://127.0.0.1:4211`.
2. With Playwright and its Chromium installed outside the application, run `PLAYWRIGHT_MODULE=/absolute/path/to/node_modules/playwright node scripts/test-local-documents.mjs`. If needed supply `CHROMIUM_PATH` for an existing browser binary. Set `KOMPAS_SCREENSHOTS` to capture screenshots outside the build directory.
3. The browser maps the exact test, production and look-alike hostnames to the local listener, with the existing API mocked and other network blocked. Synthetic CAD and PDF are generated in memory; no fixture documents are written or checked in.
