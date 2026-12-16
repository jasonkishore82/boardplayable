-- Deleting an account also removes any sign-up or password-reset code still stored for its email. Those rows are keyed
-- by email (not by user), so the cascade from auth.users doesn't reach them; without this an email could be left behind.
-- Everything else (profile, friendships, invites, messages, stats, ratings, BPT) goes with the user by cascade.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  addr text;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  select lower(email) into addr from auth.users where id = auth.uid();
  if addr is not null then
    delete from public.email_otps where email in (addr, 'reset:' || addr);
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
