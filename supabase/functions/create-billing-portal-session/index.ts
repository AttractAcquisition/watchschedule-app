// create-billing-portal-session — DISABLED (28 November 2026): Watch Schedule is free.
//
// Payments are switched off and every account is active on the top plan
// (migration 20261128030000_free_plan.sql). This endpoint now refuses every
// call with a plain message, so an old browser tab or bookmarked button can
// never reach Stripe. The previous Stripe implementation is in git history
// (git log -- supabase/functions/create-billing-portal-session) should paid plans return.
import { handlePreflight, json } from '../_shared/cors.ts'

Deno.serve(req => {
  const pre = handlePreflight(req)
  if (pre) return pre
  return json(req, { error: 'Watch Schedule is free — there is nothing to pay.', payments_disabled: true }, 410)
})
