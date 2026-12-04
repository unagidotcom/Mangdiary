begin;

do $$
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then
    raise exception 'Supabase Realtime database Broadcast is not available in this project.';
  end if;
end;
$$;

drop policy if exists "Circle members can receive message signals" on realtime.messages;
create policy "Circle members can receive message signals"
on realtime.messages for select to authenticated
using (
  realtime.messages.extension = 'broadcast'
  and exists (
    select 1 from public.circle_members as member
    where member.user_id = (select auth.uid())
      and member.left_at is null
      and (select realtime.topic()) = 'mangdiary-circle-messages:' || member.circle_id::text
  )
);

create or replace function public.broadcast_circle_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Subscribers re-check current membership when reading the message body.
  perform realtime.send(
    jsonb_build_object('id', new.id),
    'message',
    'mangdiary-circle-messages:' || new.circle_id::text,
    true
  );
  return new;
exception when others then
  -- A Realtime problem must not reject the saved chat message.
  raise warning 'Dream Circle Broadcast failed (SQLSTATE %)', sqlstate;
  return new;
end;
$$;

revoke all on function public.broadcast_circle_message() from public, anon, authenticated;

drop trigger if exists mangdiary_broadcast_circle_message on public.circle_messages;
create trigger mangdiary_broadcast_circle_message
after insert on public.circle_messages
for each row execute function public.broadcast_circle_message();

commit;
