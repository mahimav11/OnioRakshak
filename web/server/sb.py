"""Tiny Supabase client (PostgREST + Auth admin) using the service-role key. Server-side only."""
import os, httpx

_c = httpx.Client(timeout=15)

class DBError(Exception):
    def __init__(self, status, text): super().__init__(f"{status} {text}"); self.status, self.text = status, text

def _url(): return os.getenv("SUPABASE_URL", "").rstrip("/")
def _h(prefer=None):
    k = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    h = {"apikey": k, "Authorization": f"Bearer {k}", "Content-Type": "application/json"}
    if prefer: h["Prefer"] = prefer
    return h

def _req(method, path, prefer=None, **kw):
    if not _url(): raise DBError(500, "SUPABASE_URL is not set")
    r = _c.request(method, _url() + path, headers=_h(prefer), **kw)
    if r.status_code >= 400: raise DBError(r.status_code, r.text[:300])
    return r.json() if r.content else None

def select(table, **p): return _req("GET", f"/rest/v1/{table}", params=p)
def insert(table, row, upsert=None):
    pref = "return=representation" + (",resolution=merge-duplicates" if upsert else "")
    return _req("POST", f"/rest/v1/{table}", prefer=pref, params={"on_conflict": upsert} if upsert else None, json=row)
def update(table, row, **p): return _req("PATCH", f"/rest/v1/{table}", prefer="return=representation", params=p, json=row)
def delete(table, **p): return _req("DELETE", f"/rest/v1/{table}", params=p)

def auth_email(phone): return phone.lstrip("+") + "@onio.example.com"   # hidden login id; users still sign in by phone + OTP

def auth_create_user(phone, meta=None):
    # Uses a placeholder e-mail so it works even when Supabase's Phone provider is switched off.
    # user_metadata is passed along so any trigger on auth.users that creates a profile gets valid values.
    return _req("POST", "/auth/v1/admin/users", json={"email": auth_email(phone), "email_confirm": True, "user_metadata": meta or {}})
def auth_delete_user(uid): return _req("DELETE", f"/auth/v1/admin/users/{uid}")
def auth_find_user(phone):
    want = auth_email(phone)
    for page in range(1, 6):
        d = _req("GET", "/auth/v1/admin/users", params={"page": page, "per_page": 1000})
        users = d.get("users", []) if isinstance(d, dict) else d
        for u in users:
            if (u.get("email") or "").lower() == want: return u
        if len(users) < 1000: break
    return None