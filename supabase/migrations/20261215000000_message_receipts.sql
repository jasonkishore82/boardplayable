-- Delivery and read receipts for direct messages, shown as ticks in the chat:
-- one grey tick when sent, two grey ticks once the friend's app has received it, two green ticks once they read it.
alter table public.messages
  add column delivered_at timestamptz,
  add column read_at      timestamptz;

create index messages_unread_idx on public.messages (recipient_id, sender_id) where read_at is null;

-- The recipient's app calls this while it is open: everything sent to them so far has reached them.
-- Only the receipt columns of the caller's own incoming messages change, so the update policy stays closed.
create function public.mark_messages_delivered() returns void
language sql security definer set search_path = '' as $$
  update public.messages
     set delivered_at = now()
   where recipient_id = auth.uid() and delivered_at is null;
$$;

-- Called when the recipient has the chat with `friend` open: their messages are now read.
create function public.mark_messages_read(friend uuid) returns void
language sql security definer set search_path = '' as $$
  update public.messages
     set read_at = now(), delivered_at = coalesce(delivered_at, now())
   where recipient_id = auth.uid() and sender_id = friend and read_at is null;
$$;

revoke execute on function public.mark_messages_delivered() from public, anon;
revoke execute on function public.mark_messages_read(uuid) from public, anon;
grant execute on function public.mark_messages_delivered() to authenticated;
grant execute on function public.mark_messages_read(uuid) to authenticated;
