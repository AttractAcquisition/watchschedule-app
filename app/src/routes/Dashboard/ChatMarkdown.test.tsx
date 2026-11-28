import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { ChatMarkdown } from './ChatMarkdown'

describe('ChatMarkdown', () => {
  it('renders a markdown table as a table, not raw pipes', () => {
    render(<ChatMarkdown text={'Here is the week:\n\n| Date | Crew |\n|---|---|\n| `2026-12-24` | `CR` |\n| `2026-12-25` | `AM` |'} />)
    const table = screen.getByRole('table')
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Date', 'Crew'])
    expect(within(table).getAllByRole('row')).toHaveLength(3)
    expect(within(table).getByText('2026-12-24').tagName).toBe('CODE')
    expect(screen.queryByText(/\|/)).toBeNull()
  })

  it('still renders no raw HTML from a reply', () => {
    const { container } = render(<ChatMarkdown text={'<img src=x onerror="alert(1)"> and <script>alert(2)</script>'} />)
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('script')).toBeNull()
  })
})
