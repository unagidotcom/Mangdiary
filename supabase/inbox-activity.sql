begin;

create or replace function public.get_mangdiary_inbox()
returns table (
  id uuid,
  type text,
  title text,
  body text,
  related_match_id uuid,
  related_entry_id uuid,
  created_at timestamptz,
  unread_count integer,
  unread_match_ids uuid[]
)
language sql
stable
security invoker
set search_path = ''
as $$
  with notices as (
    select n.id, n.user_id, n.type, n.title, n.body, n.is_read, n.related_match_id, n.related_entry_id, n.created_at
    from public.notifications n where n.user_id = (select auth.uid())
    union all
    select last_message.id, (select auth.uid()), 'message', 'Dream Circle', left(last_message.content, 90),
      true, c.related_match_id, null::uuid, last_message.created_at
    from public.dream_circles c
    join lateral (
      select message.id, message.content, message.created_at from public.circle_messages message
      where message.circle_id = c.id
      order by message.created_at desc, message.id desc limit 1
    ) last_message on true
    where c.related_match_id is not null
      and not exists (
        select 1 from public.notifications n where n.user_id = (select auth.uid())
          and n.type = 'message' and n.related_match_id = c.related_match_id
      )
  ), source as (
    select n.*,
      case when n.type = 'dream_match' then 'matches' when n.type = 'message' then 'whispers' else 'activity' end as bucket,
      case
        when n.type = 'dream_match' and m.entry_a_id is not null and m.entry_b_id is not null
          then least(m.entry_a_id, m.entry_b_id)::text || ':' || greatest(m.entry_a_id, m.entry_b_id)::text
        when n.type in ('dream_match', 'message') then n.related_match_id::text
        else n.id::text
      end as item_key
    from notices n
    left join public.dream_matches m on n.type in ('dream_match', 'message') and m.id = n.related_match_id
    where (n.type <> 'message' or (m.consent_a = 'accepted' and m.consent_b = 'accepted'
      and m.share_a_entry_id is not null and m.share_b_entry_id is not null))
      and (n.type <> 'dream_match' or (m.id is not null and
        case when m.user_a_id = n.user_id then m.consent_a else m.consent_b end = 'pending'))
  ), grouped as (
    select s.*,
      row_number() over (partition by s.bucket, s.item_key order by s.created_at desc, s.id desc) as group_rank,
      (count(*) filter (where not s.is_read) over (partition by s.bucket, s.item_key))::integer as unseen,
      array_agg(s.id) filter (where s.type = 'dream_match' and not s.is_read)
        over (partition by s.bucket, s.item_key) as match_ids
    from source s
  ), ranked as (
    select g.*, row_number() over (partition by g.bucket order by g.created_at desc, g.id desc) as tab_rank
    from grouped g where g.group_rank = 1
  )
  select r.id, r.type, r.title, r.body, r.related_match_id, r.related_entry_id, r.created_at,
    r.unseen, coalesce(r.match_ids, '{}'::uuid[])
  from ranked r
  where r.unseen > 0 or r.tab_rank <= 30
  order by r.created_at desc, r.id desc;
$$;

revoke all on function public.get_mangdiary_inbox() from public, anon;
grant execute on function public.get_mangdiary_inbox() to authenticated;

create or replace function public.notify_journal_entry_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if btrim(coalesce(old.reflection, '')) = '' and btrim(coalesce(new.reflection, '')) <> '' then
    insert into public.notifications (user_id, type, title, body, related_entry_id)
    values (new.user_id, 'reflection_ready', 'Your reflection is ready', 'Entry from ' || new.entry_date::text, new.id);
  end if;

  if btrim(coalesce(old.image_url, '')) = '' and btrim(coalesce(new.image_url, '')) <> '' then
    insert into public.notifications (user_id, type, title, body, related_entry_id)
    values (new.user_id, 'memory_image', 'Memory image generated', 'Entry from ' || new.entry_date::text, new.id);
  end if;

  return new;
end;
$$;

revoke all on function public.notify_journal_entry_activity() from public, anon, authenticated;

drop trigger if exists mangdiary_notify_entry_activity on public.journal_entries;
create trigger mangdiary_notify_entry_activity
after update of reflection, image_url on public.journal_entries
for each row execute function public.notify_journal_entry_activity();

commit;
