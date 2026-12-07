-- Feedback widget (docs/feedback-widget.md). Server-only writes via RPC.
create table if not exists app_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  vessel_id uuid references vessels(id) on delete set null,
  usefulness smallint not null check (usefulness between 1 and 5),
  recommend smallint not null check (recommend between 1 and 5),
  comment text check (comment is null or char_length(comment) <= 2000),
  source text not null default 'widget' check (source in ('widget','whats_new')),
  created_at timestamptz not null default now()
);
create unique index if not exists app_feedback_one_per_user on app_feedback (user_id);

alter table app_feedback enable row level security;
drop policy if exists app_feedback_select_own on app_feedback;
create policy app_feedback_select_own on app_feedback for select to authenticated
  using (user_id = auth.uid());
revoke insert, update, delete on app_feedback from anon, authenticated;

create or replace function submit_feedback(
  p_usefulness int, p_recommend int, p_comment text default null, p_source text default 'widget'
) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_vessel uuid;
  v_comment text := nullif(btrim(coalesce(p_comment, '')), '');
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_usefulness is null or p_usefulness not between 1 and 5 then
    raise exception 'invalid_rating' using errcode = '22023';
  end if;
  if p_recommend is null or p_recommend not between 1 and 5 then
    raise exception 'invalid_rating' using errcode = '22023';
  end if;
  if v_comment is not null and char_length(v_comment) > 2000 then
    raise exception 'comment_too_long' using errcode = '22023';
  end if;
  if p_source not in ('widget','whats_new') then
    raise exception 'invalid_source' using errcode = '22023';
  end if;
  if exists (select 1 from app_feedback f where f.user_id = uid) then
    raise exception 'already_submitted' using errcode = '23505';
  end if;
  select pr.vessel_id into v_vessel from profiles pr where pr.id = uid;
  insert into app_feedback (user_id, vessel_id, usefulness, recommend, comment, source)
  values (uid, v_vessel, p_usefulness, p_recommend, v_comment, p_source);
end;
$$;
revoke all on function submit_feedback(int, int, text, text) from public, anon;
grant execute on function submit_feedback(int, int, text, text) to authenticated;
