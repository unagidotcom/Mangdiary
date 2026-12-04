begin;

drop policy if exists "Circle members can receive typing signals" on realtime.messages;
create policy "Circle members can receive typing signals"
on realtime.messages for select to authenticated
using (
  realtime.messages.extension = 'broadcast'
  and exists (
    select 1 from public.circle_members as member
    where member.user_id = (select auth.uid())
      and member.left_at is null
      and (select realtime.topic()) = 'mangdiary-circle-typing:' || member.circle_id::text
  )
);

drop policy if exists "Circle members can send typing signals" on realtime.messages;
create policy "Circle members can send typing signals"
on realtime.messages for insert to authenticated
with check (
  realtime.messages.extension = 'broadcast'
  and exists (
    select 1 from public.circle_members as member
    where member.user_id = (select auth.uid())
      and member.left_at is null
      and (select realtime.topic()) = 'mangdiary-circle-typing:' || member.circle_id::text
  )
);

commit;
