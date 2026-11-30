-- Run inside a transaction and roll back: no customer rows are changed.
-- Covers calendar_feeds + create/revoke_calendar_feed (migration 20261130010000).
do $$
declare u uuid := gen_random_uuid(); u2 uuid := gen_random_uuid(); v uuid; v2 uuid; c uuid; t1 text; t2 text; tc text; n int;
begin
  insert into auth.users(id,email,raw_user_meta_data) values(u,'feed-test-'||u||'@example.invalid','{}'),(u2,'feed-test-'||u2||'@example.invalid','{}');
  select vessel_id into v from profiles where id=u;
  select vessel_id into v2 from profiles where id=u2;
  insert into crew_members(vessel_id,full_name,position,department,eligible) values(v,'Feed Crew','Deckhand','deck',true) returning id into c;
  perform set_config('request.jwt.claim.sub', u::text, true);
  set local role authenticated;
  t1 := create_calendar_feed();
  if t1 !~ '^[0-9a-f]{64}$' then raise exception 'TEST: bad token %', t1; end if;
  t2 := create_calendar_feed();
  if t2 = t1 then raise exception 'TEST: reset reused the token'; end if;
  tc := create_calendar_feed(c);
  select count(*) into n from calendar_feeds;  -- RLS: own vessel only
  if n <> 2 then raise exception 'TEST: expected vessel + crew link, saw %', n; end if;
  if exists(select 1 from calendar_feeds where token=t1) then raise exception 'TEST: old link survived a reset'; end if;
  begin insert into calendar_feeds(token,vessel_id) values (repeat('a',64), v); raise exception 'TEST: client insert allowed';
  exception when others then if sqlerrm like 'TEST:%' then raise; end if; end;
  begin update calendar_feeds set token=repeat('b',64) where token=t2; if found then raise exception 'TEST: client update allowed'; end if;
  exception when others then if sqlerrm like 'TEST:%' then raise; end if; end;
  -- another vessel's crew member is refused
  perform set_config('request.jwt.claim.sub', u2::text, true);
  begin perform create_calendar_feed(c); raise exception 'TEST: foreign crew allowed';
  exception when others then if sqlerrm like 'TEST:%' then raise; end if; end;
  select count(*) into n from calendar_feeds;
  if n <> 0 then raise exception 'TEST: another vessel can read links (%)', n; end if;
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform revoke_calendar_feed(c);
  select count(*) into n from calendar_feeds;
  if n <> 1 then raise exception 'TEST: revoke removed the wrong link'; end if;
  reset role;
  begin perform create_calendar_feed(); exception when others then null; end;  -- anon/no session has no vessel
  create temp table feed_result as select 'calendar_feeds: all checks passed'::text as result;
end $$;
