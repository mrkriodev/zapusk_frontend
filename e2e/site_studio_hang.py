"""Долгие ответы и сбои в окне просмотра и на карточке объекта.

    npm run build && npx vite preview --port 4173 --strictPort &
    BASE=http://localhost:4173 python3 e2e/site_studio_hang.py [OUT_DIR]

1. «Свойства»: GET /materials не отвечает — по пределу ожидания вместо бесконечного «Загружаем справочник…»
   причина, своя плотность и «Повторить»; повтор с ответом показывает справочник и массу.
2. Миниатюра: разовый сбой облегчённой сетки (500) — повтор строит картинку; постоянный сбой — «Превью недоступно»
   вместо пустого куба.
3. Миниатюра: медленная, но идущая загрузка дольше предела по отсутствию хода (STALL_MS в src/viewer/stlSource.ts)
   не прерывается — картинка появляется; зависшая (после первого куска ни байта) обрывается, после двух повторов —
   «Превью недоступно»; одновременно качаются не больше двух сеток. Сетку отдаёт локальный HTTPS-сервер
   (route.continue_ на него; сертификат на время теста — openssl).
"""
import http.server
import os
import re
import select
import socketserver
import shutil
import ssl
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import SiteMock  # noqa: E402
from site_studio import ARGS, BASE, STL, TITLE, VIEWPORTS, new_page, open_viewer, shot  # noqa: E402

STALL_S = 20  # src/viewer/stlSource.ts STALL_MS
SLOW_S = STALL_S + 6  # загрузка идёт дольше предела, но байты приходят каждую секунду


def hang_checks(browser):
    """Справочник не отвечает — предел ожидания с причиной и «Повторить»; разовый сбой миниатюры — повтор, постоянный — заглушка"""
    page, mock, errors = new_page(browser, "desktop", "light")
    held = []
    hold = {"on": True}

    def materials(route):
        if hold["on"]:
            held.append(route)  # без ответа: запрос висит, пока не сработает предел ожидания
        else:
            route.fallback()
    page.route(re.compile(r"^https://zapusk\.io/api/materials.*"), materials)
    dialog = open_viewer(page)
    dialog.locator("[data-studio-tool='props']").click()
    panel = dialog.locator("[data-studio-panel='props']")
    expect(panel).to_contain_text("Загружаем справочник материалов")
    expect(panel.locator("[data-props-materials-error]")).to_have_text("Справочник материалов не ответил за 15 с.", timeout=25000)
    expect(panel).not_to_contain_text("Загружаем справочник материалов")
    assert held, "запрос /materials не ушёл"
    shot(page, "props-materials-timeout-desktop-light")
    hold["on"] = False
    panel.get_by_role("button", name="Повторить").click()
    expect(panel.locator("[data-props-material]")).to_be_visible(timeout=10000)
    expect(panel.get_by_role("alert")).to_have_count(0)
    expect(panel.locator("[data-props-value='mass']")).not_to_have_text("—")
    page.context.close()

    # Миниатюра: первый ответ облегчённой сетки — 500, повтор через 2 с строит картинку
    page, mock, errors = new_page(browser, "desktop", "light")
    fails = {"n": 0}

    def flaky(route):
        if fails["n"] == 0:
            fails["n"] += 1
            return route.fulfill(status=500, body="")
        route.fallback()
    page.route(re.compile(r"^https://zapusk\.io/api/conversations/[^/]+/cad/\d+/preview-mesh.*"), flaky)
    page.goto(BASE + "/profile")
    thumb = page.get_by_role("button", name=f"Просмотр 3D модели «{TITLE}»").locator("[data-thumb]")
    expect(thumb).to_have_attribute("data-thumb", "ready", timeout=30000)
    assert fails["n"] == 1
    page.context.close()

    # Постоянный сбой: после повторов — «Превью недоступно», а не пустой куб
    page, mock, errors = new_page(browser, "phone", "dark")
    page.route(re.compile(r"^https://zapusk\.io/api/conversations/[^/]+/cad/\d+/(preview-mesh|download).*"),
               lambda route: route.fulfill(status=500, body=""))
    page.goto(BASE + "/profile")
    thumb = page.get_by_role("button", name=f"Просмотр 3D модели «{TITLE}»").locator("[data-thumb]")
    expect(thumb).to_have_attribute("data-thumb", "failed", timeout=30000)
    expect(thumb.get_by_role("img", name="Превью недоступно")).to_be_visible()
    shot(page, "thumb-failed-phone-dark")
    page.context.close()
    print("ok hang: materials timeout + retry, thumbnail retry + stub")



class SlowMesh:
    """HTTPS-сервер: отдаёт STL по частям за SLOW_S секунд и считает одновременные загрузки"""

    def __init__(self, data):
        self.data = data
        self.lock = threading.Lock()
        self.active = 0
        self.peak = 0
        self.done = []  # длительности завершённых загрузок
        self.stalled = 0  # запросы, на которых сервер замолкает после первого куска
        tmp = tempfile.mkdtemp()
        cert, key = os.path.join(tmp, "c.pem"), os.path.join(tmp, "k.pem")
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert,
                        "-days", "1", "-subj", "/CN=localhost"], check=True, capture_output=True)
        owner = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def cors(self):
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Access-Control-Allow-Headers", "*")

            def do_OPTIONS(self):
                self.send_response(204)
                self.cors()
                self.end_headers()

            def do_GET(self):
                with owner.lock:
                    owner.active += 1
                    owner.peak = max(owner.peak, owner.active)
                start = time.time()
                try:
                    self.send_response(200)
                    self.cors()
                    self.send_header("Content-Type", "model/stl")
                    self.send_header("Content-Length", str(len(owner.data)))
                    self.end_headers()
                    parts = SLOW_S
                    step = -(-len(owner.data) // parts)
                    if "stall" in self.path:
                        # настоящее зависание: первый кусок и дальше ни байта, пока браузер не оборвёт соединение
                        with owner.lock:
                            owner.stalled += 1
                        self.wfile.write(owner.data[:step])
                        self.wfile.flush()
                        # ждём, пока браузер оборвёт соединение (EOF), чтобы счётчик одновременных загрузок был честным
                        end = time.time() + STALL_S * 6
                        while time.time() < end:
                            ready, _, _ = select.select([self.connection], [], [], 0.5)
                            if ready:
                                try:
                                    if not self.connection.recv(1):
                                        break
                                except (OSError, ssl.SSLError):
                                    break
                        return
                    for k in range(parts):
                        self.wfile.write(owner.data[k * step:(k + 1) * step])
                        self.wfile.flush()
                        if k < parts - 1:
                            time.sleep(1)
                    owner.done.append(time.time() - start)
                except (BrokenPipeError, ConnectionResetError):
                    pass
                finally:
                    with owner.lock:
                        owner.active -= 1

        class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
            daemon_threads = True

        self.server = Server(("127.0.0.1", 0), Handler)
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(cert, key)
        self.server.socket = ctx.wrap_socket(self.server.socket, server_side=True)
        shutil.rmtree(tmp, ignore_errors=True)  # сертификат уже загружен в контекст
        self.url = f"https://127.0.0.1:{self.server.server_address[1]}/mesh.stl"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()


def slow_checks(browser):
    """Медленная, но идущая загрузка дольше предела — картинка; зависшая (ни байта STALL_S) — обрыв, повторы и
    «Превью недоступно»; одновременно не больше двух загрузок"""
    slow = SlowMesh(Path(STL).read_bytes())
    ctx = browser.new_context(viewport=VIEWPORTS["desktop"], device_scale_factor=1, ignore_https_errors=True)
    ctx.add_init_script("localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.authToken','site-token');"
                        "localStorage.setItem('zapusk.theme','light');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    SiteMock(stl_path=STL).install(page)

    def mesh(route):
        stall = "/conversations/c-nozzle/" in route.request.url
        route.continue_(url=slow.url + ("?stall" if stall else ""))
    page.route(re.compile(r"^https://zapusk\.io/api/conversations/[^/]+/cad/\d+/(preview-mesh|download).*"), mesh)
    page.goto(BASE + "/profile")
    thumbs = page.locator("[data-thumb]")
    expect(thumbs.first).to_be_visible()
    assert thumbs.count() >= 3, thumbs.count()  # иначе очередь не проверить
    thumb = page.get_by_role("button", name=f"Просмотр 3D модели «{TITLE}»").locator("[data-thumb]")
    expect(thumb).to_have_attribute("data-thumb", "ready", timeout=(SLOW_S + STALL_S) * 1000 * 2)
    assert slow.done and max(slow.done) > STALL_S, slow.done
    # зависшая: первая попытка и два повтора, каждая обрывается через STALL_S без байтов, потом заглушка
    stuck = page.get_by_role("button", name="Просмотр 3D модели «Сопло Лаваля 1:8»").locator("[data-thumb]")
    expect(stuck).to_have_attribute("data-thumb", "failed", timeout=(STALL_S * 3 + 8 + 30) * 1000)
    expect(stuck.get_by_role("img", name="Превью недоступно")).to_be_visible()
    assert slow.stalled == 3, slow.stalled
    expect(page.locator("[data-thumb='failed']")).to_have_count(1)
    assert slow.peak <= 2, f"одновременно качалось {slow.peak}"
    assert slow.peak == 2, slow.peak
    assert not errors, errors
    ctx.close()
    slow.server.shutdown()
    print(f"ok slow: загрузка {max(slow.done):.0f} с > предела {STALL_S} с — картинка; зависшая — {slow.stalled} попытки "
          f"и заглушка; одновременно {slow.peak}")

if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        hang_checks(browser)
        slow_checks(browser)
        browser.close()
