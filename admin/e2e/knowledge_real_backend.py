"""Ядро знаний (T43): админка и сайт против настоящего локального стенда бэкенда.

Запуск (бэкенд — ветка feature/knowledge-admin):
  ROCKET_DATABASE_URL=postgresql+asyncpg://rocket:rocket_dev@localhost/rocket_admin_e2e \\
  ROCKET_ADMIN_EMAILS=root-e2e@zapusk.io KNOWLEDGE_SLOW_MS=300 \\
  python scripts/knowledge_dev_stand.py --port 8089
  VITE_API_URL=/api npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4194
  VITE_API_URL=http://localhost:8089/v1 npx vite build --outDir /tmp/site_knowledge_real_dist
  npx vite preview --outDir /tmp/site_knowledge_real_dist --port 4195
  python3 admin/e2e/knowledge_real_backend.py [OUT_DIR]
  python3 e2e/site_knowledge_real.py [OUT_DIR]          # сайт /statistics, после админки
"""
import io
import json
import re
import sys
import time
import uuid
from pathlib import Path

import pymupdf as fitz
import openpyxl
import requests
from docx import Document
from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from knowledge_real_auth import API, PASSWORD, call, register, root_auth, totp_login  # noqa: E402
from ideas2_screens_helpers import ARGS, no_clip  # noqa: E402

ADMIN = "http://localhost:4194"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/home/user/workspace/dev-manager/drafts/knowledge/real")
OUT.mkdir(parents=True, exist_ok=True)
FILES = Path("/tmp/knowledge_real_files")
FILES.mkdir(exist_ok=True)
RUN = uuid.uuid4().hex[:6]

PARA = ("Regenerative cooling channel design for liquid rocket engine chambers. Heat transfer coefficient "
        "in the cooling channel depends on coolant velocity, wall roughness after SLM printing and the "
        "hydraulic diameter. Pressure loss along the channel is estimated by the Darcy-Weisbach equation. ")


def make_pdf(name, pages=24, pad_mb=0):
    doc = fitz.open()
    for i in range(pages):
        pg = doc.new_page()
        pg.insert_textbox(fitz.Rect(56, 56, 540, 790), f"Section {i + 1}. " + PARA * 6, fontsize=10)
    if pad_mb:  # «вес» для заметной отправки: встроенный несжимаемый файл
        import os
        doc.embfile_add("noise.bin", os.urandom(pad_mb * 1024 * 1024))
    p = FILES / name
    doc.save(str(p))
    return p


def make_docx(name):
    d = Document()
    d.add_heading("Hoop stress in thin pressure vessels", 1)
    for i in range(30):
        d.add_paragraph(f"{i + 1}. Pressure vessel hoop stress equals p·r/t; Lame equations for a thick cylinder. " * 4)
    p = FILES / name
    d.save(str(p))
    return p


def make_xlsx(name):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["Material", "Density", "Young modulus", "Note"])
    for i in range(120):
        ws.append([f"Alloy {i}", 7800 + i, 200 + i % 9, "combustion chamber temperature limit for the alloy"])
    p = FILES / name
    wb.save(str(p))
    return p


def broken_pdf(name):
    p = FILES / name
    p.write_bytes(b"%PDF-1.7\n" + name.encode() + b"\x00garbage" * 4000)  # имя — чтобы не совпал хеш
    return p


def api_upload(token, path, **fields):
    data = {"rights_basis": "open_license", "visibility": "public", "language": "en"} | fields
    with open(path, "rb") as fh:
        r = requests.post(API + "/admin/knowledge/sources", headers={"Authorization": f"Bearer {token}"},
                          data=data, files={"file": (path.name, fh)}, timeout=60)
    assert r.status_code == 202, (r.status_code, r.text)
    return r.json()


def wait_job(token, job_id, timeout=180):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        j = call("GET", f"/admin/knowledge/jobs/{job_id}", token=token)
        if j["status"] in ("done", "failed", "cancelled"):
            return j
        time.sleep(1)
    raise AssertionError(f"задание {job_id} не завершилось")


def shot(page, name, full=True):
    page.mouse.move(2, 2)
    page.wait_for_timeout(500)
    if full:
        page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
        page.wait_for_timeout(150)
    no_clip(page)
    page.screenshot(path=str(OUT / (name + ".png")), full_page=full)
    print("saved", OUT / (name + ".png"))


def admin_page(browser, token, me):
    ctx = browser.new_context(viewport={"width": 1440, "height": 950}, locale="ru-RU", timezone_id="Europe/Moscow")
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token',%s);sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % (json.dumps(token), json.dumps(me, ensure_ascii=False)))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    return page, errors


def fill_form(page, path, title, rights="Открытая лицензия", domain="Гидравлика", probes=True):
    page.get_by_label("Файл источника").set_input_files(str(path))
    page.get_by_label("Название *").fill(title)
    page.get_by_label("Основание прав *").select_option(label=rights)
    page.get_by_label("Ссылка на лицензию").fill("https://creativecommons.org/licenses/by/4.0/")
    page.get_by_label("Авторы").fill("Кузнецов В. А.")
    page.get_by_label("Год").fill("2025")
    page.get_by_label("Домен").select_option(label=domain)
    if probes:
        page.get_by_label("Контрольные запросы · 0 из 10").fill("regenerative cooling channel\nheat transfer coefficient cooling channel")


ROOT_TOKEN = root_auth()
ME = call("GET", "/admin/me", token=ROOT_TOKEN)

# Тренер ядра знаний: обычный аккаунт + роль knowledge_trainer.
TRAINER_EMAIL = f"trainer-{RUN}@zapusk.io"
register(TRAINER_EMAIL, "Анна Тренер")
member = call("POST", "/admin/members", {"email": TRAINER_EMAIL, "roles": ["knowledge_trainer"]}, token=ROOT_TOKEN)
assert member["roles"] == ["knowledge_trainer"], member
TRAINER_TOKEN = totp_login(TRAINER_EMAIL)
TRAINER_ME = call("GET", "/admin/me", token=TRAINER_TOKEN)
r = requests.post(API + "/admin/knowledge/inventory", headers={"Authorization": f"Bearer {TRAINER_TOKEN}"}, json={}, timeout=10)
assert r.status_code == 403, ("тренеру инвентаризация недоступна", r.status_code, r.text)

# Фон: пара источников через API (DOCX и XLSX) от тренера, чтобы список был не пустым.
seed = [
    api_upload(TRAINER_TOKEN, make_docx(f"pressure_vessels_{RUN}.docx"), title=f"Aircraft Structures: сосуды давления {RUN}", domain="structural"),
    api_upload(TRAINER_TOKEN, make_xlsx(f"alloys_{RUN}.xlsx"), title=f"Combustion: свойства сплавов {RUN}", domain="thermodynamics", visibility="internal"),
]
for s in seed:
    j = wait_job(TRAINER_TOKEN, s["job"]["id"])
    assert j["status"] == "done", j

with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    page, errors = admin_page(browser, ROOT_TOKEN, ME)

    # ── загрузка с прогрессом: середина отправки (троттлинг сети) и эмбеддинги ──
    big = make_pdf(f"cooling_handbook_{RUN}.pdf", pages=40, pad_mb=6)
    page.goto(ADMIN + "/knowledge/upload")
    fill_form(page, big, f"Cooling Handbook: каналы охлаждения {RUN}")
    cdp = page.context.new_cdp_session(page)
    cdp.send("Network.enable")
    cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": 0, "downloadThroughput": -1, "uploadThroughput": 350 * 1024})
    page.get_by_role("button", name="Загрузить в ядро").click()
    page.wait_for_function("""() => { const b = document.querySelector('[aria-label="Отправка файла"]'); return b && +b.getAttribute('aria-valuenow') >= 35; }""", timeout=60000)
    shot(page, "r03_upload_sending")
    cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": 0, "downloadThroughput": -1, "uploadThroughput": -1})
    expect(page.get_by_text(re.compile(r"\d+ из \d+ пакет"))).to_be_visible(timeout=90000)
    shot(page, "r04_upload_embed")
    expect(page.get_by_text("Источник добавлен в ядро")).to_be_visible(timeout=240000)
    shot(page, "r05_upload_done")
    m = re.search(r"/knowledge/sources/([\w-]+)", page.get_by_role("link", name="Карточка источника").first.get_attribute("href") or "")
    big_id = m.group(1) if m else None

    # ── ошибка разбора и «Повторить» ─────────────────────────────────────────
    page.get_by_role("button", name="Добавить ещё источник").click()
    fill_form(page, broken_pdf(f"broken_scan_{RUN}.pdf"), f"Повреждённый PDF {RUN}", rights="Собственный материал", probes=False)
    page.get_by_role("button", name="Загрузить в ядро").click()
    expect(page.get_by_text(re.compile("Обработка остановилась на стадии"))).to_be_visible(timeout=90000)
    expect(page.get_by_role("button", name="Повторить")).to_be_visible()
    shot(page, "r06_upload_failed_retry")
    page.get_by_role("button", name="Повторить").click()
    expect(page.get_by_text("попытка 2")).to_be_visible(timeout=15000)
    expect(page.get_by_text(re.compile("Обработка остановилась на стадии"))).to_be_visible(timeout=90000)

    # ── список, карточка «Влияние», задания, качество, мониторинг ───────────
    page.goto(ADMIN + "/knowledge/sources")
    expect(page.locator("tbody tr").first).to_be_visible()
    expect(page.locator("tbody")).to_contain_text(RUN)
    shot(page, "r02_sources_list")
    assert big_id, "нет ссылки на карточку"
    page.goto(ADMIN + f"/knowledge/sources/{big_id}?tab=impact")
    expect(page.get_by_text("Новизна", exact=False).first).to_be_visible(timeout=15000)
    shot(page, "r07_card_impact")
    page.goto(ADMIN + f"/knowledge/sources/{big_id}")
    shot(page, "r08_card_overview")
    page.goto(ADMIN + "/knowledge/jobs")
    expect(page.locator("tbody tr").first).to_be_visible()
    shot(page, "r09_jobs")
    page.goto(ADMIN + "/knowledge/quality")
    shot(page, "r10_quality")
    page.goto(ADMIN + "/knowledge")
    expect(page.get_by_role("heading", name="Ядро знаний", exact=True)).to_be_visible()
    page.wait_for_timeout(1500)
    shot(page, "r01_monitor")

    # ── роли ─────────────────────────────────────────────────────────────────
    page.goto(ADMIN + "/members")
    expect(page.get_by_text(TRAINER_EMAIL)).to_be_visible()
    shot(page, "r11_roles_members")
    assert not errors, errors

    # Тренер: свой источник можно отключить, у чужого (root) нет «Изменить».
    tr, terr = admin_page(browser, TRAINER_TOKEN, TRAINER_ME)
    tr.goto(ADMIN + "/knowledge/sources")
    expect(tr.locator("tbody")).to_contain_text(RUN)
    shot(tr, "r12_trainer_sources")
    tr.goto(ADMIN + f"/knowledge/sources/{big_id}")
    expect(tr.get_by_role("heading", name=re.compile("Cooling Handbook"))).to_be_visible()
    expect(tr.get_by_role("button", name="Изменить")).to_have_count(0)
    tr.goto(ADMIN + f"/knowledge/sources/{seed[0]['source']['id']}")
    expect(tr.get_by_role("button", name="Отключить")).to_be_visible()
    tr.goto(ADMIN + "/knowledge/quality")
    expect(tr.get_by_role("button", name="Инвентаризация")).to_have_count(0)
    assert not terr, terr

    browser.close()
print("OK — ядро знаний, настоящий стенд")
