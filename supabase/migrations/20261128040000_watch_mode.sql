-- Solo, Dual or Triple Watch — the captain's free choice (28 November 2026).
--
-- Watch Schedule is free (20261128030000_free_plan.sql), which put every account
-- on 'triple'. The owner wants the three watch modes kept as a CHOICE, just with
-- no payment. product_tier still means exactly what it did — how many watch lanes
-- the vessel may run (solo 1, dual 2, triple 3) — but the captain now sets it.
--
-- product_tier is a gate column: trg_block_gate refuses any client-session change
-- to it, and that trigger fires inside a SECURITY DEFINER RPC too (auth.uid() is
-- still set). So the RPC raises a transaction-local flag, and the guard lets
-- product_tier — and only product_tier — through while that flag is on.
-- payment_status and the stripe_* columns stay locked exactly as before.
--
-- Switching DOWN below the lanes the vessel actually runs is refused, so
-- generation (validateLanes) can never be left broken by a mode change; the
-- captain reduces lanes in Watch configuration first. watch_settings.tier moves
-- with product_tier so the "your plan changed" reconciliation prompt stays quiet.

create or replace function block_gate_column_writes() returns trigger as $$
begin
  if (new.payment_status is distinct from old.payment_status)
     or (new.product_tier is distinct from old.product_tier
         and coalesce(current_setting('app.watch_mode_change', true), '') <> 'on')
     or (new.stripe_customer_id is distinct from old.stripe_customer_id)
     or (new.stripe_subscription_id is distinct from old.stripe_subscription_id)
  then
     raise exception 'gate columns are server-managed';
  end if;
  return new;
end;
$$ language plpgsql set search_path = '';

create or replace function set_watch_mode(p_tier product_tier) returns void
language plpgsql security definer set search_path = public as $$
declare
  v uuid;
  lanes int;
  cap int := case p_tier when 'solo' then 1 when 'dual' then 2 when 'triple' then 3 end;
  label text := case p_tier when 'solo' then 'Solo' when 'dual' then 'Dual' when 'triple' then 'Triple' end;
begin
  if p_tier is null then raise exception 'Choose Solo, Dual or Triple Watch.'; end if;
  select vessel_id into v from profiles where id = auth.uid();
  if v is null then raise exception 'Account not found'; end if;
  perform 1 from vessels where id = v and owner_id = auth.uid() for update;
  if not found then raise exception 'Vessel not found'; end if;

  select count(*) into lanes from watch_lanes where vessel_id = v and active;
  if lanes > cap then
    raise exception '% Watch runs % watch lane%. You run % — remove % in Watch configuration first, then switch.',
      label, cap, case when cap = 1 then '' else 's' end, lanes, lanes - cap;
  end if;

  perform set_config('app.watch_mode_change', 'on', true);
  update profiles set product_tier = p_tier where id = auth.uid();
  perform set_config('app.watch_mode_change', '', true);
  update watch_settings set tier = p_tier where vessel_id = v;
end $$;

revoke all on function set_watch_mode(product_tier) from public, anon;
grant execute on function set_watch_mode(product_tier) to authenticated;
