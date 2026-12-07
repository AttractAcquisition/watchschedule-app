// Bottom-right feedback pill (docs/feedback-widget.md). Hidden once the user
// has submitted feedback, from here or from the What's new popup.
import { useState } from 'react'
import { MessageSquare, X } from 'lucide-react'
import { FeedbackForm } from './FeedbackForm'
import { useFeedbackDone } from './useFeedbackDone'

export default function FeedbackWidget() {
  const { data: done, isLoading } = useFeedbackDone()
  const [open, setOpen] = useState(false)
  const [thanks, setThanks] = useState(false)

  if (isLoading) return null
  if (done && !thanks) return null

  return (
    <div className="fixed bottom-ws-4 right-ws-4 z-40 print:hidden">
      {open ? (
        <section role="dialog" aria-label="Feedback" className="w-[min(92vw,22rem)] max-h-[85vh] overflow-y-auto rounded-ws-md border border-ws-line bg-ws-navy p-ws-4 shadow-lg">
          <div className="mb-ws-3 flex items-start justify-between">
            <h2 className="text-ws-lg font-semibold text-ws-text">{thanks ? 'Thank you' : 'Quick feedback'}</h2>
            <button type="button" aria-label="Close" onClick={() => { setOpen(false); setThanks(false) }} className="text-ws-text-muted hover:text-ws-text"><X size={18} /></button>
          </div>
          {thanks
            ? <p className="text-ws-sm text-ws-text-muted">Your feedback has been received. Your referral link stays available in Settings, under Account.</p>
            : <FeedbackForm onDone={() => setThanks(true)} />}
        </section>
      ) : (
        <button type="button" onClick={() => setOpen(true)}
          className="inline-flex items-center gap-ws-2 rounded-full bg-ws-gold px-ws-4 py-ws-2 text-ws-sm font-medium text-ws-navy-deep shadow-lg">
          <MessageSquare size={16} />Feedback
        </button>
      )}
    </div>
  )
}
