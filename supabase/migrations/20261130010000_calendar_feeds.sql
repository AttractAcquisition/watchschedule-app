-- Live calendar subscription links (30 November 2026, docs/print-and-export.md §4).
--
-- A captain adds one link to Apple Calendar, Outlook or Google Calendar and the
-- rota keeps itself up to date there: the calendar-feed Edge Function serves
-- the canonical rota as iCalendar whenever the app asks. A downloaded .ics is a
-- snapshot; this is the version that follows regenerations and removals.
--
-- The link IS the key: anyone holding it can read that rota, which is how every
-- calendar subscription works. So the token is long and random, there is one
-- per scope (the whole vessel, or one crew member's own watches), and resetting
-- replaces it — the old link stops working at once.
--
-- Written only through the two RPCs below (no client insert/update/delete
-- policy). Read by the owner for the Settings UI, and by calendar-feed with the
-- service role, which derives the vessel from the token and from nothing the
-- caller supplies.

create table if not exists calendar_feeds (
  token           text primary key,
  vessel_id       uuid not null references vessels(id) on delete cascade,
  crew_id         uuid references crew_members(id) on delete cascade,
  created_at      timestamptz not null default now(),
  last_fetched_at timestamptz,
  constraint calendar_feeds_token_shape check (token ~ '^[0-9a-f]{64}$')
);
-- One live link per scope: the vessel's, and one per crew member.
create unique index if not exists calendar_feeds_one_per_scope
  on calendar_feeds (vessel_id, coalesce(crew_id, '00000000-0000-0000-0000-000000000000'::uuid));

alter table calendar_feeds enable row level security;
drop policy if exists calendar_feeds_select_own on calendar_feeds;
create policy calendar_feeds_select_own on calendar_feeds for select to authenticated
  using (vessel_id in (select vessel_id from profiles where id = auth.uid()));
revoke insert, update, delete on calendar_feeds from anon, authenticated;

-- Create, or reset, the link for one scope. Returns the new token.
create or replace function create_calendar_feed(p_crew uuid default null) returns text
language plpgsql security definer set search_path = public as $$
declare
  v uuid;
  t text;
begin
  select vessel_id into v from profiles where id = auth.uid() and payment_status = 'active';
  if v is null then raise exception 'Account not found'; end if;
  if p_crew is not null and not exists (select 1 from crew_members where id = p_crew and vessel_id = v) then
    raise exception 'That crew member is not on this vessel.';
  end if;
  -- 64 hex characters from two v4 UUIDs: 244 random bits.
  t := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  delete from calendar_feeds where vessel_id = v and crew_id is not distinct from p_crew;
  insert into calendar_feeds (token, vessel_id, crew_id) values (t, v, p_crew);
  return t;
end $$;

-- Turn a link off. The calendar apps keep what they last fetched until they next look.
create or replace function revoke_calendar_feed(p_crew uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select vessel_id into v from profiles where id = auth.uid() and payment_status = 'active';
  if v is null then raise exception 'Account not found'; end if;
  delete from calendar_feeds where vessel_id = v and crew_id is not distinct from p_crew;
end $$;

revoke all on function create_calendar_feed(uuid) from public, anon;
revoke all on function revoke_calendar_feed(uuid) from public, anon;
grant execute on function create_calendar_feed(uuid) to authenticated;
grant execute on function revoke_calendar_feed(uuid) to authenticated;
