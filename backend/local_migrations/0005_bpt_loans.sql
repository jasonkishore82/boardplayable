-- Loans: what a player owes the bank, and their loans with friends as JSON text (jsonb in Supabase, see
-- 20261214000000_bpt_loans.sql). Times are ms since 1970. See app/bpt.py.
alter table bpt_accounts add column loan integer not null default 0 check (loan >= 0);
alter table bpt_accounts add column loan_at integer;
alter table bpt_accounts add column friend_loans text not null default '[]';
