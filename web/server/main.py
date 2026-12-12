import os, re, time, uuid, hmac, logging, secrets
from datetime import datetime, timezone, timedelta
from concurrent.futures import ThreadPoolExecutor
import httpx, jwt
from dotenv import load_dotenv
load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))
from fastapi import FastAPI, HTTPException as Err, Header, Request, Response
from fastapi.middleware.cors import CORSMiddleware
import sb, otp

log = logging.getLogger("onio")
ML = os.getenv("ML_URL", "http://127.0.0.1:8000")
JWT_SECRET = os.getenv("APP_JWT_SECRET") or secrets.token_hex(32)
ONLINE = int(os.getenv("DEVICE_ONLINE_SECONDS", "120"))
ROLES = ("farmer", "storage_owner", "trader")
GAS_LIMIT, HUM_LIMIT = 350, 85
pool = ThreadPoolExecutor(8)
app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=[o for o in os.getenv("CORS_ORIGINS", "").split(",") if o], allow_methods=["*"], allow_headers=["*"])

@app.exception_handler(sb.DBError)
def db_err(_, e):
    log.error("Supabase error: %s", e)
    from fastapi.responses import JSONResponse
    extra = f" ({e.text})" if os.getenv("DEBUG_ERRORS") == "1" else ""
    return JSONResponse({"detail": "Database error. Check Supabase settings and try again." + extra}, 502)

# ---------- helpers ----------
def now(): return datetime.now(timezone.utc)
def iso(d): return d.isoformat()
def age(ts):
    try: return (now() - datetime.fromisoformat(str(ts).replace("Z", "+00:00"))).total_seconds()
    except Exception: return None
def uid(x):
    try: return str(uuid.UUID(str(x)))
    except Exception: raise Err(400, "Choose a storehouse.")
def pid(x):
    if isinstance(x, bool) or not isinstance(x, int) or not 1 <= x <= 4: raise Err(400, "Invalid command.")
    return x
def e164(b):
    p = str(b.get("phone", ""))
    if not (len(p) == 10 and p.isdigit() and p[0] in "6789"): raise Err(400, "Enter a 10-digit mobile number.")
    return "+91" + p
def num(x, lo, hi):
    try: v = float(x)
    except Exception: raise Err(400, "Invalid value.")
    if not lo <= v <= hi: raise Err(400, "Invalid value.")
    return v

def _dup(e): return '"23505"' in str(getattr(e, "text", ""))

def put(table, row, keys):
    """Create or update ONE row identified by `keys`. Safe when a database trigger already created the row."""
    q = {k: f"eq.{row[k]}" for k in keys}
    patch = {k: v for k, v in row.items() if k not in keys}
    if not sb.select(table, **q, limit=1):
        try: return sb.insert(table, row)[0]
        except sb.DBError as e:
            if not _dup(e): raise          # a trigger or another request created it first: fall through and update it
    if patch: return sb.update(table, patch, **q)[0]
    return sb.select(table, **q, limit=1)[0]

def ensure(table, row, keys):
    """Create the row only if it is missing (never overwrites)."""
    q = {k: f"eq.{row[k]}" for k in keys}
    if sb.select(table, **q, limit=1): return
    try: sb.insert(table, row)
    except sb.DBError as e:
        if not _dup(e): raise

def ensure_defaults(chal, by):
    ensure("device_settings", {"chal_id": chal, "updated_by": by}, ["chal_id"])
    for i in (1, 2, 3, 4): ensure("fan_settings", {"chal_id": chal, "partition_id": i, "updated_by": by}, ["chal_id", "partition_id"])

def user(auth):
    try: return jwt.decode((auth or "")[7:], JWT_SECRET, algorithms=["HS256"])
    except Exception: raise Err(401, "Please log in again.")

def access(u, chal, control=False):
    m = sb.select("storage_members", chal_id=f"eq.{chal}", user_id=f"eq.{u['sub']}", limit=1)
    if not m: raise Err(403, "You do not have access to this storehouse.")
    can = bool(m[0]["can_control"]) and u["role"] != "trader"
    if control and not can: raise Err(403, "Your role can view readings but not control devices.")
    return can

def device(key):
    k = os.getenv("DEVICE_KEY", "")
    if not k or not hmac.compare_digest(str(key or ""), k): raise Err(401, "Bad device key")

# ---------- auth ----------
@app.post("/auth/otp")
def send_otp(b: dict):
    phone, mode = e164(b), b.get("mode")
    known = sb.select("profiles", phone=f"eq.{phone}", select="id", limit=1)
    if mode == "signup" and known: raise Err(400, "This number already has an account. Log in instead.")
    if mode != "signup" and not known: raise Err(400, "No account for this number. Sign up first.")
    try: demo = otp.start(phone)
    except otp.Wait: raise Err(429, "Wait 30 seconds before asking again.")
    except Exception as e:
        log.error("OTP send failed: %s", e)
        raise Err(502, "Could not send the SMS. Please try again.")
    return {"demo_code": demo}

@app.post("/auth/verify")
def verify(b: dict):
    phone, mode, code = e164(b), b.get("mode"), str(b.get("code", ""))
    if not (code.isdigit() and 4 <= len(code) <= 8) or not otp.check(phone, code): raise Err(400, "That code does not match.")
    if mode == "signup":
        name, role = str(b.get("name", "")).strip()[:80], b.get("role")
        if not name or role not in ROLES: raise Err(400, "Enter your full name.")
        if sb.select("profiles", phone=f"eq.{phone}", select="id", limit=1): raise Err(400, "This number already has an account. Log in instead.")
        created = True
        try: au = sb.auth_create_user(phone, {"full_name": name, "role": role, "phone": phone})
        except sb.DBError:
            au, created = sb.auth_find_user(phone), False   # leftover login from an earlier failed signup
            if not au: raise
        try: p = put("profiles", {"id": au["id"], "full_name": name, "phone": phone, "role": role}, ["id"])  # id is ours, so this never touches anyone else's row
        except Exception:
            if created:
                try: sb.auth_delete_user(au["id"])
                except Exception: pass
            raise
    else:
        rows = sb.select("profiles", phone=f"eq.{phone}", limit=1)
        if not rows: raise Err(400, "No account for this number. Sign up first.")
        p = rows[0]
    return session_for(p, phone, b.get("remember") is True)

def session_for(p, phone, remember):
    """Remembered devices stay signed in for 7 days, others for 12 hours."""
    ttl = timedelta(days=7) if remember else timedelta(hours=12)
    exp = now() + ttl
    token = jwt.encode({"sub": p["id"], "name": p["full_name"], "role": p["role"], "phone": phone, "rem": remember, "exp": exp}, JWT_SECRET, algorithm="HS256")
    return {**p, "name": p["full_name"], "token": token, "exp": int(exp.timestamp()), "remember": remember}

@app.post("/auth/refresh")
def refresh(authorization: str = Header(None)):
    """Swap a still-valid token for a fresh one (the 'Stay signed in' button). Expired tokens are refused."""
    u = user(authorization)
    rows = sb.select("profiles", id=f"eq.{u['sub']}", limit=1)
    if not rows: raise Err(401, "Please log in again.")
    return session_for(rows[0], u.get("phone"), bool(u.get("rem")))

@app.post("/auth/logout")
def logout(): return {"ok": True}

# ---------- storehouses ----------
@app.get("/chals")
def chals(authorization: str = Header(None)):
    u = user(authorization)
    ids = [m["chal_id"] for m in sb.select("storage_members", user_id=f"eq.{u['sub']}")]
    if not ids: return []
    return sb.select("chals", id=f"in.({','.join(ids)})", order="created_at.asc")

@app.post("/chals")
def new_chal(b: dict, authorization: str = Header(None)):
    u = user(authorization)
    if u["role"] == "trader": raise Err(403, "Your role can view readings but not control devices.")
    name = str(b.get("name", "")).strip()[:80]
    if not name: raise Err(400, "Enter the storehouse name.")
    c = sb.insert("chals", {"name": name, "location": str(b.get("location", "")).strip()[:120] or None, "created_by": u["sub"]})[0]
    try:
        put("storage_members", {"chal_id": c["id"], "user_id": u["sub"], "can_control": True}, ["chal_id", "user_id"])
        ensure_defaults(c["id"], u["sub"])
    except Exception:
        try: sb.delete("chals", id=f"eq.{c['id']}")   # do not leave a half-created storehouse behind
        except Exception: pass
        raise
    return c

@app.post("/chals/{chal}/members")
def add_member(chal: str, b: dict, authorization: str = Header(None)):
    u, chal = user(authorization), uid(chal)
    access(u, chal, True)
    rows = sb.select("profiles", phone=f"eq.{e164(b)}", limit=1)
    if not rows: raise Err(404, "No account for this number. Sign up first.")
    m = rows[0]
    if sb.select("storage_members", chal_id=f"eq.{chal}", user_id=f"eq.{m['id']}", limit=1): raise Err(400, "Already a member.")
    sb.insert("storage_members", {"chal_id": chal, "user_id": m["id"], "can_control": bool(b.get("can_control")) and m["role"] != "trader"})
    return {"ok": True}

# ---------- live state ----------
def latest_partition(chal, i):
    r = sb.select("sensor_readings", chal_id=f"eq.{chal}", partition_id=f"eq.{i}", order="recorded_at.desc", limit=1)
    return r[0] if r else None

def snapshot(chal):
    sb.update("device_commands", {"status": "EXPIRED"}, chal_id=f"eq.{chal}", status="eq.PENDING", expires_at=f"lt.{iso(now())}")
    reads = list(pool.map(lambda i: latest_partition(chal, i), (1, 2, 3, 4)))
    sets = {s["partition_id"]: s for s in sb.select("fan_settings", chal_id=f"eq.{chal}")}
    zones = []
    for i, r in zip((1, 2, 3, 4), reads):
        s, a = sets.get(i, {}), age(r["recorded_at"]) if r else None
        zones.append({"id": i, "temp": r and r["temperature_c"], "hum": r and r["humidity_pct"], "gas": r and r["mq135_raw"], "fan": bool(r and r["fan_on"]),
                      "seen": r and r["recorded_at"], "online": a is not None and a < ONLINE,
                      "mode": s.get("fan_mode", "AUTO"), "temp_on": s.get("temp_on_c", 30.0), "temp_off": s.get("temp_off_c", 28.0)})
    cr = sb.select("curtain_readings", chal_id=f"eq.{chal}", order="created_at.desc", limit=1)
    ds = sb.select("device_settings", chal_id=f"eq.{chal}", limit=1)
    c = cr[0] if cr else None
    a = age(c["created_at"]) if c else None
    curtain = {"pos": c["curtain_position"] if c else "UNKNOWN", "motor": c["motor_status"] if c else "STOPPED", "rain": bool(c and c["rain_detected"]),
               "rain_known": bool(c and c["rain_known"]), "seen": c and c["created_at"], "online": a is not None and a < ONLINE,
               "mode": ds[0]["curtain_mode"] if ds else "AUTO"}
    cmds = sb.select("device_commands", chal_id=f"eq.{chal}", order="created_at.desc", limit=6)
    return {"zones": zones, "curtain": curtain, "commands": cmds, "live": any(z["online"] for z in zones) or curtain["online"]}

@app.get("/state")
def state(chal_id: str = None, authorization: str = Header(None)):
    u, chal = user(authorization), uid(chal_id)
    can = access(u, chal)
    if can: ensure_defaults(chal, u["sub"])
    return {**snapshot(chal), "can_control": can}

@app.get("/history")
def history(chal_id: str = None, hours: int = 6, authorization: str = Header(None)):
    u, chal = user(authorization), uid(chal_id)
    access(u, chal)
    since = iso(now() - timedelta(hours=max(1, min(hours, 48))))
    def one(i): return sb.select("sensor_readings", chal_id=f"eq.{chal}", partition_id=f"eq.{i}", recorded_at=f"gte.{since}", order="recorded_at.desc", limit=240, select="temperature_c,recorded_at")
    out = {}
    for i, rows in zip((1, 2, 3, 4), pool.map(one, (1, 2, 3, 4))): out[i] = [[r["recorded_at"], r["temperature_c"]] for r in reversed(rows)]
    return out

@app.post("/command")
def command(b: dict, authorization: str = Header(None)):
    u, chal = user(authorization), uid(b.get("chal_id"))
    access(u, chal, True)
    what, val = b.get("what"), b.get("value")
    if what == "mode":
        if val not in ("AUTO", "MANUAL"): raise Err(400, "Invalid command.")
        put("fan_settings", {"chal_id": chal, "partition_id": pid(b.get("id")), "fan_mode": val, "updated_by": u["sub"], "updated_at": iso(now())}, ["chal_id", "partition_id"])
    elif what == "threshold":
        on, off = num((val or {}).get("on"), 10, 60), num((val or {}).get("off"), 10, 60)
        if off >= on: raise Err(400, "Stop temperature must be lower than start temperature.")
        put("fan_settings", {"chal_id": chal, "partition_id": pid(b.get("id")), "temp_on_c": on, "temp_off_c": off, "updated_by": u["sub"], "updated_at": iso(now())}, ["chal_id", "partition_id"])
    elif what == "fan":
        i = pid(b.get("id"))
        s = sb.select("fan_settings", chal_id=f"eq.{chal}", partition_id=f"eq.{i}", limit=1)
        if val not in (0, 1) or not s or s[0]["fan_mode"] != "MANUAL": raise Err(400, "Switch the partition to Manual first.")
        sb.insert("device_commands", {"chal_id": chal, "device_type": "FAN", "partition_id": i, "command": "ON" if val else "OFF", "requested_by": u["sub"]})
    elif what == "cmode":
        if val not in ("AUTO", "MANUAL"): raise Err(400, "Invalid command.")
        put("device_settings", {"chal_id": chal, "curtain_mode": val, "updated_by": u["sub"], "updated_at": iso(now())}, ["chal_id"])
    elif what == "pos":
        ds = sb.select("device_settings", chal_id=f"eq.{chal}", limit=1)
        if val not in ("OPEN", "CLOSED") or not ds or ds[0]["curtain_mode"] != "MANUAL": raise Err(400, "Switch the curtain to Manual first.")
        sb.insert("device_commands", {"chal_id": chal, "device_type": "CURTAIN", "command": "OPEN" if val == "OPEN" else "CLOSE", "requested_by": u["sub"]})
    else: raise Err(400, "Invalid command.")
    return {**snapshot(chal), "can_control": True}

# ---------- alerts ----------
@app.get("/alerts")
def alerts(chal_id: str = None, authorization: str = Header(None)):
    u, chal = user(authorization), uid(chal_id)
    access(u, chal)
    return sb.select("alerts", chal_id=f"eq.{chal}", resolved_at="is.null", order="created_at.desc", limit=20)

def evaluate_alerts(chal, i, r, s):
    open_ = {a["dedup_key"]: a for a in sb.select("alerts", chal_id=f"eq.{chal}", partition_id=f"eq.{i}", resolved_at="is.null")}
    rules = [("HIGH_TEMP", "critical", r["temperature_c"] >= s["temp_on_c"] + 5, "High temperature", r["temperature_c"]),
             ("HIGH_GAS", "warning", r["mq135_raw"] > GAS_LIMIT, "High gas level", r["mq135_raw"]),
             ("HIGH_HUM", "warning", r["humidity_pct"] > HUM_LIMIT, "High humidity", r["humidity_pct"])]
    for typ, sev, active, title, value in rules:
        key = f"{typ}:{i}"
        if active and key not in open_:
            sb.insert("alerts", {"chal_id": chal, "partition_id": i, "alert_type": typ, "severity": sev, "title": f"{title} in partition {i}",
                                 "message": f"{title}: {value}", "metadata": {"value": value}, "dedup_key": key})
        elif not active and key in open_:
            sb.update("alerts", {"resolved_at": iso(now())}, id=f"eq.{open_[key]['id']}")

# ---------- device (ESP32) ----------
def config(chal):
    sets = sb.select("fan_settings", chal_id=f"eq.{chal}", order="partition_id.asc")
    ds = sb.select("device_settings", chal_id=f"eq.{chal}", limit=1)
    return {"fans": [{"partition_id": s["partition_id"], "mode": s["fan_mode"], "temp_on_c": s["temp_on_c"], "temp_off_c": s["temp_off_c"]} for s in sets],
            "curtain_mode": ds[0]["curtain_mode"] if ds else "AUTO"}

@app.post("/device/readings")
def readings(b: dict, x_device_key: str = Header(None)):
    device(x_device_key)
    chal, i = uid(b.get("chal_id")), pid(b.get("partition_id"))
    row = {"chal_id": chal, "partition_id": i, "temperature_c": num(b.get("temperature_c"), -40, 100), "humidity_pct": num(b.get("humidity_pct"), 0, 100),
           "mq135_raw": int(num(b.get("mq135_raw"), 0, 1023)), "fan_on": bool(b.get("fan_on"))}
    sb.insert("sensor_readings", row)
    cfg = config(chal)
    s = next((f for f in cfg["fans"] if f["partition_id"] == i), {"temp_on_c": 30.0})
    evaluate_alerts(chal, i, row, s)
    return cfg

@app.post("/device/curtain")
def curtain_reading(b: dict, x_device_key: str = Header(None)):
    device(x_device_key)
    chal = uid(b.get("chal_id"))
    pos, motor = b.get("curtain_position", "UNKNOWN"), b.get("motor_status", "STOPPED")
    if pos not in ("OPEN", "CLOSED", "UNKNOWN") or motor not in ("OPENING", "CLOSING", "STOPPED"): raise Err(400, "Invalid reading.")
    sb.insert("curtain_readings", {"chal_id": chal, "rain_detected": bool(b.get("rain_detected")), "rain_known": bool(b.get("rain_known")), "curtain_position": pos, "motor_status": motor})
    return config(chal)

@app.get("/device/commands")
def pending(chal_id: str = None, x_device_key: str = Header(None)):
    device(x_device_key)
    chal = uid(chal_id)
    rows = sb.select("device_commands", chal_id=f"eq.{chal}", status="eq.PENDING", expires_at=f"gt.{iso(now())}", order="created_at.asc")
    for r in rows: sb.update("device_commands", {"status": "PROCESSING"}, id=f"eq.{r['id']}")
    return [{"id": r["id"], "device_type": r["device_type"], "partition_id": r["partition_id"], "command": r["command"]} for r in rows]

@app.post("/device/commands/{cid}/ack")
def ack(cid: str, b: dict, x_device_key: str = Header(None)):
    device(x_device_key)
    ok = b.get("status") == "EXECUTED"
    sb.update("device_commands", {"status": "EXECUTED" if ok else "FAILED", "executed_at": iso(now()), "error_message": None if ok else str(b.get("error", ""))[:200]}, id=f"eq.{cid}")
    return {"ok": True}

# ---------- batches and shelf life ----------
@app.get("/batches")
def batches(chal_id: str = None, authorization: str = Header(None)):
    u, chal = user(authorization), uid(chal_id)
    access(u, chal)
    rows = sb.select("batches", chal_id=f"eq.{chal}", status="not.in.(SOLD,SPOILED,CLOSED)", order="created_at.desc")
    def pred(b):
        p = sb.select("ml_predictions", batch_id=f"eq.{b['id']}", order="created_at.desc", limit=1)
        return {**b, "prediction": p[0] if p else None}
    return list(pool.map(pred, rows))

@app.post("/batches")
def add_batch(b: dict, authorization: str = Header(None)):
    u, chal = user(authorization), uid(b.get("chal_id"))
    access(u, chal, True)
    code, variety = str(b.get("batch_code", "")).strip()[:40], str(b.get("variety", "")).strip()[:40]
    if not code or not variety: raise Err(400, "Enter the batch code and variety.")
    qty = num(b.get("initial_quantity_kg"), 0.001, 10_000_000)
    price = b.get("purchase_price_per_kg")
    scores = {k: num(b[k], 0, 1) for k in ("initial_quality_score", "curing_score") if b.get(k) not in (None, "")}   # optional model inputs
    harvest = b.get("harvest_date") or None
    if harvest and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(harvest)): raise Err(400, "Invalid value.")
    return sb.insert("batches", {"chal_id": chal, "partition_id": pid(b.get("partition_id")), "batch_code": code, "variety": variety, "harvest_date": harvest,
                                 "initial_quantity_kg": qty, "current_quantity_kg": qty, "purchase_price_per_kg": num(price, 0, 100000) if price not in (None, "") else None, "created_by": u["sub"], **scores})[0]

@app.post("/batches/{bid}/record")
def record(bid: str, b: dict, authorization: str = Header(None)):
    u, bid = user(authorization), uid(bid)
    rows = sb.select("batches", id=f"eq.{bid}", limit=1)
    if not rows: raise Err(404, "Not found")
    x = rows[0]; access(u, x["chal_id"], True)
    sold, spoiled = num(b.get("sold_kg") or 0, 0, 1e9), num(b.get("spoiled_kg") or 0, 0, 1e9)
    left = float(x["current_quantity_kg"]) - sold - spoiled
    if left < 0: raise Err(400, "More than the quantity in store.")
    patch = {"current_quantity_kg": left, "sold_quantity_kg": float(x["sold_quantity_kg"]) + sold, "spoiled_quantity_kg": float(x["spoiled_quantity_kg"]) + spoiled, "updated_at": iso(now())}
    if left == 0: patch.update(status="SOLD" if patch["sold_quantity_kg"] >= patch["spoiled_quantity_kg"] else "SPOILED", closed_at=iso(now()))
    return sb.update("batches", patch, id=f"eq.{bid}")[0]

# ---------- health + ML proxy ----------
@app.get("/health")
def health():
    try: sb.select("chals", select="id", limit=1)
    except Exception: raise Err(503, "Database unreachable")
    return {"ok": True, "sms": "twilio" if otp.configured() else "dev" if os.getenv("DEMO_OTP") == "1" else "not configured"}

_hc = {"t": 0.0, "v": None}
@app.get("/health/detail")
def health_detail():
    """Public status for the header light: is the API up, and are the database and ML service reachable? No secrets.
    Cached for 5 seconds so many open tabs cost almost nothing."""
    if _hc["v"] and time.time() - _hc["t"] < 5: return _hc["v"]
    def db():
        try: sb.select("chals", select="id", limit=1); return True
        except Exception: return False
    def mlup():
        try: return httpx.get(f"{ML}/meta", timeout=2).status_code < 500
        except Exception: return False
    a, b = pool.submit(db), pool.submit(mlup)
    v = {"ok": True, "db": a.result(), "ml": b.result(), "sms": "twilio" if otp.configured() else "dev" if os.getenv("DEMO_OTP") == "1" else "none"}
    _hc.update(t=time.time(), v=v)
    return v

@app.api_route("/{path:path}", methods=["GET", "POST"])
async def ml(path: str, req: Request):
    if path not in ("meta", "predict/price", "predict/storage-health", "chat"): raise Err(404, "Not found")
    try:
        async with httpx.AsyncClient(timeout=60) as c:
            r = await c.request(req.method, f"{ML}/{path}", content=await req.body(), headers={"content-type": "application/json"})
    except httpx.HTTPError: raise Err(502, "ML service is not running")
    return Response(r.content, r.status_code, media_type=r.headers.get("content-type"))