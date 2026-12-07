-- Special days and holidays (7 December 2026) — docs/special-days.md, fairness.md §3.1
--
-- A captain-configured list of days that weigh more than an ordinary day, so the
-- rota stays fair for whoever stands Christmas. Configuration INPUT, so it is
-- CLIENT-RW and vessel-scoped exactly like charter_periods; the engine only
-- ever READS it (loadRotaInputs). Christmas Day and New Year's Eve are seeded
-- once per vessel and can be deleted; nothing re-seeds them.

create table special_days (
  id          uuid primary key default gen_random_uuid(),
  vessel_id   uuid not null references vessels(id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  month       int  not null check (month between 1 and 12),
  day         int  not null check (day between 1 and 31),
  year        int  check (year between 2000 and 2100),          -- null = every year
  weight      numeric(3,2) not null default 1.5 check (weight > 1 and weight <= 3),
  created_at  timestamptz not null default now(),
  -- A real calendar date (29 Feb allowed: matched in leap years only).
  constraint special_day_real_date check (
    day <= case month when 2 then 29 when 4 then 30 when 6 then 30 when 9 then 30 when 11 then 30 else 31 end
  )
);
create index on special_days(vessel_id);
create unique index special_days_unique_date on special_days (vessel_id, month, day, coalesce(year, 0));

alter table special_days enable row level security;
create policy "special_days_rw_own_vessel" on special_days
  for all using (vessel_id = current_vessel_id())
  with check (vessel_id = current_vessel_id());

-- Presets for every existing vessel, once.
insert into special_days (vessel_id, name, month, day, weight)
select v.id, p.name, p.month, p.day, 1.5
  from vessels v
 cross join (values ('Christmas Day', 12, 25), ('New Year''s Eve', 12, 31)) as p(name, month, day)
on conflict do nothing;

-- ...and for every vessel created from now on. A trigger on vessels (not an
-- edit of handle_new_user) keeps this independent of the sign-up trigger.
create or replace function seed_special_days() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.special_days (vessel_id, name, month, day, weight)
  values (new.id, 'Christmas Day', 12, 25, 1.5), (new.id, 'New Year''s Eve', 12, 31, 1.5)
  on conflict do nothing;
  return new;
end;
$$;
revoke execute on function seed_special_days() from public, anon, authenticated;
create trigger seed_special_days after insert on vessels
  for each row execute function seed_special_days();
