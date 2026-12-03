"""Мок API Студии поверх SiteMock: тариф в /users/me, облегчённая сетка, CAD-версии с форматами, 3MF.

Контракт — dev-manager/drafts/studio/backend-contract.md (T118 #46, T122 #48, T123 #49).
"""
import io
import os
import re
import struct
import zipfile

from site_mock_api import SiteMock, ago

STL = os.environ.get("STL", "/tmp/test_chamber.stl")


def stl_triangles(data):
    """Треугольники двоичного STL: [(v1, v2, v3)], вершины — кортежи (x, y, z)."""
    n = struct.unpack_from("<I", data, 80)[0]
    out = []
    for i in range(n):
        f = struct.unpack_from("<12f", data, 84 + i * 50)
        out.append((f[3:6], f[6:9], f[9:12]))
    return out


def stl_to_3mf(data):
    """Минимальный 3MF (ZIP, 3D/3dmodel.model) из двоичного STL — как экспорт бэкенда T122: вершины слиты, мм."""
    verts, index, tris = [], {}, []
    for tri in stl_triangles(data):
        ids = []
        for v in tri:
            key = tuple(round(c, 4) for c in v)
            if key not in index:
                index[key] = len(verts)
                verts.append(key)
            ids.append(index[key])
        tris.append(ids)
    vx = "".join(f'<vertex x="{x}" y="{y}" z="{z}"/>' for x, y, z in verts)
    tx = "".join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a, b, c in tris)
    model = ('<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" '
             'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>'
             f'<object id="1" type="model"><mesh><vertices>{vx}</vertices><triangles>{tx}</triangles></mesh></object>'
             '</resources><build><item objectid="1"/></build></model>')
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                   '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                   '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')
        z.writestr("_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
        z.writestr("3D/3dmodel.model", model)
    return buf.getvalue(), len(tris)


class PlanMock(SiteMock):
    """users/me с plan/studio, …/preview-mesh, GET …/cad (formats, files.three_mf), download?format=3mf|step."""

    def __init__(self, user, deny_download=False, formats=("stl", "step", "3mf"), source="kernel", mesh_state="ready"):
        super().__init__(STL, listings=[], notifications=[])
        self.user = user
        self.deny_download = deny_download  # сервер с STUDIO_FREE_ENFORCE: download → 403 plan_download_forbidden
        self.formats = list(formats) if formats is not None else None  # None — старый сервер без formats/three_mf
        self.source = source
        self.mesh_state = mesh_state  # ready | not_ready (409 mesh_not_ready) | failed (409 mesh_failed)
        self.three_mf, self.three_mf_tris = stl_to_3mf(self.stl)

    def cad_item(self, cid, v):
        files = {"stl": f"/conversations/{cid}/cad/{v}/download?format=stl", "model_params": f"/conversations/{cid}/cad/{v}/download?format=model_params"}
        item = {"id": f"cad-{cid}-{v}", "conversation_id": cid, "message_id": None, "version": v, "params": {}, "files": files, "created_at": ago(days=v)}
        if self.formats is not None:
            if "step" in self.formats:
                files["step"] = f"/conversations/{cid}/cad/{v}/download?format=step"
            files["three_mf"] = f"/conversations/{cid}/cad/{v}/download?format=3mf" if "3mf" in self.formats else None
            files["preview_mesh"] = f"/conversations/{cid}/cad/{v}/preview-mesh?part=main"
            item["formats"] = self.formats
            item["source"] = self.source
        return item

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", req.url.split("zapusk.io", 1)[1].split("?")[0])
        query = req.url.split("?", 1)[1] if "?" in req.url else ""
        authed = req.headers.get("authorization", "").startswith("Bearer ")
        if path == "/users/me" and authed:
            self.log.append(("GET", path, {}, True))
            return self.ok(route, self.user)
        m = re.fullmatch(r"/conversations/([^/]+)/cad", path)
        if m and req.method == "GET":
            self.log.append(("GET", path, {}, authed))
            conv = next((c for c in self.convs() if c["id"] == m.group(1)), None)
            n = conv["current_version"] if conv else 1
            return self.ok(route, {"items": [self.cad_item(m.group(1), v) for v in range(1, n + 1)], "current_version": n})
        if re.fullmatch(r"/conversations/[^/]+/cad/\d+/preview-mesh", path):
            self.log.append(("GET", path + "?" + query, {}, authed))
            if self.mesh_state == "not_ready":
                return self.err(route, 409, "mesh_not_ready", "Сетка ещё строится")
            if self.mesh_state == "failed":
                return self.err(route, 409, "mesh_failed", "Не удалось построить сетку")
            return route.fulfill(status=200, body=self.stl, headers={"Content-Type": "model/stl", "X-Mesh-Triangles": "2048"})
        if re.fullmatch(r"/conversations/[^/]+/cad/\d+/download", path):
            fmt = re.search(r"format=([a-z_0-9]+)", query)
            fmt = fmt.group(1) if fmt else ""
            if self.deny_download and fmt != "model_params":
                self.log.append(("GET", path + "?" + query, {}, authed))
                return self.err(route, 403, "plan_download_forbidden", "Скачивание недоступно на тарифе FREE")
            if fmt == "3mf":
                self.log.append(("GET", path + "?" + query, {}, authed))
                return route.fulfill(status=200, body=self.three_mf, headers={"Content-Type": "model/3mf", "Content-Disposition": 'attachment; filename="engine_v3.3mf"'})
            if fmt == "step":
                self.log.append(("GET", path + "?" + query, {}, authed))
                return route.fulfill(status=200, body=b"ISO-10303-21;\nEND-ISO-10303-21;\n", headers={"Content-Type": "model/step", "Content-Disposition": 'attachment; filename="engine_v3.step"'})
        return super().handle(route)

    def paths(self, part):
        return [p for (_, p, _, _) in self.log if part in p]
