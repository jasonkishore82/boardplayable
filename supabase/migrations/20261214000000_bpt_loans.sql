-- Loans: what a player owes the bank, and their loans with friends. Times are ms since 1970.
-- See backend/app/bpt.py.
alter table public.bpt_accounts add column loan bigint not null default 0 check (loan >= 0);
alter table public.bpt_accounts add column loan_at bigint;
alter table public.bpt_accounts add column friend_loans jsonb not null default '[]';

-- A friend loan changes two players' rows, and both must be written or neither. This writes each row only if it
-- is still at the version the API read, and raises bpt_stale otherwise, which undoes every row in the call.
create function public.bpt_save_many(rows jsonb) returns void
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

-- Only the API, with the service role key, may call it.
revoke execute on function public.bpt_save_many(jsonb) from public, anon, authenticated;
