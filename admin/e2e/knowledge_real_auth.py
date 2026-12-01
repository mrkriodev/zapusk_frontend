"""Вход в админку настоящего API: регистрация, пароль и TOTP (секреты в /tmp/admin_e2e_totp_secrets.json)."""
import base64
import hashlib
import hmac
import json
import struct
import time
import uuid
from pathlib import Path

import requests

API = "http://localhost:8089/v1"
ROOT = "root-e2e@zapusk.io"
PASSWORD = "E2e-secret-123"
SECRET_FILE = Path("/tmp/admin_e2e_totp_secrets.json")
SECRETS = json.loads(SECRET_FILE.read_text()) if SECRET_FILE.exists() else {}


def call(method, path, body=None, token=None):
    r = requests.request(method, API + path, json=body, headers={"Authorization": f"Bearer {token}"} if token else {}, timeout=70)
    assert r.ok, (method, path, r.status_code, r.text)
    return r.json() if r.content else None


def register(email, name):
    r = requests.post(API + "/auth/register", json={"email": email, "password": PASSWORD, "name": name}, headers={"X-User-Id": f"fp-{uuid.uuid4().hex}"}, timeout=15)
    if r.status_code == 409:
        r = requests.post(API + "/auth/login", json={"email": email, "password": PASSWORD}, timeout=15)
    assert r.ok, r.text
    return r.json()


def totp(secret):
    key = base64.b32decode(secret.upper() + "=" * (-len(secret) % 8))
    h = hmac.new(key, struct.pack(">Q", int(time.time() // 30)), hashlib.sha1).digest()
    off = h[-1] & 15
    return f"{(struct.unpack('>I', h[off:off + 4])[0] & 0x7fffffff) % 1000000:06d}"


def totp_login(email):
    challenge = call("POST", "/admin/auth/login", {"email": email, "password": PASSWORD})
    if challenge["status"] == "totp_setup":
        SECRETS[email] = challenge["secret"]
        SECRET_FILE.write_text(json.dumps(SECRETS))
    return call("POST", "/admin/auth/totp", {"challenge": challenge["challenge"], "code": totp(SECRETS[email])})["token"]


def root_auth():
    register(ROOT, "Root E2E")
    return totp_login(ROOT)
