-- Remove generated watches by window (28 November 2026).
--
-- Settings → Account gains "Remove watches": the same three window shapes the
-- regenerate dialog offers (weeks ahead, a month, a date range), e.g. "remove
-- January only". It is a fourth action on apply_rota_restore, beside the clear,
-- the restore and "make this the live schedule", and shares their shape: change
-- what owns the dates, then publish scores the ordinary replay computed.
--
-- Nothing is deleted. An empty schedule version covering exactly the window
-- wins those dates under the per-date winner rule, so they read as unscheduled
-- everywhere (calendar, fairness replay, retained tail, override, import). The
-- hidden version stays in Schedule History and can be made live again.
-- Same caps as generation: at most 91 days, and nothing already stood.
-- "Undo removal" deletes that empty version again — the one row this RPC ever
-- deletes, and only while it still holds no watches.
--
-- The function body is otherwise 20261124040000's verbatim (aliases ev/sc — never
-- alias a table with a declared variable's name).

create or replace function apply_rota_restore(p_vessel uuid, p_revision bigint, p_plan jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare
  rev bigint;
  action text;
  src uuid;
  sid uuid;
  copied int := 0;
  r_start date;
  r_end date;
begin
  select rota_revision into rev from vessels where id=p_vessel for update;
  if rev is distinct from p_revision then raise exception 'The rota changed while you were working. Please try again.'; end if;
  action := p_plan->>'action';

  if action = 'clear_calendar' then
    -- Fairness is derived from what is on the calendar, so the two move
    -- together: scores that describe watches nobody can see are worse than no
    -- scores. Both markers carry the SAME timestamp, which is how
    -- restore_calendar knows the fairness reset was this clear's doing and not
    -- an earlier, independent "Clear fairness history".
    update vessels set calendar_cleared_at=now(), fairness_reset_at=now() where id=p_vessel;
    delete from vessel_fairness where vessel_id=p_vessel;

  elsif action = 'restore_calendar' then
    update vessels set
      fairness_reset_at = case when fairness_reset_at is not distinct from calendar_cleared_at then null else fairness_reset_at end,
      calendar_cleared_at = null
    where id=p_vessel;

  elsif action = 'restore_version' then
    src := (p_plan->>'source_schedule_id')::uuid;
    if not exists(select 1 from schedules where id=src and vessel_id=p_vessel) then
      raise exception 'That schedule version does not belong to this vessel';
    end if;
    -- A restore must be visible on the calendar, so it cannot sit behind a
    -- clear marker that would hide it.
    update vessels set
      fairness_reset_at = case when fairness_reset_at is not distinct from calendar_cleared_at then null else fairness_reset_at end,
      calendar_cleared_at = null
    where id=p_vessel;
    update schedules set is_current=false where vessel_id=p_vessel and is_current;
    insert into schedules(vessel_id,start_date,end_date,horizon_weeks,is_current,engine_version,rota_snapshot,is_historical,restored_from)
      select vessel_id,start_date,end_date,horizon_weeks,true,engine_version,rota_snapshot,is_historical,src
      from schedules where id=src
      returning id into sid;
    insert into watch_assignments(schedule_id,vessel_id,lane_id,crew_id,watch_date,day_type,is_friday,is_manual)
      select sid,p_vessel,lane_id,crew_id,watch_date,day_type,is_friday,is_manual
      from watch_assignments where schedule_id=src and vessel_id=p_vessel;
    get diagnostics copied = row_count;
    insert into fairness_events(schedule_id,vessel_id,lane_id,crew_id,watch_date,reason_code,detail)
      select sid,p_vessel,lane_id,crew_id,watch_date,'version_restored',
             jsonb_build_object('restored_from',src,'watches',copied)
      from watch_assignments where schedule_id=sid limit 1;
  elsif action = 'remove_range' then
    -- Remove the generated watches in one window (28 November 2026). Nothing
    -- is deleted: a NEW, EMPTY version covering exactly the window is written,
    -- and the per-date winner rule ("the newest generation that actually covers
    -- the date") hands it those days. The calendar shows them empty, fairness
    -- stops counting them, and the next generation over them is newer still and
    -- simply wins. The version it hid stays in Schedule History untouched, and
    -- undo_removal below drops the empty version again. It is never is_current: the live
    -- schedule, its lanes and its exports stay as they were.
    r_start := (p_plan->>'start_date')::date;
    r_end := (p_plan->>'end_date')::date;
    if r_start is null or r_end is null or r_end < r_start then raise exception 'Choose a valid window to remove.'; end if;
    if r_end - r_start > 90 then raise exception 'A window covers at most 91 days (~3 months).'; end if;
    if r_start < current_date then raise exception 'Watches already stood cannot be removed here.'; end if;
    insert into schedules(vessel_id,start_date,end_date,horizon_weeks,is_current,engine_version,rota_snapshot,is_historical)
      values (p_vessel, r_start, r_end, least(13, greatest(1, ceil((r_end - r_start + 1) / 7.0)::int)), false, 2,
              jsonb_build_object('removed', true, 'removed_watches', coalesce((p_plan->>'removed_watches')::int, 0),
                                 'lanes', '[]'::jsonb, 'scheduled_dates', '[]'::jsonb, 'opportunities', '[]'::jsonb), false)
      returning id into sid;
  elsif action = 'undo_removal' then
    -- Undo: drop the empty version, and the per-date rule hands each day back
    -- to whichever generation owned it before (or to anything generated over
    -- it since). The row holds no watches by construction; if a past-watch
    -- record has since amended it, it is a real version and stays.
    src := (p_plan->>'source_schedule_id')::uuid;
    if not exists(select 1 from schedules where id=src and vessel_id=p_vessel and coalesce((rota_snapshot->>'removed')::boolean,false)) then
      raise exception 'That is not a removal on this vessel.';
    end if;
    if exists(select 1 from watch_assignments where schedule_id=src) then
      raise exception 'Watches have been recorded on those days since, so this removal can no longer be undone.';
    end if;
    delete from fairness_events where schedule_id=src;
    delete from schedules where id=src and vessel_id=p_vessel;
    sid := src;
  else
    raise exception 'Unknown restore action';
  end if;

  -- Scores arrive precomputed by the ordinary replay; this is never a second
  -- formula. A clear sends none, because there is nothing left to score.
  if jsonb_array_length(coalesce(p_plan->'scores','[]'::jsonb)) > 0 then
    delete from vessel_fairness where vessel_id=p_vessel;
    insert into vessel_fairness(vessel_id,crew_id,total_watches,weekday_watches,weekend_watches,friday_watches,weekday_opportunities,weekend_opportunities,friday_opportunities,last_watch_date,last_weekend_date,consecutive_run,fairness_score,deviation,balance,history_estimated)
    select p_vessel,sc.crew_id,sc.total_watches,sc.weekday_watches,sc.weekend_watches,sc.friday_watches,sc.weekday_opportunities,sc.weekend_opportunities,sc.friday_opportunities,sc.last_watch_date,sc.last_weekend_date,sc.consecutive_run,sc.fairness_score,sc.deviation,sc.balance,coalesce((p_plan->>'history_estimated')::boolean,false)
    from jsonb_to_recordset(p_plan->'scores') sc(crew_id uuid,total_watches int,weekday_watches int,weekend_watches int,friday_watches int,weekday_opportunities int,weekend_opportunities int,friday_opportunities int,last_watch_date date,last_weekend_date date,consecutive_run int,fairness_score numeric,deviation numeric,balance text)
    where exists(select 1 from crew_members c where c.id=sc.crew_id and c.vessel_id=p_vessel);
  end if;

  update vessels set rota_revision=rota_revision+1 where id=p_vessel;
  return jsonb_build_object('action',action,'schedule_id',sid,'watches_copied',copied);
end $$;
