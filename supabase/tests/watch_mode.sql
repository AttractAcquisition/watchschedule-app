-- Run inside a transaction and roll back: no customer rows are changed.
-- Covers set_watch_mode (migration 20261128040000): Solo/Dual/Triple as a free choice.
do $$
declare u uuid := gen_random_uuid(); v uuid; msg text;
 cfg jsonb := '{"horizon_weeks":2,"schedule_start_date":"2026-12-01","include_weekends":true,"weekday_rotation_anchor":0,"weekend_rotation_anchor":0,"weekend_structure":"per_day"}';
begin
  insert into auth.users(id,email,raw_user_meta_data) values(u,'mode-test-'||u||'@example.invalid','{}');
  select vessel_id into v from profiles where id=u;
  perform set_config('request.jwt.claim.sub', u::text, true);
  set local role authenticated;
  perform save_watch_configuration(cfg,'[{"departments":["deck"]},{"departments":["interior"]}]');
  begin perform set_watch_mode('solo'); raise exception 'TEST: solo allowed with 2 lanes';
  exception when others then if sqlerrm like 'TEST:%' then raise; end if; msg := sqlerrm; end;
  if msg not like 'Solo Watch runs 1 watch lane. You run 2%' then raise exception 'TEST: bad message: %', msg; end if;
  perform set_watch_mode('dual');
  if (select product_tier::text from profiles where id=u) <> 'dual' then raise exception 'TEST: profile not dual'; end if;
  if (select tier::text from watch_settings where vessel_id=v) <> 'dual' then raise exception 'TEST: settings not dual'; end if;
  begin update profiles set product_tier='solo' where id=u; raise exception 'TEST: direct tier write allowed';
  exception when others then if sqlerrm like 'TEST:%' then raise; end if; end;
  begin update profiles set payment_status='canceled' where id=u; raise exception 'TEST: direct payment write allowed';
  exception when others then if sqlerrm like 'TEST:%' then raise; end if; end;
  perform set_watch_mode('triple');
  if (select product_tier::text from profiles where id=u) <> 'triple' then raise exception 'TEST: back to triple failed'; end if;
  raise notice 'watch_mode: all checks passed (%)', msg;
end $$;
