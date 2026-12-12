# OnioRakshak (React + FastAPI + Supabase + Twilio)

All dashboard numbers come from your Supabase tables. If a device has not sent data, the page shows "—" and "No data yet".

## 1. Supabase
1. Create the tables from schema.pdf (SQL Editor).
2. Run `supabase/setup.sql` (indexes + locks the tables so only the backend can read them).
3. Copy Project URL and the **service_role** key (Settings > API) into `server/.env`.

## 2. Twilio (OTP)
Twilio Console > Verify > Services > Create. Put Account SID, Auth Token and the Verify Service SID (VA...) in `server/.env`.
Trial accounts only text numbers you verified in the Twilio console (Phone Numbers > Verified Caller IDs). Add your own and examiner's number before the exam.
No Twilio yet? Set `DEMO_OTP=1`: the code is shown on screen (development only).

## 3. Run (Python 3.11+, Node 18+)
    cd server && pip install -r requirements.txt && cp .env.example .env   # edit .env
    uvicorn main:app --port 8001
    # new terminal, project root
    npm install && npm run dev        # http://localhost:5173  (proxy to :8001 is in vite.config.js)
ML service (prices, chat) stays on port 8000 as before. Tests: `cd server && pip install pytest && python -m pytest tests`.

## 4. Device (ESP32) API
All device calls send header `x-device-key: <DEVICE_KEY>`. `chal_id` is shown by `GET /chals` (or in Supabase table chals).
- `POST /device/readings`  {chal_id, partition_id 1-4, temperature_c, humidity_pct, mq135_raw, fan_on}  -> returns fan modes/thresholds + curtain_mode
- `POST /device/curtain`   {chal_id, rain_detected, rain_known, curtain_position OPEN|CLOSED|UNKNOWN, motor_status OPENING|CLOSING|STOPPED}
- `GET  /device/commands?chal_id=...` -> pending commands; then `POST /device/commands/{id}/ack` {status: EXECUTED|FAILED, error}
A device counts as online if it sent data within DEVICE_ONLINE_SECONDS (120). Alerts (temperature, gas, humidity) are created and cleared automatically from readings.
Shelf-life cards read table `ml_predictions`: your ML job must insert rows (chal_id, partition_id, batch_id, remaining_shelf_life_days, risk_level, model_version, data_source).

## 5. Videos and photos
Login plays `public/media/login.mp4` first if you add it, otherwise the Pexels onion clips from Landing.jsx. Control room banner: `public/images/control.jpg`. Login poster: `public/images/login.jpg`.
Free HD sources: pexels.com/videos, pixabay.com/videos (search "onion harvest", "onion field").
