-- Bets: stakes held for rounds being played. See hold_bet and settle_bet in backend/app/bpt.py.
-- Each entry is {key, amount, at, game}; a round is paid once, by removing its entry in the same write.
alter table public.bpt_accounts add column held jsonb not null default '[]';

-- The joint write now also writes the held stakes.
create or replace function public.bpt_save_many(rows jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  n integer;
begin
  for r in select * from jsonb_array_elements(rows) loop
    update public.bpt_accounts set
      bank = (r ->> 'bank')::bigint,
      wallet = (r ->> 'wallet')::bigint,
      savings = (r ->> 'savings')::bigint,
      saved_at = (r ->> 'saved_at')::bigint,
      pin_hash = r ->> 'pin_hash',
      pin_salt = r ->> 'pin_salt',
      wrong_pins = (r ->> 'wrong_pins')::integer,
      pin_wait_until = (r ->> 'pin_wait_until')::bigint,
      open_until = (r ->> 'open_until')::bigint,
      loan = (r ->> 'loan')::bigint,
      loan_at = (r ->> 'loan_at')::bigint,
      history = r -> 'history',
      friend_loans = r -> 'friend_loans',
      held = r -> 'held',
      version = version + 1,
      updated_at = now()
    where user_id = (r ->> 'user_id')::uuid and version = (r ->> 'version')::integer;
    get diagnostics n = row_count;
    if n <> 1 then
      raise exception 'bpt_stale';
    end if;
  end loop;
end;
$$;

revoke execute on function public.bpt_save_many(jsonb) from public, anon, authenticated;
