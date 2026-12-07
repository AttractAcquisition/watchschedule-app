// /onboarding — the 3-step wizard shell (frontend.md §4.4, §5).
// One route, internal step driven by profiles.onboarding_step (persisted
// server-side), so a refresh resumes at the furthest completed step. The gate
// only lands paid, not-yet-onboarded users here. Step 1 (Crew) is built; Steps
// 2 (Settings) and 3 (Generate) arrive in Phases 5 and 7. 7 Dec 2026: a Details
// step now comes first (docs/onboarding-referral.md).
import { useAuth } from '../../auth/AuthGate'
import type { Database } from '../../types/db'
import StepDetails from './StepDetails'
import StepCrew from './StepCrew'
import StepSettings from './StepSettings'
import StepGenerate from './StepGenerate'

type Step = Database['public']['Enums']['onboarding_step']

// 'details' is not a stored onboarding_step: it is shown first while
// profiles.details_completed_at is empty (docs/onboarding-referral.md).
type ShownStep = Step | 'details'
const STEPS: { key: Exclude<ShownStep, 'complete'>; label: string }[] = [
  { key: 'details', label: 'Details' },
  { key: 'crew', label: 'Crew' },
  { key: 'settings', label: 'Settings' },
  { key: 'generate', label: 'Generate' },
]

export default function Onboarding() {
  const { profile, signOut } = useAuth()
  const current: ShownStep = profile && !profile.details_completed_at ? 'details' : profile?.onboarding_step ?? 'crew'

  return (
    <main className="min-h-full bg-ws-navy-deep px-ws-5 py-ws-7">
      <div className="mx-auto max-w-2xl">
        <p className="ws-eyebrow">— Onboarding</p>
        <h1 className="mt-ws-1 font-display text-ws-xl tracking-ws-tight text-ws-offwhite">
          Set up your watch rotation
        </h1>

        {/* Progress header: 1 Crew · 2 Settings · 3 Generate */}
        <ol className="mt-ws-5 flex items-center gap-ws-3">
          {STEPS.map((s, i) => {
            const active = s.key === current
            const done = STEPS.findIndex((x) => x.key === current) > i || current === 'complete'
            return (
              <li key={s.key} className="flex items-center gap-ws-3">
                <span
                  className={[
                    'flex items-center gap-ws-2 rounded-ws-sm px-ws-3 py-ws-2 font-mono text-ws-sm',
                    active ? 'bg-ws-steel-3 text-ws-gold shadow-ws-glow-gold' : done ? 'text-ws-seagreen' : 'text-ws-text-muted',
                  ].join(' ')}
                >
                  <span>{i + 1}</span>
                  {s.label}
                </span>
                {i < STEPS.length - 1 && <span className="text-ws-text-faint" aria-hidden>·</span>}
              </li>
            )
          })}
        </ol>

        <section className="mt-ws-6 rounded-ws-lg border border-ws-line bg-ws-steel p-ws-6 shadow-ws-lg">
          {current === 'details' && <StepDetails />}
          {current === 'crew' && <StepCrew />}
          {current === 'settings' && <StepSettings />}
          {(current === 'generate' || current === 'complete') && <StepGenerate />}
        </section>

        <button
          type="button"
          onClick={() => { void signOut() }}
          className="mt-ws-5 text-ws-sm font-medium text-ws-gold hover:text-ws-gold-bright"
        >
          Sign out
        </button>
      </div>
    </main>
  )
}
