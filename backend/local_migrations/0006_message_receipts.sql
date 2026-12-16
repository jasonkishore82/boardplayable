-- Delivery and read receipts, as in the Supabase migration 20261215000000_message_receipts.sql.
alter table messages add column delivered_at text;
alter table messages add column read_at text;

create index messages_unread_idx on messages (recipient_id, sender_id) where read_at is null;
