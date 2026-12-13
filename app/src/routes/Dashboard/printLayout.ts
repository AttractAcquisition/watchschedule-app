import { z } from 'zod'

// Preferences are read from user-editable account metadata. Only allow known
// paper sizes and orientations into the print stylesheet.
const schema = z.object({
  format: z.enum(['calendar', 'list', 'crew']),
  paper: z.enum(['A4', 'Letter']),
  orientation: z.enum(['auto', 'portrait', 'landscape']),
  density: z.enum(['compact', 'standard', 'large']),
  title: z.string().trim().max(48),
  heading: z.string().trim().max(64).default(''),
  alignment: z.enum(['left', 'center', 'right']).default('left'),
  showTitle: z.boolean().default(true),
  showHeading: z.boolean().default(true),
  showDates: z.boolean().default(true),
  showLaneNames: z.boolean().default(true),
  note: z.string().trim().max(120).default(''),
  logoId: z.string().uuid().nullable().default(null),
  logoPosition: z.enum(['left', 'center', 'right']).default('right'),
  logoSize: z.number().int().min(10).max(32).default(18),
  legend: z.boolean(),
  shading: z.boolean(),
  timestamp: z.boolean(),
})
export type PrintLayout = z.infer<typeof schema>
export const defaults = schema.parse({
  format: 'calendar', paper: 'A4', orientation: 'auto', density: 'standard',
  title: '', legend: true, shading: true, timestamp: true,
})
export function readLayout(metadata?: Record<string, unknown>): PrintLayout {
  const raw = metadata?.print_layout
  const parsed = schema.safeParse(raw && typeof raw === 'object' && 'centered' in raw && raw.centered === true
    ? { alignment: 'center', ...raw } : raw)
  return parsed.success ? parsed.data : defaults
}
export function pageOrientation(layout: PrintLayout, format: PrintLayout['format']) {
  if (layout.orientation !== 'auto') return layout.orientation
  return format === 'calendar' ? 'landscape' : 'portrait'
}
