-- Onboarding details + referrals (7 December 2026) — docs/onboarding-referral.md
--
-- Adds the captain's contact number, every account's own referral code, who
-- referred them, and when they completed the details step. Referral columns
-- will carry a reward, so a client may not write them directly: they are set
-- only inside save_onboarding_details, which raises a transaction-local flag
-- the guard trigger checks (the set_watch_mode pattern).

alter table profiles
  add column if not exists phone text,
  add column if not exists referral_code text,
  add column if not exists referred_by uuid references profiles(id) on delete set null,
  add column if not exists details_completed_at timestamptz;

create unique index if not exists profiles_referral_code_unique
  on profiles (referral_code) where referral_code is not null;

-- 8 characters, no 0/O/1/I. Retries on the (vanishingly unlikely) collision.
create or replace function gen_referral_code() returns text
language plpgsql volatile set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text;
begin
  loop
    code := '';
    for i in 1..8 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.profiles where referral_code = code);
  end loop;
  return code;
end;
$$;
revoke execute on function gen_referral_code() from public, anon, authenticated;

-- Every new account gets a code. (Body otherwise identical to 20261128030000.)
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  insert into public.vessels (owner_id)
  values (new.id)
  on conflict (owner_id) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from public.vessels where owner_id = new.id;
  end if;

  insert into public.profiles (id, vessel_id, email, payment_status, product_tier, referral_code)
  values (new.id, v_id, new.email, 'active', 'triple', public.gen_referral_code())
  on conflict (id) do nothing;

  return new;
end;
$$;
revoke execute on function handle_new_user() from public, anon, authenticated;

-- Backfill one row at a time so each code sees the ones already issued.
do $$
declare r record;
begin
  for r in select id from profiles where referral_code is null loop
    update profiles set referral_code = gen_referral_code() where id = r.id;
  end loop;
end $$;

-- Guard: clients may not write the referral columns or the completion stamp.
create or replace function guard_profile_referral_columns() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null
     and coalesce(current_setting('app.profile_details_rpc', true), '') <> 'on'
     and (new.referral_code is distinct from old.referral_code
          or new.referred_by is distinct from old.referred_by
          or new.details_completed_at is distinct from old.details_completed_at)
  then
    raise exception 'Referral details are server-managed' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function guard_profile_referral_columns() from public, anon, authenticated;
create trigger guard_profile_referral_columns
  before update on profiles
  for each row execute function guard_profile_referral_columns();

create or replace function save_onboarding_details(
  p_full_name text, p_vessel_name text, p_phone text, p_referral_code text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  me profiles%rowtype;
  v_name text := regexp_replace(btrim(coalesce(p_full_name, '')), '\s+', ' ', 'g');
  v_vessel text := btrim(coalesce(p_vessel_name, ''));
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[\s().-]', '', 'g');
  v_code text := upper(btrim(coalesce(p_referral_code, '')));
  referrer uuid;
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  select * into me from profiles where id = uid;
  if not found then raise exception 'No profile' using errcode = 'P0002'; end if;

  if v_name !~ '^\S+( \S+)+$' or char_length(v_name) > 120 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if char_length(v_vessel) < 2 or char_length(v_vessel) > 120 then
    raise exception 'invalid_vessel_name' using errcode = '22023';
  end if;
  if v_phone !~ '^\+?[0-9]{7,15}$' then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;

  if v_code <> '' then
    select id into referrer from profiles where referral_code = v_code;
    if referrer is null then raise exception 'invalid_referral_code' using errcode = '22023'; end if;
    if referrer = uid then raise exception 'own_referral_code' using errcode = '22023'; end if;
  end if;

  perform set_config('app.profile_details_rpc', 'on', true);
  update profiles
     set full_name = v_name,
         phone = v_phone,
         details_completed_at = coalesce(details_completed_at, now()),
         referred_by = coalesce(referred_by, referrer)
   where id = uid;
  if me.vessel_id is not null then
    update vessels set name = v_vessel where id = me.vessel_id;
  end if;
  perform set_config('app.profile_details_rpc', 'off', true);
end;
$$;
revoke all on function save_onboarding_details(text, text, text, text) from public, anon;
grant execute on function save_onboarding_details(text, text, text, text) to authenticated;
