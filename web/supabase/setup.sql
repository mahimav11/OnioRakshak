-- Run once in Supabase > SQL Editor, AFTER creating the tables from your schema.
-- Safe to re-run.
create unique index if not exists profiles_phone_key on public.profiles(phone);
create unique index if not exists storage_members_uq on public.storage_members(chal_id, user_id);
create index if not exists sensor_readings_latest on public.sensor_readings(chal_id, partition_id, recorded_at desc);
create index if not exists curtain_readings_latest on public.curtain_readings(chal_id, created_at desc);
create index if not exists device_commands_poll on public.device_commands(chal_id, status, created_at);
create index if not exists alerts_open on public.alerts(chal_id, partition_id) where resolved_at is null;
create unique index if not exists alerts_open_dedup on public.alerts(chal_id, dedup_key) where resolved_at is null;
create index if not exists batches_chal on public.batches(chal_id, status);
create index if not exists ml_predictions_latest on public.ml_predictions(batch_id, created_at desc);

-- Inputs the shelf-life model needs that are not sensor data (entered when a batch is added).
alter table public.batches add column if not exists initial_quality_score real check (initial_quality_score between 0 and 1);
alter table public.batches add column if not exists curing_score real check (curing_score between 0 and 1);

-- The backend uses the service-role key (bypasses RLS). Turning RLS on with no policies
-- means nobody can read your data with the public anon key.
alter table public.profiles enable row level security;
alter table public.chals enable row level security;
alter table public.storage_members enable row level security;
alter table public.sensor_readings enable row level security;
alter table public.curtain_readings enable row level security;
alter table public.device_commands enable row level security;
alter table public.device_settings enable row level security;
alter table public.fan_settings enable row level security;
alter table public.alerts enable row level security;
alter table public.alert_reads enable row level security;
alter table public.batches enable row level security;
alter table public.batch_observations enable row level security;
alter table public.ml_predictions enable row level security;
alter table public.market_forecasts enable row level security;