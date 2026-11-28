// WatchModePicker (28 Nov 2026) — Solo, Dual or Triple Watch as a free choice.
//
// Watch Schedule is free, but the three watch modes stay: the captain picks how
// many watch lanes the vessel runs. product_tier is a server-managed gate column,
// so the switch goes through the set_watch_mode RPC (migration 20261128040000),
// which refuses to drop below the lanes the vessel already runs — reduce lanes in
// Watch configuration first. Shown in onboarding (before lanes are chosen) and in
// Settings → Plan. Tokens only (branding.md).
import { useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { queryClient } from '../../lib/queryClient'
import { useAuth } from '../../auth/AuthGate'
import { profileQueryKey } from '../../auth/useProfile'
import type { Tier } from './watchSettings'

export const WATCH_MODES: { tier: Tier; name: string; lanes: string; blurb: string }[] = [
  { tier: 'solo', name: 'Solo Watch', lanes: '1 watch lane', blurb: 'One rotation shared by all eligible crew.' },
  { tier: 'dual', name: 'Dual Watch', lanes: 'Up to 2 watch lanes', blurb: 'Two rotations running side by side, e.g. Watchkeeper + OOW.' },
  { tier: 'triple', name: 'Triple Watch', lanes: 'Up to 3 watch lanes', blurb: 'Deck, Interior and Engineering each on their own rotation.' },
]

export function WatchModePicker({ compact = false }: { compact?: boolean }) {
  const { session, profile } = useAuth()
  const userId = session?.user?.id
  const current = (profile?.product_tier ?? null) as Tier | null
  const [busy, setBusy] = useState<Tier | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const vesselId = profile?.vessel_id ?? undefined

  async function choose(tier: Tier) {
    if (tier === current || busy) return
    setBusy(tier); setError(null); setNotice(null)
    try {
      const { error } = await supabase.rpc('set_watch_mode', { p_tier: tier })
      if (error) throw error
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: profileQueryKey(userId) }),
        ...['watch_configuration', 'watch_settings_tier', 'dashboard'].map((k) => queryClient.invalidateQueries({ queryKey: [k, vesselId] })),
      ])
      setNotice(`Switched to ${WATCH_MODES.find((m) => m.tier === tier)!.name}.`)
    } catch (err) {
      setError(err && typeof err === 'object' && 'message' in err ? String(err.message) : 'Could not change the watch mode.')
    } finally { setBusy(null) }
  }

  return (
    <div>
      <div role="radiogroup" aria-label="Watch mode" className={`grid gap-ws-3 ${compact ? 'sm:grid-cols-3' : 'md:grid-cols-3'}`}>
        {WATCH_MODES.map((m) => {
          const selected = m.tier === current
          return (
            <button
              key={m.tier}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => choose(m.tier)}
              disabled={!!busy}
              className={[
                'flex min-w-0 flex-col rounded-ws-md border p-ws-4 text-left transition-colors disabled:cursor-wait',
                selected ? 'border-ws-gold bg-ws-gold-ghost' : 'border-ws-line bg-ws-steel-2 hover:border-ws-line-strong hover:bg-ws-steel-3',
              ].join(' ')}
            >
              <span className="flex items-center justify-between gap-ws-2">
                <span className="font-display text-ws-base font-semibold text-ws-offwhite">{m.name}</span>
                {busy === m.tier ? <Loader2 className="h-4 w-4 animate-spin text-ws-gold" aria-hidden />
                  : selected ? <Check className="h-4 w-4 text-ws-gold" strokeWidth={2} aria-hidden /> : null}
              </span>
              <span className="mt-ws-1 font-mono text-ws-xs uppercase tracking-ws-wide text-ws-gold">{m.lanes} · Free</span>
              {!compact && <span className="mt-ws-2 text-ws-sm text-ws-text-muted">{m.blurb}</span>}
            </button>
          )
        })}
      </div>
      {error && <p role="alert" className="mt-ws-3 text-ws-sm text-ws-alert">{error}</p>}
      {notice && <p role="status" className="mt-ws-3 text-ws-sm text-ws-ok">{notice}</p>}
    </div>
  )
}
