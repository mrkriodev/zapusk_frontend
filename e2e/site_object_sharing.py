"""Совместный доступ к объектам проекта (PROJECT_OBJECT_SHARING, zapusk docs/contracts/projects_p1.md, §10) на моках.

    VITE_PROJECTS_ENABLED=1 VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-projects
    npx vite preview --outDir dist-projects --port 4177 &
    SITE_E2E_URL_PROJECTS=http://localhost:4177 python3 e2e/site_object_sharing.py [OUT_DIR]

1. Флаг выключен: переключателя нет, чужой объект — «Только чтение».
2. Автор: «Просмотр» → «Редактирование» → PATCH {access}, пояснение про кредиты; журнал.
3. Чужой объект с access=edit: открыть могут owner, architect, engineer; viewer, auditor и архив — только чтение.
4. Лаборатория: edit — плашка, ввод доступен, прикрепления и удаления нет, подпись @id; view — ввод закрыт.
5. en, zh, светлая и тёмная, 1440 и 390 — без обрезанного текста и прокрутки вбок.
"""
import re
import sys

from playwright.sync_api import expect, sync_playwright

from site_projects import BASE_ON, U, ProjectsMock, ago, new_page, open_project, shot

CAPS = {"products": [{"id": "engine_assembly", "label": "ЖРД в сборе", "description": "Двигатель целиком", "fields": [], "examples": [],
                      "supports_generation": True, "supports_fem": False}]}


class SharingMock(ProjectsMock):
    def __init__(self, role="owner", on=True, access="view", other="edit"):
        super().__init__(role)
        self.on, self.level = on, other
        if on:
            for objs in self.objects.values():
                for o in objs:
                    o["access"] = access if o["author"]["id"] == U["me"]["id"] else other

    def handle(self, route):
        req = route.request
        path = re.sub(r"^.*?/api", "", req.url.split("?")[0])
        if path == "/capabilities":
            return self.ok(route, {**CAPS, "features": {"chat_attach": True, "project_object_sharing": self.on}})
        m = re.fullmatch(r"/projects/([^/]+)/objects/([^/]+)", path)
        if m and req.method == "PATCH":
            body = req.post_data_json
            self.reqs.append(("PATCH", path, body))
            obj = next(o for o in self.objects[m[1]] if o["object_id"] == m[2])
            before, obj["access"] = obj["access"], body["access"]
            self.log_audit(m[1], "object.access_changed", {"title": obj["title"], "before": before, "after": body["access"]}, "object", m[2])
            return self.ok(route, obj)
        if path == "/conversations/c-head":
            msg = {"conversation_id": "c-head", "cad_state_id": None, "created_at": ago(hours=1)}
            return self.ok(route, {
                "id": "c-head", "user_id": "u:u-dv", "title": "Форсуночная головка, 19 форсунок", "current_version": 0, "message_count": 3,
                "created_at": ago(days=6), "updated_at": ago(hours=1), "current_cad": None, "access": self.level, "messages": [
                    {**msg, "id": "m1", "role": "user", "content": "Головка на 19 форсунок, керосин и кислород", "author": None},
                    {**msg, "id": "m2", "role": "assistant", "content": "Уточните давление в камере.", "author": None},
                    {**msg, "id": "m3", "role": "user", "content": "Давление в камере 5 МПа", "author": U["me"]}]})
        if path == "/conversations/c-head/cad":
            return self.ok(route, {"items": [], "total": 0})
        return super().handle(route)


def row(page, oid):
    return page.locator(f"[data-testid=project-object][data-object={oid}]")


def lab(browser, level, **kw):
    mock = SharingMock("engineer", other=level)
    page, errors = new_page(browser, mock, **kw)
    page.goto(BASE_ON + "/lab?conversation=c-head")
    expect(page.locator(f"[data-testid=shared-object-note][data-access={level}]")).to_be_visible(timeout=15000)
    return mock, page, errors


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()

        page, errors = new_page(browser, SharingMock("owner", on=False))
        open_project(page)
        expect(row(page, "c-head").locator("[data-readonly]")).to_be_visible()
        expect(page.get_by_test_id("object-access")).to_have_count(0)
        assert not errors, errors
        page.context.close()
        print("OK 1: флаг выключен")

        mock = SharingMock("owner")
        page, errors = new_page(browser, mock)
        open_project(page)
        own = row(page, "c-chamber")
        expect(page.get_by_test_id("object-access")).to_have_count(1)  # только у своего
        expect(own.locator("[data-access=view]")).to_have_attribute("aria-pressed", "true")
        own.locator("[data-access=edit]").click()
        expect(own.locator("[data-access=edit]")).to_have_attribute("aria-pressed", "true")
        expect(own.locator("[data-access-hint]")).to_contain_text("кредиты списываются с того, кто запустил")
        assert ("PATCH", "/projects/p-rd1/objects/c-chamber", {"access": "edit"}) in mock.reqs, mock.reqs
        shot(page, "share-owner-ru-1440-light")
        page.locator("[data-tab=journal]").click()
        expect(page.get_by_test_id("project-journal")).to_contain_text("открыл(а) участникам редактирование объекта «Камера сгорания ЖРД 2 кН»")
        assert not errors, errors
        page.context.close()
        print("OK 2: автор")

        for role in ("owner", "architect", "engineer", "viewer", "auditor"):
            edits = role in ("owner", "architect", "engineer")
            page, errors = new_page(browser, SharingMock(role))
            open_project(page)
            other = row(page, "c-head")
            expect(other.locator("[data-action=open]")).to_have_count(1 if edits else 0)
            expect(other.locator("[data-can-edit]")).to_have_count(1 if edits else 0)
            expect(other.locator("[data-readonly]")).to_have_count(0 if edits else 1)
            # наблюдателю и аудитору открыть свой объект на правку нельзя — нет права добавлять объекты
            expect(row(page, "c-chamber").get_by_test_id("object-access")).to_have_count(1 if edits else 0)
            if role == "engineer":
                other.locator("[data-action=open]").click()
                expect(page.get_by_test_id("shared-object-note")).to_be_visible(timeout=15000)
            assert not errors, errors
            page.context.close()
        page, errors = new_page(browser, SharingMock("engineer", access="edit"))
        open_project(page, "p-arch")
        expect(row(page, "c-dv").locator("[data-readonly]")).to_be_visible()
        expect(row(page, "c-chamber").locator("[data-access=view]")).to_be_enabled()  # закрыть можно и в архиве
        assert not errors, errors
        page.context.close()
        print("OK 3: роли и архив")

        for level in ("edit", "view"):
            mock, page, errors = lab(browser, level)
            field = page.locator("#lab-chat-input")
            (expect(field).to_be_enabled if level == "edit" else expect(field).to_be_disabled)()
            expect(page.locator("[data-message-author]")).to_have_text(["@asmirnov"])
            expect(page.locator("main input[type=file]")).to_have_count(0)
            item = page.locator("li", has_text="Форсуночная головка, 19 форсунок").first
            expect(item.get_by_role("button", name="Удалить чат")).to_have_count(0)
            shot(page, f"share-lab-{level}-ru-1440-light")
            assert not errors, errors
            page.context.close()
        print("OK 4: Лаборатория")

        for lang in ("ru", "en", "zh"):
            for dark in (False, True):
                for w, h in ((1440, 900), (390, 844)):
                    kw = {"width": w, "height": h, "dark": dark, "lang": lang}
                    tail = f"{lang}-{w}-{'dark' if dark else 'light'}"
                    page, errors = new_page(browser, SharingMock("engineer", access="edit"), **kw)
                    open_project(page)
                    shot(page, f"share-objects-{tail}")
                    page.context.close()
                    _, page, more = lab(browser, "edit", **kw)
                    shot(page, f"share-lab-{tail}")
                    page.context.close()
                    assert not errors and not more, (errors, more)
        print("OK 5: языки, темы, ширины")
        browser.close()


if __name__ == "__main__":
    sys.exit(main())
