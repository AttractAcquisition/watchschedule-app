// "Refer a colleague" — keeps the referral link reachable after the feedback
// pill has gone (docs/feedback-widget.md).
import { ReferralBlock } from '../../components/feedback/FeedbackForm'

export function ReferralCard() {
  return (
    <section className="rounded-ws-md border border-ws-line bg-ws-navy p-ws-4">
      <h2 className="mb-ws-2 text-ws-lg font-semibold text-ws-text">Refer a colleague</h2>
      <ReferralBlock />
    </section>
  )
}
