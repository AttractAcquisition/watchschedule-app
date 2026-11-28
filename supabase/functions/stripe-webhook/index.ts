// stripe-webhook — DISABLED (28 November 2026): Watch Schedule is free.
//
// Every account is active on the top plan (migration 20261128030000_free_plan.sql).
// This endpoint used to be the only writer of profiles.payment_status, so it
// MUST NOT run its old logic any more: when the remaining Stripe subscriptions
// are cancelled, Stripe sends customer.subscription.deleted, which the old code
// turned into payment_status = 'canceled' — locking that captain out of a free
// product. It now acknowledges every delivery with 200 (so Stripe stops
// retrying) and writes nothing. Nothing here is trusted or acted on, so the
// signature is no longer needed. The previous implementation is in git history
// (git log -- supabase/functions/stripe-webhook) should paid plans return.

Deno.serve(req => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  return new Response(JSON.stringify({ received: true, ignored: 'payments disabled' }), {
    status: 200, headers: { 'Content-Type': 'application/json' },
  })
})
