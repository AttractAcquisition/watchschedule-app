// SHARED with supabase/functions/_shared/icalendar.ts — keep the two byte-identical
// (app/src/lib/icalendar.test.ts checks it).
// iCalendar (RFC 5545) for the watch rota — 30 Nov 2026, docs/print-and-export.md §3.
//
// One file format is read by all three: Apple Calendar, Outlook and Google
// Calendar import a .ics file. Pure and dependency-free, so the same builder
// serves the downloadable file (here, in the browser) and the live
// subscription feed (an Edge Function), byte for byte.
//
// It formats watches it is handed; it computes no rota.

export interface IcsWatch {
  /** ISO date the watch is stood. */
  date: string
  /** Stable per lane, so a re-import updates rather than duplicates. */
  laneId: string
  laneLabel: string
  crewId: string
  crewName: string
}

export interface IcsPause { start: string; end: string; label: string | null }

export interface IcsInput {
  vesselName: string
  /** Stable scope key inside UIDs: 'vessel' or the crew member's id. */
  scope: string
  /** Shown as the calendar's name where the app supports it. */
  calendarName: string
  watches: IcsWatch[]
  pauses?: IcsPause[]
  /** One crew member's own file: the summary names the lane, not the person. */
  personal?: boolean
  multiLane: boolean
  /** UTC timestamp for DTSTAMP; injectable for deterministic tests. */
  now?: Date
}

const CRLF = '\r\n'

/** RFC 5545 §3.3.11 TEXT escaping. */
export function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** RFC 5545 §3.1: lines longer than 75 octets are folded with CRLF + space. */
export function foldLine(line: string): string {
  const bytes = new TextEncoder().encode(line)
  if (bytes.length <= 75) return line
  const out: string[] = []
  let current = ''
  let size = 0
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length
    const limit = out.length === 0 ? 75 : 74 // continuation lines start with a space
    if (size + n > limit) { out.push(current); current = ''; size = 0 }
    current += ch; size += n
  }
  out.push(current)
  return out.join(CRLF + ' ')
}

const icsDate = (iso: string) => iso.replace(/-/g, '')
const nextDay = (iso: string) => {
  const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

export function buildIcs(input: IcsInput): string {
  const now = stamp(input.now ?? new Date())
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Watch Schedule//Watch rota//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(input.calendarName)}`,
    // Lets subscribing apps know how often to look again (honoured by Apple and Outlook).
    'REFRESH-INTERVAL;VALUE=DURATION:PT4H',
    'X-PUBLISHED-TTL:PT4H',
  ]
  const watches = [...input.watches].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.laneLabel.localeCompare(b.laneLabel)))
  for (const w of watches) {
    const summary = input.personal
      ? (input.multiLane ? `On watch · ${w.laneLabel}` : 'On watch')
      : `Watch · ${w.crewName}${input.multiLane ? ` (${w.laneLabel})` : ''}`
    lines.push(
      'BEGIN:VEVENT',
      `UID:${input.scope}-${w.laneId}-${icsDate(w.date)}@watchschedule.com`,
      `DTSTAMP:${now}`,
      `DTSTART;VALUE=DATE:${icsDate(w.date)}`,
      `DTEND;VALUE=DATE:${icsDate(nextDay(w.date))}`,
      `SUMMARY:${escapeText(summary)}`,
      `DESCRIPTION:${escapeText(`${w.crewName} — ${w.laneLabel}\n${input.vesselName} · Watch Schedule`)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    )
  }
  for (const p of input.pauses ?? []) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${input.scope}-charter-${icsDate(p.start)}@watchschedule.com`,
      `DTSTAMP:${now}`,
      `DTSTART;VALUE=DATE:${icsDate(p.start)}`,
      `DTEND;VALUE=DATE:${icsDate(nextDay(p.end))}`,
      `SUMMARY:${escapeText(`Charter${p.label ? ` · ${p.label}` : ''} (rotation paused)`)}`,
      `DESCRIPTION:${escapeText(`${input.vesselName} · Watch Schedule`)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.map(foldLine).join(CRLF) + CRLF
}
