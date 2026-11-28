-- Watch Schedule is free (28 November 2026). Payments are switched off.
--
-- Every server path — the Edge Functions (rota_data.rotaContext) and the RPCs —
-- admits a caller only when profiles.payment_status = 'active', and plan limits
-- come from profiles.product_tier. Rather than unpick that check from a dozen
-- places, every account is simply ACTIVE on the TOP tier: 'triple' allows one to
-- three watch lanes, so it is a superset of every plan and every existing lane
-- configuration stays valid. The gate stays in place, unchanged, should paid
-- plans ever return.
--
-- 1. New sign-ups start active on 'triple' (column defaults + bootstrap trigger).
-- 2. Existing profiles are moved to active/'triple', and watch_settings.tier
--    follows, so no vessel sees the "your plan changed — reconfigure" prompt
--    (that prompt fires when the two disagree).
-- 3. stripe_* columns are left as historical record. The stripe-webhook function
--    no longer writes payment_status, so cancelling the remaining Stripe
--    subscriptions cannot lock anybody out.
--
-- Runs as the migration role (no JWT), so trg_block_gate — which guards these
-- columns against CLIENT writes only — does not fire.

alter table profiles alter column payment_status set default 'active';
alter table profiles alter column product_tier set default 'triple';

create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  insert into public.vessels (owner_id)
  values (new.id)
  on conflict (owner_id) do nothing
  returning id into v_id;

  -- If the vessel already existed (idempotent re-run), fetch its id.
  if v_id is null then
    select id into v_id from public.vessels where owner_id = new.id;
  end if;

  insert into public.profiles (id, vessel_id, email, payment_status, product_tier)
  values (new.id, v_id, new.email, 'active', 'triple')
  on conflict (id) do nothing;

  return new;
end;
$$;
revoke execute on function handle_new_user() from public, anon, authenticated;

update profiles
   set payment_status = 'active', product_tier = 'triple'
 where payment_status is distinct from 'active' or product_tier is distinct from 'triple';

update watch_settings set tier = 'triple' where tier is distinct from 'triple';
