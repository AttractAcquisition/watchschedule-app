import { z } from 'zod'

// Preferences are read from user-editable account metadata. Only allow known
// paper sizes and orientations into the print stylesheet.
const schema = z.object({
  format: z.enum(['calendar', 'list', 'crew']),
  paper: z.enum(['A4', 'Letter']),
  orientation: z.enum(['auto', 'portrait', 'landscape']),
  density: z.enum(['compact', 'standard', 'large']),
  title: z.string().trim().max(48),
  centered: z.boolean(),
  legend: z.boolean(),
  shading: z.boolean(),
  timestamp: z.boolean(),
})
export type PrintLayout = z.infer<typeof schema>
export const defaults: PrintLayout = {
  format: 'calendar', paper: 'A4', orientation: 'auto', density: 'standard',
  title: '', centered: false, legend: true, shading: true, timestamp: true,
}
export function readLayout(metadata?: Record<string, unknown>): PrintLayout {
  const parsed = schema.safeParse(metadata?.print_layout)
  return parsed.success ? parsed.data : defaults
}
export function pageOrientation(layout: PrintLayout, format: PrintLayout['format']) {
  if (layout.orientation !== 'auto') return layout.orientation
  return format === 'calendar' ? 'landscape' : 'portrait'
}
