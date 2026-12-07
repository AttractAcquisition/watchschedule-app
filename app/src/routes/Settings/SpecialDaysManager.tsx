// SpecialDaysManager — captain-managed special days and holidays (docs/special-days.md).
// A special day weighs more than an ordinary day in the fairness maths, so whoever
// stands Christmas is not also handed an unfair share of everything else.
// Client-RW, vessel-scoped (the charter_periods pattern). Christmas Day and New
// Year's Eve are there from the start and can be removed. Changes apply the next
// time scores are calculated (a regenerate or a manual change).
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, PartyPopper, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthGate'
import {
  SPECIAL_WEIGHT_DEFAULT, SPECIAL_WEIGHT_MAX, describeSpecialDay, validateSpecialDay, type SpecialDay,
} from '../../lib/specialDays'

const field = 'mt-ws-1 rounded-ws-sm border border-ws-line bg-ws-steel-3 px-ws-2 py-ws-1 text-ws-sm text-ws-text placeholder:text-ws-text-faint focus:border-ws-gold focus:outline-none'

export function SpecialDaysManager() {
  const { profile } = useAuth()
  const vesselId = profile?.vessel_id ?? undefined
  const qc = useQueryClient()
  const key = ['special-days', vesselId]

  const { data: days, isLoading } = useQuery({
    queryKey: key,
    enabled: !!vesselId,
    queryFn: async () => {
      const { data, error } = await supabase.from('special_days').select('id,name,month,day,year,weight').eq('vessel_id', vesselId!).order('month').order('day')
      if (error) throw error
      return (data ?? []).map((d) => ({ ...d, weight: Number(d.weight) })) as SpecialDay[]
    },
  })

  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const [yearly, setYearly] = useState(true)
  const [weight, setWeight] = useState(String(SPECIAL_WEIGHT_DEFAULT))
  const [error, setError] = useState<string | null>(null)
  // the settings list and the dashboard (calendar + print shading) both read this
  const invalidate = () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ['dashboard', vesselId] }) }

  const addM = useMutation({
    mutationFn: async () => {
      const [y, m, d] = date.split('-').map(Number)
      const { error } = await supabase.from('special_days').insert({ vessel_id: vesselId!, name: name.trim(), month: m, day: d, year: yearly ? null : y, weight: Number(weight) })
      if (error) throw error
    },
    onSuccess: () => { setName(''); setDate(''); setYearly(true); setWeight(String(SPECIAL_WEIGHT_DEFAULT)); setError(null); invalidate() },
    onError: (e) => setError(String((e as { message?: string })?.message ?? '').includes('special_days_unique_date') ? 'That day is already on the list.' : 'Could not add the special day.'),
  })
  const weightM = useMutation({
    mutationFn: async ({ id, w }: { id: string; w: number }) => { const { error } = await supabase.from('special_days').update({ weight: w }).eq('id', id); if (error) throw error },
    onSuccess: () => { setError(null); invalidate() }, onError: () => setError('Could not change the weight.'),
  })
  const deleteM = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from('special_days').delete().eq('id', id); if (error) throw error },
    onSuccess: invalidate, onError: () => setError('Could not remove the special day.'),
  })

  const errors = validateSpecialDay({ name, date, weight: Number(weight) })
  const busy = addM.isPending || weightM.isPending || deleteM.isPending

  return (
    <section className="rounded-ws-md border border-ws-line bg-ws-steel p-ws-5 shadow-ws-md">
      <div className="flex items-center gap-ws-2">
        <PartyPopper className="h-4 w-4 text-ws-gold" strokeWidth={1.5} aria-hidden />
        <div>
          <p className="ws-eyebrow">— Special days</p>
          <h2 className="mt-ws-1 font-display text-ws-md font-semibold text-ws-offwhite">Special days and holidays</h2>
        </div>
      </div>
      <p className="mt-ws-2 text-ws-sm text-ws-text-muted">
        A watch on a special day counts for more than an ordinary one, so the rota stays fair for whoever stands it. Weight 1.5 means half as heavy again as a normal weekday watch. It is added on top of the usual weekend and Friday weights.
        Changes apply the next time you regenerate or change a watch.
      </p>

      <form
        onSubmit={(e) => { e.preventDefault(); if (!Object.keys(errors).length) addM.mutate() }}
        className="mt-ws-4 flex flex-wrap items-end gap-ws-2 rounded-ws-sm border border-ws-line bg-ws-steel-2 p-ws-3"
      >
        <div className="flex-1">
          <label htmlFor="sd_name" className="block text-ws-xs text-ws-text-muted">Name</label>
          <input id="sd_name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. Owner's birthday" className={`${field} w-full`} />
        </div>
        <div>
          <label htmlFor="sd_date" className="block text-ws-xs text-ws-text-muted">Date</label>
          <input id="sd_date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field} />
        </div>
        <div>
          <label htmlFor="sd_weight" className="block text-ws-xs text-ws-text-muted">Weight</label>
          <input id="sd_weight" type="number" step="0.1" min="1.1" max={SPECIAL_WEIGHT_MAX} value={weight} onChange={(e) => setWeight(e.target.value)} className={`${field} w-20`} />
        </div>
        <label className="flex items-center gap-ws-2 pb-ws-1 text-ws-sm text-ws-text-muted">
          <input type="checkbox" checked={yearly} onChange={(e) => setYearly(e.target.checked)} /> Every year
        </label>
        <button type="submit" disabled={busy || Object.keys(errors).length > 0} className="flex items-center gap-ws-2 rounded-ws-sm bg-ws-gold px-ws-3 py-ws-2 text-ws-sm font-semibold text-ws-text-on-gold transition-all hover:bg-ws-gold-bright disabled:bg-ws-steel-3 disabled:text-ws-text-faint">
          {addM.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden />} Add special day
        </button>
      </form>

      {error && <p role="alert" className="mt-ws-3 text-ws-sm text-ws-alert">{error}</p>}

      <div className="mt-ws-4 space-y-ws-2">
        {isLoading ? (
          <p className="flex items-center gap-ws-2 text-ws-sm text-ws-text-muted"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading special days…</p>
        ) : days && days.length > 0 ? (
          days.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-ws-3 rounded-ws-sm border border-ws-line bg-ws-steel-2 px-ws-4 py-ws-3">
              <div className="min-w-0">
                <p className="truncate text-ws-sm font-medium text-ws-text">{d.name}</p>
                <p className="mt-ws-1 font-mono text-ws-xs text-ws-text-muted">{describeSpecialDay(d)}</p>
              </div>
              <div className="flex items-center gap-ws-2">
                <label className="flex items-center gap-ws-1 text-ws-xs text-ws-text-muted">
                  Weight
                  <input
                    aria-label={`Weight for ${d.name}`} type="number" step="0.1" min="1.1" max={SPECIAL_WEIGHT_MAX} defaultValue={d.weight}
                    onBlur={(e) => { const w = Number(e.target.value); if (w > 1 && w <= SPECIAL_WEIGHT_MAX && w !== d.weight) weightM.mutate({ id: d.id, w }) }}
                    className={`${field} mt-0 w-16`}
                  />
                </label>
                <button type="button" disabled={busy} onClick={() => deleteM.mutate(d.id)} aria-label={`Remove ${d.name}`} className="rounded-ws-sm p-ws-1 text-ws-text-muted transition-all hover:bg-ws-steel-3 hover:text-ws-alert">
                  <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden />
                </button>
              </div>
            </div>
          ))
        ) : (
          <p className="text-ws-sm text-ws-text-faint">No special days. Add one to give a day extra weight in the rota.</p>
        )}
      </div>
    </section>
  )
}
