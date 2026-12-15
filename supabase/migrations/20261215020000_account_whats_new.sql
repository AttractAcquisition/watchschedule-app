-- Only the signed-in user can claim a release. Simultaneous logins arbitrate
-- through the primary key, without exposing other accounts' activity.
create table public.whats_new_seen (
  user_id uuid not null references auth.users(id) on delete cascade,
  release_date date not null,
  primary key(user_id, release_date)
);
alter table public.whats_new_seen enable row level security;
revoke all on public.whats_new_seen from public, anon, authenticated;

create function public.claim_whats_new(p_user_id uuid, p_release date)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_user_id is distinct from auth.uid() then
    raise exception 'Sign in again' using errcode = '42501';
  end if;
  insert into public.whats_new_seen(user_id, release_date)
  values (auth.uid(), p_release) on conflict do nothing;
  return found;
end $$;
revoke all on function public.claim_whats_new(uuid,date) from public, anon;
grant execute on function public.claim_whats_new(uuid,date) to authenticated;
