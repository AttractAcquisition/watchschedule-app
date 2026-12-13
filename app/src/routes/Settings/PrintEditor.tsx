import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { format } from 'date-fns'
import { useAuth } from '../../auth/AuthGate'
import { supabase } from '../../lib/supabase'
import { useDashboardData } from '../Dashboard/useDashboardData'
import { SchedulePrintDoc } from '../Dashboard/PrintDocuments'
import { PRINT_FORMATS } from '../Dashboard/PrintScheduleDialog'
import { defaults, pageOrientation, readLayout, type PrintLayout } from '../Dashboard/printLayout'
import { defaultPrintMonth, monthBounds, monthsWithRota } from '../Dashboard/printPeriod'

const field = 'mt-ws-1 block w-full rounded-ws-sm border border-ws-line bg-ws-steel-2 px-ws-3 py-ws-2 text-ws-sm text-ws-text'
const toggles = [
  ['centered', 'Center heading'], ['shading', 'Shade weekends and special days'],
  ['legend', 'Show legend'], ['timestamp', 'Show generation time'],
] as const

export function PrintEditor() {
  const { profile, session } = useAuth()
  const vesselId = profile?.vessel_id ?? undefined
  const { data, isError } = useDashboardData(vesselId)
  const { data: vessel } = useQuery({
    queryKey: ['vessel', vesselId],
    enabled: !!vesselId,
    queryFn: async () => (await supabase.from('vessels').select('name').eq('id', vesselId!).maybeSingle()).data,
  })
  const [draft, setDraft] = useState(() => readLayout(session?.user.user_metadata))
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.updateUser({ data: { print_layout: { ...draft, title: draft.title.trim() } } })
      if (error) throw error
    },
  })
  function change(patch: Partial<PrintLayout>) {
    save.reset()
    setDraft({ ...draft, ...patch })
  }
  const month = defaultPrintMonth(data ? monthsWithRota(data.scheduledDates, data.assignments) : [], format(new Date(), 'yyyy-MM-dd'))
  const landscape = pageOrientation(draft, draft.format) === 'landscape'
  const [short, long] = draft.paper === 'A4' ? [210, 297] : [216, 279]
  const width = landscape ? long : short
  const height = landscape ? short : long
  const preview = useRef<HTMLDivElement>(null)
  const [available, setAvailable] = useState(0)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width))
    observer.observe(preview.current!)
    return () => observer.disconnect()
  }, [])

  return (
    <section className="rounded-ws-md border border-ws-line bg-ws-steel p-ws-4">
      <p className="ws-eyebrow">Schedule</p>
      <h2 className="mt-ws-1 font-display text-ws-lg font-semibold">Customize print layout</h2>
      <p className="mt-ws-1 text-ws-sm text-ws-text-muted">Save your defaults for Dashboard printing and PDF exports. You can still switch formats when printing.</p>
      <fieldset disabled={save.isPending} className="mt-ws-4 min-w-0 space-y-ws-3 text-ws-sm">
        <div className="grid grid-cols-3 gap-ws-2">
          {PRINT_FORMATS.map(f => (
            <button key={f.value} type="button" aria-pressed={draft.format === f.value} onClick={() => change({ format: f.value })}
              className="rounded-ws-sm border border-ws-line py-ws-2 aria-pressed:border-ws-gold aria-pressed:bg-ws-gold-ghost aria-pressed:text-ws-gold">{f.label}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-ws-3 sm:grid-cols-4">
          <label>Title<input className={field} value={draft.title} maxLength={48} placeholder="Watch schedule" onChange={e => change({ title: e.target.value })} /></label>
          <label>Paper<select className={field} value={draft.paper} onChange={e => change({ paper: e.target.value as PrintLayout['paper'] })}>
            <option>A4</option><option>Letter</option>
          </select></label>
          <label>Orientation<select className={field} value={draft.orientation} onChange={e => change({ orientation: e.target.value as PrintLayout['orientation'] })}>
            <option value="auto">Automatic</option><option value="portrait">Portrait</option><option value="landscape">Landscape</option>
          </select></label>
          <label>Text size<select className={field} value={draft.density} onChange={e => change({ density: e.target.value as PrintLayout['density'] })}>
            <option value="compact">Compact</option><option value="standard">Standard</option><option value="large">Large</option>
          </select></label>
        </div>
        <div className="flex flex-wrap gap-ws-3">
          {toggles.map(([key, label]) => <label key={key} className="flex items-center gap-ws-2">
            <input type="checkbox" className="accent-ws-gold" checked={draft[key]} onChange={e => change({ [key]: e.target.checked })} />{label}
          </label>)}
        </div>
        <div className="flex flex-wrap items-center gap-ws-3">
          <button type="button" className="rounded-ws-sm bg-ws-gold px-ws-4 py-ws-2 font-semibold text-ws-text-on-gold" onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : 'Save layout'}</button>
          <button type="button" onClick={() => change(defaults)}>Reset to defaults</button>
          {save.isSuccess && <span role="status" className="text-ws-seagreen">Layout saved.</span>}
          {save.isError && <span role="alert" className="text-ws-alert">Could not save layout. Please try again.</span>}
        </div>
      </fieldset>
      <p className="mb-ws-2 mt-ws-5 text-ws-xs text-ws-text-muted">Live preview · {draft.paper} {landscape ? 'landscape' : 'portrait'} · Page breaks depend on printer settings.</p>
      <div ref={preview} className="ws-proof overflow-auto">
        {data ? (
          <div style={{ width: width + 'mm', zoom: available ? available * 25.4 / (96 * width) : 1, '--proof-height': height + 'mm' } as React.CSSProperties}>
            <SchedulePrintDoc data={data} vesselName={vessel?.name ?? 'Vessel'} layout={draft} format={draft.format} period={monthBounds(month)} />
          </div>
        ) : isError ? 'Unable to load the schedule preview.' : 'Loading preview…'}
      </div>
    </section>
  )
}
