-- Disposable fixture. Run with the full migration history on a local database.
begin;
do $$
declare u uuid := gen_random_uuid(); v uuid; c uuid;
begin
 insert into auth.users(id,email,raw_user_meta_data) values(u,u||'@example.invalid','{}');
 update profiles set payment_status='active',product_tier='solo' where id=u;
 perform set_config('request.jwt.claim.sub',u::text,true);
 select vessel_id into v from profiles where id=u;
 perform save_watch_configuration(jsonb_build_object('min_rest_days',1,'weekly_watch_cap',4,'schedule_start_date',current_date,'horizon_weeks',4,'include_weekends',true,'weekday_rotation_anchor',0,'weekend_rotation_anchor',0,'weekend_structure','sat_sun_block'),'[{"departments":["deck"]}]');
 assert exists(select 1 from watch_settings where vessel_id=v and min_rest_days=1 and weekly_watch_cap=4);
 insert into crew_members(vessel_id,full_name,position,department,available_from) values(v,'Example','Deckhand','deck',current_date-15) returning id into c;
 insert into crew_leave(vessel_id,crew_member_id,start_date,end_date) values(v,c,current_date,current_date+6);
 assert exists(select 1 from vessels where id=v and leave_changed_at is not null);
 begin
 delete from crew_members where id=c;
 raise exception 'unprotected';
 exception when raise_exception then
 if sqlerrm not like 'Service history%' then raise; end if;
 end;
 update crew_members set signed_off_on=current_date-4 where id=c;
 update crew_members set signed_off_on=null where id=c;
 assert exists(select 1 from crew_members where id=c and jsonb_array_length(service_breaks)=1);
 assert exists(select 1 from crew_leave where crew_member_id=c);
 insert into crew_members(vessel_id,full_name,position,department,available_from) values(v,'Unused','Deckhand','deck',current_date) returning id into c;
 delete from crew_members where id=c;
 assert not exists(select 1 from crew_members where id=c);
end $$;
rollback;
