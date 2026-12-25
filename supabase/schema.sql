-- Run once in your Supabase project (SQL editor, or ask Claude to apply it with the Supabase connector).
-- Row level security is on with no policies: only your secret key (used by sync_garmin.py)
-- and the Supabase connector can read or write these tables.

create table if not exists public.garmin_daily (
  day              date primary key,
  steps            integer,
  resting_hr       integer,
  sleep_seconds    integer,
  body_battery_max integer,
  stress_avg       integer,
  hrv_avg          integer,   -- overnight HRV (ms); only HRV Status-capable watches
  hrv_status       text,
  respiration_avg  real,      -- overnight breaths/min
  raw              jsonb,
  synced_at        timestamptz default now()
);

create table if not exists public.garmin_activities (
  activity_id bigint primary key,
  start_time  timestamptz,
  type        text,
  name        text,
  distance_m  double precision,
  duration_s  double precision,
  avg_hr      integer,
  calories    double precision,
  raw         jsonb,
  synced_at   timestamptz default now()
);

create table if not exists public.food_log (
  id          bigint generated always as identity primary key,
  eaten_at    timestamptz not null,
  description text not null,
  tags        text[] not null default '{}',
  calories    integer,
  notes       text,
  created_at  timestamptz default now()
);
create index if not exists food_log_eaten_at_idx on public.food_log (eaten_at);

-- Upgrading an older install: add the newer columns.
alter table public.garmin_daily add column if not exists hrv_avg integer;
alter table public.garmin_daily add column if not exists hrv_status text;
alter table public.garmin_daily add column if not exists respiration_avg real;

alter table public.garmin_daily enable row level security;
alter table public.garmin_activities enable row level security;
alter table public.food_log enable row level security;

-- Second lock: the public API roles get no access at all, even if a policy is added by mistake.
revoke all on public.garmin_daily, public.garmin_activities, public.food_log from anon, authenticated;
