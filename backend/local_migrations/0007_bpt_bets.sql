-- Bets: stakes held for rounds being played, as JSON text (jsonb in Supabase, see 20261216010000_bpt_bets.sql).
-- See hold_bet and settle_bet in app/bpt.py.
alter table bpt_accounts add column held text not null default '[]';
