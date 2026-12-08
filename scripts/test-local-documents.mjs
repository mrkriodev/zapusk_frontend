import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'

// Use a separately installed Playwright to avoid shipping browser tooling with the app.
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const port = process.env.KOMPAS_TEST_PORT || '4211'
const testBase = `http://test.zapusk.io:${port}`
const now = '2026-01-01T00:00:00Z'
const conversation = (id, title) => ({ id, title, user_id: 'mock', current_version: null, created_at: now, updated_at: now, message_count: 0 })
const chats = [conversation('one', 'Учебный проект'), conversation('two', 'Второй проект')]
const privacyMarker = 'LocalOnlyMarker7613'
const fixtureTitle = 'Учебная коробка'
const png = process.env.KOMPAS_SCREENSHOTS
if (png) await mkdir(png, { recursive: true })

function packed(value) {
  const length = Buffer.alloc(4)
  length.writeUInt32LE(value.length)
  return Buffer.concat([length, Buffer.from(value, 'utf16le')])
}

function cell(id, value) {
  const meta = Buffer.alloc(25)
  meta.writeUInt16LE(id, 12)
  meta[16] = 1
  meta[17] = 1
  return Buffer.concat([meta, packed(value)])
}

// Synthetic KF container exercising stage-2 title-block and dimension recognition.
function makeCad() {
  return Buffer.concat([
    Buffer.from([0x4b, 0x46, 0x21]), Buffer.alloc(16), packed('C:\\local\\graphic.lyt'),
    cell(1, fixtureTitle), cell(2, 'EDU-01'), cell(6, '1:1'), cell(7, '1'),
    packed('Чертеж констр. Первый лист. ГОСТ 2.104-2006.'),
    Buffer.from([0, 0x80, 0x3f, 0, 2, 0, 0, 1]), packed('16H7/h6'),
  ])
}

function makePdf() {
  let doc = '%PDF-1.7\n'
  const offsets = [0]
  for (const [i, body] of [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R >>',
    '<< /Length 0 >>\nstream\nendstream',
  ].entries()) {
    offsets.push(doc.length)
    doc += `${i + 1} 0 obj\n${body}\nendobj\n`
  }
  const xref = doc.length
  doc += 'xref\n0 5\n0000000000 65535 f \n'
  for (const offset of offsets.slice(1)) doc += `${String(offset).padStart(10, '0')} 00000 n \n`
  doc += `trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(doc)
}

function upload(input, name, buffer) {
  return input.setInputFiles({ name, mimeType: 'application/octet-stream', buffer })
}

const browser = await chromium.launch({
  headless: true,
  channel: 'chromium',
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--no-proxy-server', '--host-resolver-rules=MAP test.zapusk.io 127.0.0.1, MAP zapusk.io 127.0.0.1, MAP test.zapusk.io.invalid 127.0.0.1'],
})

async function setup(options = {}) {
  const context = await browser.newContext({ serviceWorkers: 'block', ...options })
  const requests = []
  context.on('request', request => requests.push({
    url: request.url(), method: request.method(), body: request.postData(),
  }))
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.pathname.startsWith('/api/')) {
      let json = { items: [], total: 0 }
      if (url.pathname === '/api/conversations') json = { items: chats, total: chats.length }
      if (url.pathname === '/api/capabilities') json = { products: [{ id: 'classroom-box', label: fixtureTitle, fields: [] }] }
      const current = chats.find(chat => url.pathname === `/api/conversations/${chat.id}`)
      if (current) json = { ...current, messages: [], current_cad: null, dialog_state: null }
      return route.fulfill({ json, headers: { 'Access-Control-Allow-Origin': '*' } })
    }
    if (url.port === port && ['test.zapusk.io', 'test.zapusk.io.invalid', 'zapusk.io'].includes(url.hostname)) return route.continue()
    // The existing application asks Google Fonts on startup; don't use the network in QA.
    return route.fulfill({ status: 200, body: '' })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(8_000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto(testBase)
  return { context, page, requests, errors }
}

function assertPrivate(requests) {
  for (const item of requests) {
    assert.equal(item.method, 'GET', `File interaction made a non-GET request: ${item.url}`)
    assert.equal(item.body, null)
    const url = new URL(item.url)
    assert.equal(url.origin, testBase, `Unexpected origin: ${url.origin}`)
    assert.equal(url.search, '', `Runtime request unexpectedly has query parameters: ${url.href}`)
    assert.ok(
      /^\/assets\/(?:kompasCad|localPdf)\.worker-[\w-]+\.js$/.test(url.pathname)
       || /^\/vendor\/pyodide\/(?:pyodide(?:\.asm)?\.js|pyodide\.asm\.wasm|pyodide-lock\.json|python_stdlib\.zip)$/.test(url.pathname),
      `Unexpected file-interaction request: ${url.pathname}`,
    )
    assert.ok(!item.url.includes(privacyMarker))
  }
}

try {
  const { page, context, requests, errors } = await setup({ viewport: { width: 1440, height: 900 } })
  await page.getByRole('heading', { name: 'Что будем создавать?' }).waitFor()
  await page.getByRole('button', { name: fixtureTitle }).click()
  const composer = page.getByRole('textbox', { name: 'Описание детали' })
  await composer.fill('Текст остаётся в существующем чате')
  const opener = page.getByRole('button', { name: 'Локальный файл' })
  assert.equal(requests.filter(item => /worker-|\/vendor\/pyodide\//.test(item.url)).length, 0, 'Runtime must not load before selecting a file')
  await opener.click()
  const dialog = page.getByRole('dialog', { name: 'Локальное чтение файлов' })
  await dialog.getByText('Только открытые или учебные файлы: тестовый сайт работает по HTTP.').waitFor()
  const cad = dialog.getByRole('region', { name: 'Документ КОМПАС' })
  const pdf = dialog.getByRole('region', { name: 'PDF-эталон' })
  const cadInput = cad.locator('input[type=file]')
  const pdfInput = pdf.locator('input[type=file]')
  await page.waitForLoadState('networkidle')
  requests.length = 0
  const stored = await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]))

  await upload(pdfInput, `Учебная коробка ${privacyMarker}.pdf`, makePdf())
  await pdf.getByText('Базовые признаки PDF найдены').waitFor()
  await pdf.getByText('Таблица xref').waitFor()
  assert.ok(requests.some(item => item.url.includes('/assets/localPdf.worker-')))
  assertPrivate(requests)
  console.log('PASS: independent local PDF marker check and request isolation')
  requests.length = 0

  await upload(cadInput, `Учебная коробка ${privacyMarker}.cdw`, makeCad())
  await cad.getByText('Контейнер КОМПАС прочитан').waitFor({ timeout: 20_000 }).catch(async error => {
    console.error('CAD slot:', await cad.innerText(), 'Requests:', requests, 'Browser errors:', errors)
    throw error
  })
  await cad.getByText(fixtureTitle, { exact: true }).waitFor()
  await cad.getByText('Размерные записи (1)').click()
  await cad.getByText('16H7/h6', { exact: true }).waitFor()
  assert.ok(requests.some(item => item.url.includes('/vendor/pyodide/pyodide.asm.wasm')), 'The real local WASM runtime was not observed')
  assertPrivate(requests)

  await pdf.getByText('Базовые признаки PDF найдены').waitFor()
  assert.equal(await dialog.locator('iframe, object, embed').count(), 0)
  assert.equal(await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)])), stored)
  if (png) await page.screenshot({ path: resolve(png, 'kompas-local-desktop-light-ru.png') })

  requests.length = 0
  await upload(cadInput, `${privacyMarker}.txt`, Buffer.from('not CAD'))
  await cad.getByRole('alert').getByText('Расширение файла не подходит для этого поля.').waitFor()
  await upload(cadInput, `${privacyMarker}.cdw`, Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]))
  await cad.getByRole('alert').getByText('Структура файла повреждена или не распознана.').waitFor({ timeout: 20_000 })
  await upload(cadInput, `${privacyMarker}.frw`, makeCad())
  await cad.getByText('Для FRW проверяется только контейнер. Содержимое фрагмента не читается.').waitFor({ timeout: 20_000 })
  assert.equal(await cad.getByText(fixtureTitle, { exact: true }).count(), 0)
  await upload(cadInput, `${privacyMarker}.spw`, makeCad())
  await cad.getByText(fixtureTitle, { exact: true }).waitFor({ timeout: 20_000 })
  await upload(pdfInput, `${privacyMarker}.pdf`, Buffer.from('%PDF-3.1\n'))
  await pdf.getByRole('alert').getByText('Эта версия или структура файла не поддерживается.').waitFor()
  await upload(pdfInput, `${privacyMarker}.pdf`, Buffer.from('%PDF-1.7\ntruncated'))
  await pdf.getByRole('alert').getByText('Структура файла повреждена или не распознана.').waitFor()
  await upload(cadInput, `${privacyMarker}.cdw`, Buffer.from('not a KOMPAS container'))
  await cad.getByRole('alert').getByText('Эта версия или структура файла не поддерживается.').waitFor({ timeout: 20_000 })
  if (png) await page.screenshot({ path: resolve(png, 'kompas-local-errors-ru.png') })
  await upload(cadInput, `${privacyMarker}.cdw`, Buffer.alloc(8 * 1024 * 1024 + 1))
  await cad.getByRole('alert').getByText('Превышен допустимый размер файла или лимит распаковки.').waitFor()
  await cad.getByRole('button', { name: 'Сбросить файл' }).click()
  assert.equal(await cad.getByTestId('local-doc-filename').count(), 0)
  assertPrivate(requests)

  await page.keyboard.press('Escape')
  assert.ok(!(await dialog.isVisible()))
  assert.ok(await opener.evaluate(node => node === document.activeElement))
  assert.equal(await composer.inputValue(), 'Текст остаётся в существующем чате')
  await opener.click()
  assert.equal(await dialog.getByTestId('local-doc-filename').count(), 0, 'Closing a dialog clears both slots')

  // Create a deterministic pending worker so real clicks verify cancellation and timeout.
  await context.route('**/assets/localPdf.worker-*.js', route => route.fulfill({ contentType: 'text/javascript', body: 'self.onmessage = () => {}' }))
  const [pending] = await Promise.all([page.waitForEvent('worker'), upload(pdfInput, `${privacyMarker}.pdf`, makePdf())])
  const finished = pending.waitForEvent('close')
  await pdf.getByRole('button', { name: 'Остановить чтение' }).click()
  await finished
  assert.equal(await pdf.getByTestId('local-doc-filename').count(), 0)
  await upload(pdfInput, `${privacyMarker}.pdf`, makePdf())
  await pdf.getByRole('alert').getByText('Чтение остановлено: превышен лимит времени.').waitFor()
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Новый объект' }).first().click()
  await page.getByRole('dialog', { name: 'Новый объект' }).getByRole('button', { name: 'Отмена' }).click()
  await page.getByText('Второй проект', { exact: true }).first().click()
  await page.locator('header').getByText('Второй проект', { exact: true }).waitFor()
  await page.getByRole('link', { name: 'Моделплейс' }).first().click()
  await page.waitForURL('**/modelplace')
  await opener.waitFor({ state: 'detached' })
  await page.getByRole('link', { name: 'Лаборатория' }).first().click()
  await opener.waitFor()
  for (const hostname of ['zapusk.io', 'test.zapusk.io.invalid']) {
    await page.goto(`http://${hostname}:${port}`)
    await page.getByRole('heading', { name: 'Генеративное проектирование сложных систем' }).waitFor()
    assert.equal(await opener.count(), 0)
  }
  assert.deepEqual(errors, [], 'Browser emitted errors')
  await context.close()

  const mobile = await setup({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })
  await mobile.page.getByRole('button', { name: 'Открыть панель' }).click()
  await mobile.page.getByRole('link', { name: /Профиль/ }).click()
  await mobile.page.getByRole('button', { name: 'Открыть панель' }).click()
  await mobile.page.getByRole('link', { name: 'Настройки' }).click()
  await mobile.page.getByRole('button', { name: 'Тема: светлая. Переключить на тёмную' }).click()
  await mobile.page.goto(testBase)
  await mobile.page.getByRole('banner').getByRole('button', { name: /Язык интерфейса/ }).click()
  await mobile.page.getByRole('button', { name: 'Local file' }).click()
  await mobile.page.getByRole('dialog', { name: 'Read local files' }).getByText('Public or educational files only: this test site uses HTTP.').waitFor()
  await mobile.page.keyboard.press('Escape')
  await mobile.page.getByRole('banner').getByRole('button', { name: /Interface language/ }).click()
  await mobile.page.getByRole('button', { name: '本地文件' }).click()
  const mobileDialog = mobile.page.getByRole('dialog', { name: '读取本地文件' })
  await mobileDialog.getByText('仅限公开或教学文件：测试站点使用 HTTP。').waitFor()
  assert.equal(await mobile.page.locator('html').getAttribute('data-theme'), 'dark')
  assert.ok(await mobileDialog.evaluate(node => {
    const bounds = node.getBoundingClientRect()
    return bounds.left >= 0 && bounds.right <= innerWidth && node.scrollWidth <= node.clientWidth
  }), 'Mobile dialog horizontally overflows')
  if (png) await mobile.page.screenshot({ path: resolve(png, 'kompas-local-mobile-dark-zh.png') })
  assert.deepEqual(mobile.errors, [])
  await mobile.context.close()
  console.log('PASS: standalone CAD/PDF, FRW, errors and limits, cancellation/timeout, local network/privacy, existing Lab and navigation, exact host gate, RU/EN/ZH, mobile')
} finally {
  await browser.close()
}
