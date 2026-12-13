-- BPT balances, one row per player. Only the API reads and writes them, with the service role key, so the
-- table has row level security on and no policies: signed-in users cannot touch it directly.
-- Times are ms since 1970. See backend/app/bpt.py.
create table public.bpt_accounts (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  bank            bigint not null check (bank >= 0),
  wallet          bigint not null default 0 check (wallet >= 0),
  savings         bigint not null default 0 check (savings >= 0),
  saved_at        bigint,
  pin_hash        text,
  pin_salt        text,
  wrong_pins      integer not null default 0,
  pin_wait_until  bigint not null default 0,
  open_until      bigint not null default 0,
  history         jsonb not null default '[]',
  version         integer not null default 0,
  updated_at      timestamptz not null default now()
);

alter table public.bpt_accounts enable row level security;
