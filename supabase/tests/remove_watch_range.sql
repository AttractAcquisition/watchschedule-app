-- Run inside a transaction and roll back: no customer rows are changed.
-- Covers apply_rota_restore's remove_range / undo_removal (migration 20261128050000).
do $$
declare u uuid := gen_random_uuid(); v uuid; lane uuid; crew uuid; gen uuid; rem uuid; rev bigint; msg text; res jsonb;
 cfg jsonb := '{"horizon_weeks":2,"schedule_start_date":"2099-01-01","include_weekends":true,"weekday_rotation_anchor":0,"weekend_rotation_anchor":0,"weekend_structure":"per_day"}';
begin
  insert into auth.users(id,email,raw_user_meta_data) values(u,'remove-test-'||u||'@example.invalid','{}');
  select vessel_id into v from profiles where id=u;
  perform set_config('request.jwt.claim.sub', u::text, true);
  set local role authenticated;
  perform save_watch_configuration(cfg,'[{"departments":["deck"]}]');
  reset role;
  select id into lane from watch_lanes where vessel_id=v and active limit 1;
  insert into crew_members(vessel_id,full_name,position,department,eligible) values(v,'Test Crew','Deckhand','deck',true) returning id into crew;
  insert into schedules(vessel_id,start_date,end_date,horizon_weeks,is_current,engine_version,rota_snapshot)
    values(v,'2098-12-01','2099-02-28',13,true,2,'{"lanes":[]}') returning id into gen;
  insert into watch_assignments(schedule_id,vessel_id,lane_id,crew_id,watch_date,day_type,is_friday)
    values(gen,v,lane,crew,'2099-01-15','weekday',false);

  -- The client can never call it.
  set local role authenticated;
  begin perform apply_rota_restore(v,0,'{"action":"remove_range"}'); raise exception 'TEST: authenticated may call the RPC';
  exception when others then if sqlerrm like 'TEST:%' then raise; end if; end;
  reset role;

  select rota_revision into rev from vessels where id=v;
  begin perform apply_rota_restore(v,rev,'{"action":"remove_range","start_date":"2026-11-01","end_date":"2026-12-31"}'); raise exception 'TEST: past start allowed';
  exception when others then if sqlerrm like 'TEST:%' then raise; end if; msg := sqlerrm; end;
  if msg <> 'Watches already stood cannot be removed here.' then raise exception 'TEST: bad message %', msg; end if;
  begin perform apply_rota_restore(v,rev,'{"action":"remove_range","start_date":"2099-01-01","end_date":"2099-04-02"}'); raise exception 'TEST: 92 days allowed';
  exception when others then if sqlerrm like 'TEST:%' then raise; end if; end;
  begin perform apply_rota_restore(v,rev+5,'{"action":"remove_range","start_date":"2099-01-01","end_date":"2099-01-31"}'); raise exception 'TEST: stale revision allowed';
  exception when others then if sqlerrm like 'TEST:%' then raise; end if; end;

  res := apply_rota_restore(v,rev,'{"action":"remove_range","start_date":"2099-01-01","end_date":"2099-01-31","removed_watches":1}');
  rem := (res->>'schedule_id')::uuid;
  if not exists(select 1 from schedules where id=rem and not is_current and start_date='2099-01-01' and end_date='2099-01-31' and (rota_snapshot->>'removed')::boolean and (rota_snapshot->>'removed_watches')::int=1 and horizon_weeks=5)
    then raise exception 'TEST: removal row wrong'; end if;
  if not (select is_current from schedules where id=gen) then raise exception 'TEST: live schedule changed'; end if;
  if (select count(*) from watch_assignments where schedule_id=gen) <> 1 then raise exception 'TEST: a watch was deleted'; end if;
  if (select rota_revision from vessels where id=v) <> rev+1 then raise exception 'TEST: revision not bumped'; end if;

  begin perform apply_rota_restore(v,rev+1,jsonb_build_object('action','undo_removal','source_schedule_id',gen)); raise exception 'TEST: undo deleted a real version';
  exception when others then if sqlerrm like 'TEST:%' then raise; end if; end;
  insert into watch_assignments(schedule_id,vessel_id,lane_id,crew_id,watch_date,day_type,is_friday) values(rem,v,lane,crew,'2099-01-20','weekday',false);
  begin perform apply_rota_restore(v,rev+1,jsonb_build_object('action','undo_removal','source_schedule_id',rem)); raise exception 'TEST: undo dropped recorded watches';
  exception when others then if sqlerrm like 'TEST:%' then raise; end if; end;
  delete from watch_assignments where schedule_id=rem;
  perform apply_rota_restore(v,rev+1,jsonb_build_object('action','undo_removal','source_schedule_id',rem));
  if exists(select 1 from schedules where id=rem) then raise exception 'TEST: removal not undone'; end if;
  if not exists(select 1 from schedules where id=gen and is_current) then raise exception 'TEST: undo touched the live schedule'; end if;
  create temp table rm_result as select 'remove_watch_range: all checks passed'::text as result;
end $$;
