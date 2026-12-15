-- Additive rollout. No historical roster or fairness rows are rewritten.
alter table public.crew_members
  add column signed_off_on date,
  add column service_breaks jsonb not null default '[]',
  add constraint signoff_after_join check (signed_off_on is null or signed_off_on >= available_from);
alter table public.watch_settings
  add column min_rest_days smallint not null default 2 check (min_rest_days between 0 and 6),
  add column weekly_watch_cap smallint not null default 3 check (weekly_watch_cap between 1 and 7);
alter table public.vessels add column leave_changed_at timestamptz,
  add column leave_warning_dismissed_at timestamptz;

create function public.note_leave_change() returns trigger language plpgsql
security definer set search_path = '' as $$
begin
  update public.vessels set leave_changed_at = clock_timestamp()
    where id = case when tg_op = 'DELETE' then old.vessel_id else new.vessel_id end;
  return null;
end $$;
create trigger leave_notice after insert or update or delete on public.crew_leave
  for each row execute function public.note_leave_change();

-- Check as owner even where row policies hide a superseded schedule.
create function public.protect_crew_service() returns trigger language plpgsql
security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.vessels where id = old.vessel_id) then return old; end if;
  if old.signed_off_on is not null or old.service_breaks <> '[]'::jsonb
    or exists (select 1 from public.watch_assignments where crew_id = old.id)
    or exists (select 1 from public.fairness_events where crew_id = old.id)
    or exists (select 1 from public.fairness_ledger where crew_id = old.id)
    or exists (select 1 from public.vessel_fairness where crew_id = old.id)
    or exists (select 1 from public.crew_leave where crew_member_id = old.id)
    or exists (select 1 from public.watch_pins where crew_member_id = old.id)
    or exists (select 1 from public.rota_seed s where s.vessel_id = old.vessel_id
      and (s.baseline ? old.id::text or s.records @> jsonb_build_array(jsonb_build_object('crew_id', old.id))))
    or exists (select 1 from public.schedules s where s.vessel_id = old.vessel_id
      and s.rota_snapshot->'opportunities' @> jsonb_build_array(jsonb_build_object('crew_id',old.id)))
  then raise exception 'Service history is protected. Sign off this crew member instead.'; end if;
  return old;
end $$;
create trigger protect_service before delete on public.crew_members
  for each row execute function public.protect_crew_service();

create function public.record_return() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.service_breaks is distinct from old.service_breaks then
    raise exception 'Service breaks are maintained automatically';
  end if;
  if old.signed_off_on is not null and new.signed_off_on is null then
    if old.signed_off_on + 1 < current_date then
      new.service_breaks := old.service_breaks || jsonb_build_array(
        jsonb_build_object('start',old.signed_off_on + 1,'end',current_date - 1));
    end if;
  end if;
  return new;
end $$;
create trigger crew_return before update on public.crew_members
  for each row execute function public.record_return();

-- Keep the existing lane validation and owner lock in the same transaction.
alter function public.save_watch_configuration(jsonb,jsonb) rename to save_configuration_lanes;
revoke all on function public.save_configuration_lanes(jsonb,jsonb) from public, anon, authenticated;
create function public.save_watch_configuration(p_settings jsonb,p_lanes jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.save_configuration_lanes(p_settings,p_lanes);
  if p_settings ? 'min_rest_days' or p_settings ? 'weekly_watch_cap' then
    update public.watch_settings w set
      min_rest_days = coalesce((p_settings->>'min_rest_days')::smallint,w.min_rest_days),
      weekly_watch_cap = coalesce((p_settings->>'weekly_watch_cap')::smallint,w.weekly_watch_cap)
    from public.profiles p join public.vessels v on v.id=p.vessel_id
    where p.id=auth.uid() and v.owner_id=p.id and w.vessel_id=v.id;
    if not found then raise exception 'Missing vessel settings'; end if;
  end if;
end $$;
revoke all on function public.save_watch_configuration(jsonb,jsonb) from public,anon;
grant execute on function public.save_watch_configuration(jsonb,jsonb) to authenticated;

-- Published scores pre-dating this rollout keep the original interpretation.
-- Every scoring RPC replaces rows, including imports and restored versions.
alter table public.vessel_fairness add column calculation_version smallint not null default 2;
alter table public.vessel_fairness alter column calculation_version set default 3;
