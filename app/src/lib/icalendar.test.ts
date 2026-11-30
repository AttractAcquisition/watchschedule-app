import { describe, expect, it } from 'vitest'
import { buildIcs, escapeText, foldLine } from './icalendar'
import appSource from './icalendar.ts?raw'
import sharedSource from '../../../supabase/functions/_shared/icalendar.ts?raw'

const now = new Date('2026-11-30T12:00:00Z')
const base = {
  vesselName: 'M/Y Test, Ltd', scope: 'vessel', calendarName: 'M/Y Test — watch schedule', multiLane: true, now,
  watches: [
    { date: '2026-12-02', laneId: 'l2', laneLabel: 'Lane 2', crewId: 'g', crewName: 'Greta Piccardi' },
    { date: '2026-12-01', laneId: 'l1', laneLabel: 'Lane 1', crewId: 'j', crewName: 'Jessica Kreiner' },
  ],
}

describe('iCalendar (RFC 5545)', () => {
  it('escapes TEXT and folds long lines at 75 octets', () => {
    expect(escapeText('a,b;c\\d\ne')).toBe(String.raw`a\,b\;c\\d\ne`)
    const folded = foldLine('DESCRIPTION:' + 'x'.repeat(200))
    for (const line of folded.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    expect(folded.split('\r\n').slice(1).every((l) => l.startsWith(' '))).toBe(true)
    // multi-byte characters are never split
    expect(foldLine('SUMMARY:' + 'é'.repeat(60)).replace(/\r\n /g, '')).toBe('SUMMARY:' + 'é'.repeat(60))
  })

  it('writes a valid calendar: CRLF, all-day events, stable UIDs, in date order', () => {
    const ics = buildIcs(base)
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true)
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(ics).not.toMatch(/[^\r]\n/)
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2)
    expect(ics).toContain('DTSTART;VALUE=DATE:20261201\r\nDTEND;VALUE=DATE:20261202')
    expect(ics).toContain('UID:vessel-l1-20261201@watchschedule.com')
    expect(ics).toContain('SUMMARY:Watch · Jessica Kreiner (Lane 1)')
    expect(ics).toContain('DTSTAMP:20261130T120000Z')
    expect(ics.indexOf('20261201')).toBeLessThan(ics.indexOf('20261202'))
    expect(ics).toContain('M/Y Test\\, Ltd')
  })

  it('is deterministic for the same input, so a re-import updates the same events', () => {
    expect(buildIcs(base)).toBe(buildIcs({ ...base, watches: [...base.watches].reverse() }))
  })

  it('a personal file names the lane, not the person, and has its own UID scope', () => {
    const ics = buildIcs({ ...base, scope: 'crew-j', personal: true, watches: [base.watches[1]] })
    expect(ics).toContain('SUMMARY:On watch · Lane 1')
    expect(ics).toContain('UID:crew-j-l1-20261201@watchschedule.com')
  })

  it('a charter pause is one all-day span ending the day after it ends', () => {
    const ics = buildIcs({ ...base, watches: [], pauses: [{ start: '2027-01-10', end: '2027-01-16', label: 'Owner trip' }] })
    expect(ics).toContain('DTSTART;VALUE=DATE:20270110\r\nDTEND;VALUE=DATE:20270117')
    expect(ics).toContain('SUMMARY:Charter · Owner trip (rotation paused)')
  })
})

describe('one builder for the file and the live feed', () => {
  it('app/src/lib/icalendar.ts and supabase/functions/_shared/icalendar.ts are byte-identical', () => {
    expect(sharedSource).toBe(appSource)
  })
})
