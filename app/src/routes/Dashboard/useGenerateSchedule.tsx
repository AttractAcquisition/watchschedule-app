import { useEffect, useRef, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { supabase } from '../../lib/supabase'

interface Replacement {
  requires_manual_consent: true
  start_date: string
  end_date: string
  token: string
  watches: { date: string; lane: string; name: string }[]
}
type Result = Replacement | {
  requires_manual_consent?: false
  schedule_id?: string
  requires_pin_consent?: boolean
}

const day = (date: string) => format(parseISO(date), 'EEE d MMM yyyy')

// All generation entry points use the same server-issued challenge. Cancelling
// resolves the pending call without a second request or a success redirect.
export function useGenerateSchedule() {
  const [pending, setPending] = useState<Replacement | null>(null)
  const answer = useRef<((ok: boolean) => void) | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; answer.current?.(false) }
  }, [])
  useEffect(() => { if (pending) dialog.current?.showModal() }, [pending])

  function respond(ok: boolean) {
    setPending(null)
    answer.current?.(ok)
    answer.current = null
  }

  async function generate(regenerate: boolean) {
    let token: string | undefined
    while (mounted.current) {
      const { data, error } = await supabase.functions.invoke<Result>('generate-schedule', {
        body: { regenerate, ...(token ? { replace_manual: token } : {}) },
      })
      if (error || !data) throw error ?? new Error('No schedule response')
      if (!data.requires_manual_consent) {
        if (!data.schedule_id && !data.requires_pin_consent) throw new Error('Schedule not saved')
        return data
      }
      if (!mounted.current || !data.token || data.token === token) throw new Error('Review the schedule again.')
      setPending(data)
      const approved = await new Promise<boolean>(resolve => { answer.current = resolve })
      if (!approved) return null
      token = data.token
    }
    return null
  }
  const confirmation = pending && (
    <dialog ref={dialog} aria-labelledby="replace-watches-title" onCancel={e => { e.preventDefault(); respond(false) }}
      className="m-auto w-[92%] max-w-lg rounded-ws-lg border border-ws-line bg-ws-steel p-ws-5 text-ws-text shadow-ws-lg backdrop:bg-ws-navy-deep/80">
      <p className="ws-eyebrow">Review before generating</p>
      <h3 id="replace-watches-title" className="mt-ws-2 font-display text-ws-lg">Replace manual watches?</h3>
      <p className="mt-ws-2 text-ws-sm text-ws-text-muted">
        The new schedule runs from {day(pending.start_date)} to {day(pending.end_date)}.
        It will replace these assignments and recalculate fairness. Watches outside this range stay in place.
      </p>
      <ul className="my-ws-4 max-h-[40vh] divide-y divide-ws-line overflow-y-auto rounded-ws-sm bg-ws-navy-deep px-ws-3">
        {pending.watches.map((w, i) => <li key={i} className="flex flex-wrap items-center justify-between gap-ws-2 py-ws-2 text-ws-sm">
          <span><span className="block text-ws-gold">{day(w.date)}</span>{w.lane}</span>
          <strong>{w.name}</strong>
        </li>)}
      </ul>
      <div className="flex flex-wrap justify-end gap-ws-3 text-ws-sm">
        <button autoFocus type="button" className="rounded-ws-sm border border-ws-line-strong px-ws-3 py-ws-2" onClick={() => respond(false)}>Keep watches</button>
        <button type="button" className="rounded-ws-sm bg-ws-gold px-ws-3 py-ws-2 font-semibold text-ws-text-on-gold" onClick={() => respond(true)}>Replace and generate</button>
      </div>
    </dialog>
  )
  return { generate, confirmation }
}
