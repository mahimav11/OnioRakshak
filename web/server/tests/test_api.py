"""Runs the whole API against an in-memory fake of Supabase (no network)."""
import os, sys, uuid, re, time
from datetime import datetime, timezone, timedelta
os.environ.update(DEMO_OTP="1", APP_JWT_SECRET="t", DEVICE_KEY="dev", SUPABASE_URL="http://x", TWILIO_VERIFY_SERVICE_SID="")
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import sb, otp, main
from fastapi.testclient import TestClient

T = {}; SEQ = {"n": 0}
def ts(d=0): return (datetime.now(timezone.utc) + timedelta(seconds=d)).isoformat()
DEF = {"storage_members": lambda: {"can_control": True}, "fan_settings": lambda: {"fan_mode": "AUTO", "temp_on_c": 30.0, "temp_off_c": 28.0},
       "device_settings": lambda: {"curtain_mode": "AUTO"}, "device_commands": lambda: {"status": "PENDING", "expires_at": ts(60)},
       "batches": lambda: {"sold_quantity_kg": 0, "spoiled_quantity_kg": 0, "status": "HEALTHY"}}
def tbl(t): return T.setdefault(t, [])
def match(row, k, v):
    op, _, arg = v.partition(".")
    x = row.get(k)
    if op == "eq": return str(x) == arg
    if op == "is": return x is None
    if op == "in": return str(x) in arg.strip("()").split(",")
    if op == "not": return str(x) not in arg[3:].strip("()").split(",")
    if op in ("lt", "gt", "gte"): return x is not None and {"lt": str(x) < arg, "gt": str(x) > arg, "gte": str(x) >= arg}[op]
    raise AssertionError(v)
def select(t, **p):
    rows = [r for r in tbl(t) if all(match(r, k, v) for k, v in p.items() if k not in ("order", "limit", "select"))]
    if "order" in p:
        k, _, d = p["order"].partition("."); rows.sort(key=lambda r: str(r.get(k)), reverse=d == "desc")
    return [dict(r) for r in rows[: int(p.get("limit", 10**9))]]
def insert(t, row, upsert=None):
    if t == "profiles" and not upsert and any(x["id"] == row.get("id") for x in tbl(t)):
        raise sb.DBError(409, '{"code":"23505","message":"duplicate key value violates unique constraint \\"profiles_pkey\\""}')
    if t == "device_settings" and any(x["chal_id"] == row.get("chal_id") for x in tbl(t)):
        raise sb.DBError(409, '{"code":"23505","message":"device_settings_pkey"}')
    out = []
    for r in (row if isinstance(row, list) else [row]):
        if upsert:
            keys = upsert.split(","); ex = [x for x in tbl(t) if all(x.get(k) == r.get(k) for k in keys)]
            if ex: ex[0].update(r); out.append(dict(ex[0])); continue
        SEQ["n"] += 1
        n = {**DEF.get(t, lambda: {})(), **r}
        n.setdefault("id", SEQ["n"] if t in ("device_commands", "sensor_readings", "curtain_readings") else str(uuid.uuid4()))
        n.setdefault("created_at", ts()); n.setdefault("recorded_at", n["created_at"]); n.setdefault("resolved_at", None)
        tbl(t).append(n); out.append(dict(n))
        if t == "chals": tbl("device_settings").append({"chal_id": n["id"], "curtain_mode": "AUTO"})   # simulated trigger on chals
    return out
def update(t, row, **p):
    rows = [r for r in tbl(t) if all(match(r, k, v) for k, v in p.items())]
    for r in rows: r.update(row)
    return [dict(r) for r in rows]
def create_user(phone, meta=None):
    u = {"id": str(uuid.uuid4()), "email": phone.lstrip("+") + "@onio.example.com"}
    tbl("profiles").append({"id": u["id"], "full_name": None, "phone": None, "role": "farmer"})   # simulated trigger on auth.users
    return u
sb.select, sb.insert, sb.update, sb.auth_create_user, sb.auth_delete_user, sb.auth_find_user = select, insert, update, create_user, lambda i: None, lambda p: None

c = TestClient(main.app)
def H(tok): return {"Authorization": "Bearer " + tok}
def register(phone, name, role):
    otp._last.clear()
    code = c.post("/auth/otp", json={"phone": phone, "mode": "signup"}).json()["demo_code"]
    r = c.post("/auth/verify", json={"phone": phone, "mode": "signup", "name": name, "role": role, "code": code}); assert r.status_code == 200, r.text
    return r.json()["token"]

def test_everything():
    owner = register("9876543210", "Ravi Patil", "storage_owner")
    assert c.post("/auth/otp", json={"phone": "9876543210", "mode": "signup"}).status_code in (400, 429)
    otp._last.clear(); code = c.post("/auth/otp", json={"phone": "9876543210", "mode": "login"}).json()["demo_code"]
    assert c.post("/auth/verify", json={"phone": "9876543210", "mode": "login", "code": "000000" if code != "000000" else "111111"}).status_code == 400
    assert c.get("/chals").status_code == 401
    # detailed health is public, reports db + ml separately, and is cached briefly
    class _R: status_code = 200
    real_get, main.httpx.get = main.httpx.get, lambda *a, **k: _R()
    try:
        main._hc["v"] = None
        h = c.get("/health/detail"); assert h.status_code == 200 and h.json()["db"] is True and h.json()["ml"] is True and h.json()["ok"] is True
        main.httpx.get = lambda *a, **k: (_ for _ in ()).throw(RuntimeError("down"))
        assert c.get("/health/detail").json()["ml"] is True            # still the cached answer
        main._hc["v"] = None
        assert c.get("/health/detail").json()["ml"] is False           # ML down is reported, API still 200
    finally: main.httpx.get = real_get; main._hc["v"] = None
    # session: refresh swaps a valid token for a new one; bad/expired ones are refused; remember controls lifetime
    assert c.post("/auth/refresh").status_code == 401 and c.post("/auth/refresh", headers=H("junk")).status_code == 401
    r = c.post("/auth/refresh", headers=H(owner)); assert r.status_code == 200 and r.json()["token"] and r.json()["remember"] is False
    assert 11 * 3600 < r.json()["exp"] - time.time() <= 12 * 3600 + 5
    expired = main.jwt.encode({"sub": "x", "exp": datetime.now(timezone.utc) - timedelta(seconds=5)}, main.JWT_SECRET, algorithm="HS256")
    assert c.post("/auth/refresh", headers=H(expired)).status_code == 401
    chal = c.post("/chals", json={"name": "Chal 1", "location": "Pune"}, headers=H(owner)).json()["id"]
    assert len(c.get("/chals", headers=H(owner)).json()) == 1 and len(T["fan_settings"]) == 4

    s = c.get(f"/state?chal_id={chal}", headers=H(owner)).json()           # nothing sent yet: no fabricated numbers
    assert s["live"] is False and all(z["temp"] is None for z in s["zones"])

    r = c.post("/device/readings", json={"chal_id": chal, "partition_id": 3, "temperature_c": 36.5, "humidity_pct": 70, "mq135_raw": 420, "fan_on": True})
    assert r.status_code == 401
    r = c.post("/device/readings", headers={"x-device-key": "dev"}, json={"chal_id": chal, "partition_id": 3, "temperature_c": 36.5, "humidity_pct": 70, "mq135_raw": 420, "fan_on": True}); assert r.status_code == 200, r.text
    assert c.post("/device/readings", headers={"x-device-key": "dev"}, json={"chal_id": chal, "partition_id": 3, "temperature_c": 20, "humidity_pct": 170, "mq135_raw": 1}).status_code == 400
    s = c.get(f"/state?chal_id={chal}", headers=H(owner)).json()
    z = s["zones"][2]; assert z["temp"] == 36.5 and z["online"] and z["fan"] and s["live"]
    assert {a["alert_type"] for a in c.get(f"/alerts?chal_id={chal}", headers=H(owner)).json()} == {"HIGH_TEMP", "HIGH_GAS"}
    c.post("/device/readings", headers={"x-device-key": "dev"}, json={"chal_id": chal, "partition_id": 3, "temperature_c": 27, "humidity_pct": 60, "mq135_raw": 100, "fan_on": False})
    assert c.get(f"/alerts?chal_id={chal}", headers=H(owner)).json() == []   # auto-resolved

    # manual fan command round trip
    assert c.post("/command", json={"chal_id": chal, "what": "fan", "value": 1, "id": 3}, headers=H(owner)).status_code == 400
    c.post("/command", json={"chal_id": chal, "what": "mode", "value": "MANUAL", "id": 3}, headers=H(owner))
    s = c.post("/command", json={"chal_id": chal, "what": "fan", "value": 1, "id": 3}, headers=H(owner)).json()
    assert s["commands"][0]["status"] == "PENDING"
    cmds = c.get(f"/device/commands?chal_id={chal}", headers={"x-device-key": "dev"}).json()
    assert cmds[0]["command"] == "ON" and cmds[0]["partition_id"] == 3
    assert c.get(f"/device/commands?chal_id={chal}", headers={"x-device-key": "dev"}).json() == []
    c.post(f"/device/commands/{cmds[0]['id']}/ack", json={"status": "EXECUTED"}, headers={"x-device-key": "dev"})
    assert c.get(f"/state?chal_id={chal}", headers=H(owner)).json()["commands"][0]["status"] == "EXECUTED"
    assert c.post("/command", json={"chal_id": chal, "what": "threshold", "value": {"on": 25, "off": 30}, "id": 1}, headers=H(owner)).status_code == 400
    assert c.post("/command", json={"chal_id": chal, "what": "threshold", "value": {"on": 32, "off": 29}, "id": 1}, headers=H(owner)).json()["zones"][0]["temp_on"] == 32

    # curtain
    c.post("/device/curtain", headers={"x-device-key": "dev"}, json={"chal_id": chal, "rain_detected": True, "rain_known": True, "curtain_position": "CLOSED"})
    assert c.get(f"/state?chal_id={chal}", headers=H(owner)).json()["curtain"]["rain"] is True
    assert c.post("/command", json={"chal_id": chal, "what": "pos", "value": "OPEN"}, headers=H(owner)).status_code == 400
    c.post("/command", json={"chal_id": chal, "what": "cmode", "value": "MANUAL"}, headers=H(owner))
    assert c.post("/command", json={"chal_id": chal, "what": "pos", "value": "OPEN"}, headers=H(owner)).status_code == 200

    # roles and access
    trader = register("9123456789", "Anil Shah", "trader"); other = register("9000000009", "Sita", "farmer")
    assert c.get(f"/state?chal_id={chal}", headers=H(other)).status_code == 403
    assert c.post(f"/chals/{chal}/members", json={"phone": "9123456789", "can_control": True}, headers=H(owner)).status_code == 200
    assert c.get(f"/state?chal_id={chal}", headers=H(trader)).json()["can_control"] is False
    assert c.post("/command", json={"chal_id": chal, "what": "mode", "value": "AUTO", "id": 1}, headers=H(trader)).status_code == 403
    assert c.post("/chals", json={"name": "x"}, headers=H(trader)).status_code == 403

    # batches + shelf life (empty until the ML job writes a prediction)
    b = c.post("/batches", json={"chal_id": chal, "partition_id": 2, "batch_code": "B-1", "variety": "Nashik Red", "initial_quantity_kg": 1000}, headers=H(owner)).json()
    assert c.get(f"/batches?chal_id={chal}", headers=H(owner)).json()[0]["prediction"] is None
    insert("ml_predictions", {"chal_id": chal, "partition_id": 2, "batch_id": b["id"], "remaining_shelf_life_days": 60, "risk_level": "LOW", "model_version": "v1", "data_source": "REAL"})
    assert c.get(f"/batches?chal_id={chal}", headers=H(owner)).json()[0]["prediction"]["remaining_shelf_life_days"] == 60
    assert c.post(f"/batches/{b['id']}/record", json={"sold_kg": 400}, headers=H(owner)).json()["current_quantity_kg"] == 600
    assert c.get("/history?chal_id=" + chal, headers=H(owner)).json()["3"]