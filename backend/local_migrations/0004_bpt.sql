-- BPT balances, one row per player. Same columns as the Supabase migration 20261213000000_bpt.sql,
-- except that history is JSON text here and jsonb there. Times are ms since 1970. See app/bpt.py.
create table bpt_accounts (
  user_id         text primary key references users (id) on delete cascade,
  bank            integer not null check (bank >= 0),
  wallet          integer not null default 0 check (wallet >= 0),
  savings         integer not null default 0 check (savings >= 0),
  saved_at        integer,
  pin_hash        text,
  pin_salt        text,
  wrong_pins      integer not null default 0,
  pin_wait_until  integer not null default 0,
  open_until      integer not null default 0,
  history         text not null default '[]',
  version         integer not null default 0,
  updated_at      text not null
);
