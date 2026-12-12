"""OTP via Twilio Verify (Twilio generates, sends and checks the code).
If Twilio is not configured and DEMO_OTP=1, a local code is generated and shown on screen (development only)."""
import os, time, hmac, hashlib, secrets, httpx

_demo, _last = {}, {}
COOLDOWN = 30

class Wait(Exception): pass

def _cfg(): return [os.getenv(k, "") for k in ("TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_VERIFY_SERVICE_SID")]
def configured(): return all(_cfg())
def _h(phone, code): return hmac.new(os.getenv("APP_JWT_SECRET", "x").encode(), f"{phone}:{code}".encode(), hashlib.sha256).hexdigest()

def start(phone):
    """phone in E.164. Returns a demo code (dev mode) or None. Raises Wait / RuntimeError."""
    now = time.time()
    if now - _last.get(phone, 0) < COOLDOWN: raise Wait()
    if configured():
        sid, tok, svc = _cfg()
        r = httpx.post(f"https://verify.twilio.com/v2/Services/{svc}/Verifications", auth=(sid, tok), data={"To": phone, "Channel": "sms"}, timeout=20)
        if r.status_code >= 400: raise RuntimeError(f"Twilio {r.status_code}: {r.text[:200]}")
        _last[phone] = now
        return None
    if os.getenv("DEMO_OTP") == "1":
        code = f"{secrets.randbelow(900000) + 100000}"
        _demo[phone] = [_h(phone, code), now + 300, 0]
        _last[phone] = now
        print(f"[DEV OTP] {phone}: {code}", flush=True)
        return code
    raise RuntimeError("Twilio is not configured (set TWILIO_* in server/.env)")

def check(phone, code):
    if configured():
        sid, tok, svc = _cfg()
        r = httpx.post(f"https://verify.twilio.com/v2/Services/{svc}/VerificationCheck", auth=(sid, tok), data={"To": phone, "Code": code}, timeout=20)
        return r.status_code == 200 and r.json().get("status") == "approved"
    o = _demo.get(phone)
    if not o or time.time() > o[1] or o[2] >= 5: return False
    o[2] += 1
    ok = hmac.compare_digest(_h(phone, code), o[0])
    if ok: del _demo[phone]
    return ok
