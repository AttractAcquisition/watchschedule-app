import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { format } from 'date-fns'
import { useAuth } from '../../auth/AuthGate'
import { supabase } from '../../lib/supabase'
import { useDashboardData } from '../Dashboard/useDashboardData'
import { SchedulePrintDoc } from '../Dashboard/PrintDocuments'
import { PRINT_FORMATS } from '../Dashboard/PrintScheduleDialog'
import { dataUrl, prepareLogo, usePrintLogo } from '../Dashboard/printLogo'
import { defaults, pageOrientation, paperSize, rowLimits, type PrintLayout } from '../Dashboard/printLayout'
import { defaultPrintMonth, monthBounds, monthsWithRota } from '../Dashboard/printPeriod'

const field = 'mt-ws-1 block w-full rounded-ws-sm border border-ws-line bg-ws-steel-2 px-ws-3 py-ws-2 text-ws-sm text-ws-text'
const toggles = [
  ['showTitle', 'Title'], ['showHeading', 'Heading'], ['showDates', 'Dates'],
  ['showLaneNames', 'Lane names in calendar header'],
  ['shading', 'Shade weekends and special days'],
  ['legend', 'Show legend'], ['timestamp', 'Show generation time'],
] as const

export function PrintEditor() {
  const { profile } = useAuth()
  const vesselId = profile?.vessel_id ?? undefined
  const { data, isError } = useDashboardData(vesselId)
  const { data: vessel } = useQuery({
    queryKey: ['vessel', vesselId],
    enabled: !!vesselId,
    queryFn: async () => (await supabase.from('vessels').select('name').eq('id', vesselId!).maybeSingle()).data,
  })
  const { saved, query, saveLayout } = usePrintLogo()
  const [draft, setDraft] = useState(saved)
  const [pending, setPending] = useState<{ file: Blob; url: string }>()
  const [processing, setProcessing] = useState(false)
  const [imageError, setImageError] = useState('')
  const logo = pending?.url ?? (draft.logoId ? query.data : undefined)
  const save = useMutation({
    mutationFn: () => saveLayout(draft, pending?.file),
    onSuccess: layout => {
      setDraft(layout)
      setPending(undefined)
    },
  })
  async function chooseLogo(file: File) {
    save.reset()
    setProcessing(true)
    setImageError('')
    try {
      const png = await prepareLogo(file)
      setPending({ file: png, url: await dataUrl(png) })
    } catch {
      setImageError('Could not read this logo. Try a smaller PNG, JPEG or WebP up to 5 MB.')
    } finally {
      setProcessing(false)
    }
  }
  function clearLogo(reset = false) {
    setPending(undefined)
    setImageError('')
    change(reset ? defaults : { logoId: null })
  }
  function change(patch: Partial<PrintLayout>) {
    save.reset()
    setDraft(current => ({ ...current, ...patch }))
  }
  const month = defaultPrintMonth(data ? monthsWithRota(data.scheduledDates, data.assignments) : [], format(new Date(), 'yyyy-MM-dd'))
  const landscape = pageOrientation(draft, draft.format) === 'landscape'
  const { width, height } = paperSize(draft)
  const limits = rowLimits[draft.format]
  const fit = draft.format === 'calendar' && draft.fitCalendar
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
      <fieldset disabled={save.isPending || processing} className="mt-ws-4 min-w-0 space-y-ws-3 text-ws-sm">
        <div className="grid grid-cols-3 gap-ws-2">
          {PRINT_FORMATS.map(f => (
            <button key={f.value} type="button" aria-pressed={draft.format === f.value} onClick={() => change({ format: f.value })}
              className="rounded-ws-sm border border-ws-line py-ws-2 aria-pressed:border-ws-gold aria-pressed:bg-ws-gold-ghost aria-pressed:text-ws-gold">{f.label}</button>
          ))}
        </div>
        <div className="grid gap-ws-3 sm:grid-cols-2">
          <label>Title<input className={field} value={draft.title} maxLength={48} placeholder="Watch schedule" onChange={e => change({ title: e.target.value })} /></label>
          <label>Heading<input className={field} value={draft.heading} maxLength={64} placeholder={vessel?.name || 'Vessel name'} onChange={e => change({ heading: e.target.value })} /></label>
          <label>Header note<input className={field} value={draft.note} maxLength={120} placeholder="Optional instructions for the crew" onChange={e => change({ note: e.target.value })} /></label>
          <label>Text alignment<select className={field} value={draft.alignment} onChange={e => change({ alignment: e.target.value as PrintLayout['alignment'] })}>
            <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
          </select></label>
        </div>
        <div className="rounded-ws-sm border border-ws-line bg-ws-steel-2 p-ws-3">
          <div className="flex flex-wrap items-center gap-ws-3">
            {logo && <img src={logo} alt="Selected logo" className="h-12 w-20 rounded-ws-sm bg-ws-print-bg object-contain p-1" />}
            <div className="flex-1">
              <p className="font-semibold">Vessel logo</p>
              <p className="text-ws-xs text-ws-text-muted">PNG, JPEG or WebP · Up to 5 MB</p>
            </div>
            <label className="cursor-pointer rounded-ws-sm border border-ws-gold px-ws-3 py-ws-2 text-ws-gold focus-within:ring-2">
              {processing ? 'Preparing…' : logo || draft.logoId ? 'Replace logo' : 'Add logo'}
              <input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={e => {
                const file = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                if (file) void chooseLogo(file)
              }} />
            </label>
            {(logo || draft.logoId) && <button type="button" onClick={() => clearLogo()}>Remove logo</button>}
          </div>
          {imageError && <p role="alert" className="mt-ws-2 text-ws-alert">{imageError}</p>}
          {draft.logoId && !logo && <p role="status">{query.isError ? 'Could not load the saved logo.' : 'Loading logo…'}</p>}
          <div className="mt-ws-3 grid gap-ws-3 sm:grid-cols-2">
            <div role="group" aria-label="Logo position" className="grid grid-cols-3 gap-ws-1">
              {(['left', 'center', 'right'] as const).map(position => (
                <button type="button" key={position} aria-pressed={draft.logoPosition === position}
                  className="rounded-ws-sm border border-ws-line py-ws-2 text-ws-xs capitalize aria-pressed:border-ws-gold aria-pressed:bg-ws-gold-ghost aria-pressed:text-ws-gold"
                  onClick={() => change({ logoPosition: position })}>Top {position}</button>
              ))}
            </div>
            <label className="flex items-center gap-ws-2">Size
              <input className="min-w-0 flex-1 accent-ws-gold" type="range" min="10" max="32" value={draft.logoSize} onChange={e => change({ logoSize: Number(e.target.value) })} />
              <span className="font-mono text-ws-xs">{draft.logoSize} mm</span>
            </label>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-ws-2">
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
        <div className="rounded-ws-sm border border-ws-line p-ws-3">
          <div className="flex flex-wrap items-center gap-ws-3">
            <label className="flex min-w-[12rem] flex-1 items-center gap-ws-3">
              Row height
              <input type="range" aria-label="Row height" className="min-w-0 flex-1 accent-ws-gold"
                min={limits.min} max={limits.max} value={draft.rowHeight[draft.format]}
                aria-valuetext={fit ? 'Automatic' : draft.rowHeight[draft.format] + ' mm'}
                onChange={e => change({
                  rowHeight: { ...draft.rowHeight, [draft.format]: e.target.valueAsNumber },
                  ...(draft.format === 'calendar' ? { fitCalendar: false } : {}),
                })} />
              <span className="font-mono text-ws-xs">{fit ? 'Auto' : draft.rowHeight[draft.format] + ' mm'}</span>
            </label>
            {draft.format === 'calendar' && <label className="flex items-center gap-ws-2">
              <input type="checkbox" className="accent-ws-gold" checked={fit} onChange={e => change({ fitCalendar: e.target.checked })} />
              Fit month to page
            </label>}
          </div>
          <p className="mt-ws-1 text-ws-xs text-ws-text-muted">
            {fit ? 'Rows fill the available space. Move the slider to set a minimum height.' : 'Saved separately for each format. Taller rows may use more pages.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-ws-3">
          {toggles.map(([key, label]) => <label key={key} className="flex items-center gap-ws-2">
            <input type="checkbox" className="accent-ws-gold" checked={draft[key]} onChange={e => change({ [key]: e.target.checked })} />{label}
          </label>)}
        </div>
        <div className="flex flex-wrap items-center gap-ws-3">
          <button type="button" className="rounded-ws-sm bg-ws-gold px-ws-4 py-ws-2 font-semibold text-ws-text-on-gold" onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : 'Save layout'}</button>
          <button type="button" onClick={() => clearLogo(true)}>Reset to defaults</button>
          {save.isSuccess && <span role="status" className="text-ws-seagreen">Layout saved.</span>}
          {save.isError && <span role="alert" className="text-ws-alert">Could not save layout. Please try again.</span>}
        </div>
      </fieldset>
      <p className="mb-ws-2 mt-ws-5 text-ws-xs text-ws-text-muted">Live preview · {draft.paper} {landscape ? 'landscape' : 'portrait'} · Page breaks depend on printer settings.</p>
      <div ref={preview} className="ws-proof overflow-auto">
        {data ? (
          <div style={{ width: width + 'mm', zoom: available ? available * 25.4 / (96 * width) : 1, '--proof-height': height + 'mm' } as React.CSSProperties}>
            <SchedulePrintDoc logo={logo} data={data} vesselName={vessel?.name ?? 'Vessel'} layout={draft} format={draft.format} period={monthBounds(month)} />
          </div>
        ) : isError ? 'Unable to load the schedule preview.' : 'Loading preview…'}
      </div>
    </section>
  )
}
