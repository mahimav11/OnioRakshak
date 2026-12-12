"""Connects your trained shelf-life model to Supabase.

For every active batch it builds the model's inputs from REAL data (latest + 24 h sensor readings of the batch's
partition, the batch's storage start date and its quality/curing scores), calls your ML service
(POST /predict/storage-health) and saves the answer in ml_predictions. Nothing is invented: if an input is
missing (no scores, no recent readings, too little history) the batch is skipped and the reason is printed.

Run once:   python ml_job.py --once
Keep running (every ML_JOB_INTERVAL_S, default 900 s):   python ml_job.py
"""
import os, sys, time
from datetime import datetime, timezone, timedelta, date
import httpx
from dotenv import load_dotenv
load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))
import sb

ML = os.getenv("ML_URL", "http://127.0.0.1:8000").rstrip("/")
STORAGE_MODE = os.getenv("ML_STORAGE_MODE", "Ventilated_ambient")   # how this storehouse is run; must be a value your model knows
MODEL_VERSION = os.getenv("ML_MODEL_VERSION", "storage-health")
MIN_HOURS = float(os.getenv("ML_MIN_HISTORY_HOURS", "1"))           # need at least this much sensor history (max 24)
MAX_AGE_S = float(os.getenv("ML_MAX_READING_AGE_S", "600"))         # latest reading must be this fresh
GAP_CAP_S = 900                                                     # a gap longer than 15 min (device offline) is not counted
RISK = {"Safe": "LOW", "Warning": "MEDIUM", "Critical": "CRITICAL"}
STATUS = {"Safe": "HEALTHY", "Warning": "ATTENTION", "Critical": "CRITICAL"}

class Skip(Exception): pass

def t(x): return datetime.fromisoformat(str(x).replace("Z", "+00:00"))

def window_stats(rows, now):
    """rows: ascending [{recorded_at, temperature_c, humidity_pct, mq135_raw}] from the last 24 h. Time-weighted."""
    tot = st = sh = sg = hot = wet = 0.0
    for i, r in enumerate(rows):
        nxt = t(rows[i + 1]["recorded_at"]) if i + 1 < len(rows) else now
        w = min(max((nxt - t(r["recorded_at"])).total_seconds(), 0), GAP_CAP_S)
        tot += w; st += w * r["temperature_c"]; sh += w * r["humidity_pct"]; sg += w * r["mq135_raw"]
        if r["temperature_c"] > 27: hot += w
        if r["humidity_pct"] > 65: wet += w
    if tot <= 0: raise Skip("no sensor history in the last 24 h")
    return {"hours": tot / 3600, "temp": st / tot, "hum": sh / tot, "gas": sg / tot, "hot_h": hot / tot * 24, "wet_h": wet / tot * 24}

def readings_24h(chal, part, now):
    since, out, off = (now - timedelta(hours=24)).isoformat(), [], 0
    while off < 30000:   # Supabase returns at most 1000 rows per request
        page = sb.select("sensor_readings", chal_id=f"eq.{chal}", partition_id=f"eq.{part}", recorded_at=f"gte.{since}",
                         order="recorded_at.asc", limit=1000, offset=off, select="recorded_at,temperature_c,humidity_pct,mq135_raw")
        out += page
        if len(page) < 1000: break
        off += 1000
    return out

def build_payload(b, rows, now):
    if b.get("initial_quality_score") is None or b.get("curing_score") is None:
        raise Skip("batch has no initial quality / curing score (add them when creating the batch)")
    if not rows: raise Skip("no sensor readings for this partition in the last 24 h")
    last = rows[-1]
    if (now - t(last["recorded_at"])).total_seconds() > MAX_AGE_S: raise Skip("latest reading is older than %d s (device offline?)" % MAX_AGE_S)
    s = window_stats(rows, now)
    if s["hours"] < MIN_HOURS: raise Skip("only %.1f h of sensor history, need %.1f h" % (s["hours"], MIN_HOURS))
    start = date.fromisoformat(str(b["storage_start_date"])[:10])
    return {"initial_quality_score": b["initial_quality_score"], "curing_score": b["curing_score"],
            "temperature_C": last["temperature_c"], "relative_humidity_pct": last["humidity_pct"], "mq135_gas_index": last["mq135_raw"],
            "avg_temperature_24h_C": round(s["temp"], 2), "avg_humidity_24h_pct": round(s["hum"], 2), "avg_mq135_24h": round(s["gas"], 2),
            "hours_temp_above_27C_24h": round(s["hot_h"], 2), "hours_RH_above_65pct_24h": round(s["wet_h"], 2),
            "storage_day": max(0, (now.date() - start).days), "variety": b["variety"], "storage_mode": STORAGE_MODE}

def predict(payload):
    r = httpx.post(f"{ML}/predict/storage-health", json=payload, timeout=60)
    if r.status_code >= 400: raise Skip(f"ML service said {r.status_code}: {r.text[:300]}")
    return r.json()

def save(b, p, source):
    probs = p.get("risk_probabilities") or {}
    risk = p.get("risk")
    row = {"chal_id": b["chal_id"], "partition_id": b["partition_id"], "batch_id": b["id"],
           "remaining_shelf_life_days": max(0.0, float(p["shelf_life_days"])), "risk_level": RISK.get(risk, "UNKNOWN"),
           "model_version": MODEL_VERSION, "data_source": source}
    if "Safe" in probs: row["spoilage_risk_pct"] = round(100 * (1 - float(probs["Safe"])), 1)   # chance the batch is NOT in the Safe class
    sb.insert("ml_predictions", row)
    if risk in STATUS and b["status"] in ("HEALTHY", "ATTENTION", "CRITICAL") and b["status"] != STATUS[risk]:
        sb.update("batches", {"status": STATUS[risk], "updated_at": datetime.now(timezone.utc).isoformat()}, id=f"eq.{b['id']}")
    return row

def run_once(source):
    now, done = datetime.now(timezone.utc), 0
    batches = sb.select("batches", status="not.in.(SOLD,SPOILED,CLOSED)", order="created_at.asc")
    print(f"[{now:%H:%M:%S}] {len(batches)} active batch(es)")
    for b in batches:
        tag = f"{b['batch_code']} (partition {b['partition_id']})"
        try:
            payload = build_payload(b, readings_24h(b["chal_id"], b["partition_id"], now), now)
            p = predict(payload)
            row = save(b, p, source)
            done += 1
            print(f"  OK   {tag}: {row['remaining_shelf_life_days']:.1f} days, risk {row['risk_level']}")
            for w in p.get("warnings") or []: print("       warning from model:", w)
        except Skip as e: print(f"  SKIP {tag}: {e}")
        except Exception as e: print(f"  FAIL {tag}: {e}")
    return done

if __name__ == "__main__":
    src = os.getenv("ML_DATA_SOURCE", "").upper()
    if src not in ("REAL", "SYNTHETIC", "HYBRID"):
        sys.exit("Set ML_DATA_SOURCE in server/.env to REAL, SYNTHETIC or HYBRID: what your model was trained on. It is shown next to every prediction, so answer truthfully.")
    if "--once" in sys.argv: run_once(src); sys.exit()
    every = int(os.getenv("ML_JOB_INTERVAL_S", "900"))
    while True:
        try: run_once(src)
        except Exception as e: print("run failed:", e)
        time.sleep(every)