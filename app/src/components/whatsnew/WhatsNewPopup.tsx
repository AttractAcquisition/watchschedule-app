// "What's new" popup for returning users (docs/whats-new.md): 1) what shipped,
// 2) feedback (same form as the bottom-right widget; skipped if already given),
// 3) tutorial video. Shown once per WHATS_NEW_VERSION per user.
import { useState } from 'react'
import { useAuth } from '../../auth/AuthGate'
import { FeedbackForm } from '../feedback/FeedbackForm'
import { useFeedbackDone } from '../feedback/useFeedbackDone'
import { TUTORIAL_VIDEO_URL, VESSEL_COUNT, WHATS_NEW_ITEMS, hasSeenWhatsNew, markWhatsNewSeen } from './whatsNew'

const btn = 'rounded-ws-sm bg-ws-gold px-ws-4 py-ws-2 font-medium text-ws-navy-deep'
const DAY = 24 * 3600 * 1000

export default function WhatsNewPopup() {
  const { session, profile } = useAuth()
  const userId = session?.user.id
  const { data: feedbackDone, isLoading } = useFeedbackDone()
  const [step, setStep] = useState(1)
  const [closed, setClosed] = useState(false)
  const [videoFailed, setVideoFailed] = useState(false)

  if (!userId || isLoading || closed || hasSeenWhatsNew(userId)) return null
  // A brand-new account has nothing "new" to catch up on.
  if (profile?.created_at && Date.now() - new Date(profile.created_at).getTime() < DAY) return null

  const finish = () => { markWhatsNewSeen(userId); setClosed(true) }
  const afterList = () => setStep(feedbackDone ? 3 : 2)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-ws-4 print:hidden">
      <section role="dialog" aria-modal="true" aria-label="What's new" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-ws-md border border-ws-line bg-ws-navy p-ws-5">
        {step === 1 && (
          <>
            <h2 className="text-ws-xl font-semibold text-ws-text">Hey Seafarers!</h2>
            <p className="mt-ws-2 text-ws-sm text-ws-text-muted">
              You and {VESSEL_COUNT} other vessels have started using the fairest way to schedule your vessel&rsquo;s watches in the last week, and the feedback has been amazing. Here is a summary of everything we have added in the last 7 days to help accommodate your needs:
            </p>
            <ul className="mt-ws-3 space-y-ws-2">
              {WHATS_NEW_ITEMS.map((i) => (
                <li key={i.title} className="text-ws-sm text-ws-text"><span className="font-medium text-ws-gold">{i.title}.</span> {i.body}</li>
              ))}
            </ul>
            <div className="mt-ws-4 text-right"><button type="button" className={btn} onClick={afterList}>Next</button></div>
          </>
        )}
        {step === 2 && (
          <>
            <h2 className="text-ws-xl font-semibold text-ws-text">Help us be the best for you</h2>
            <p className="mt-ws-2 mb-ws-3 text-ws-sm text-ws-text-muted">We appreciate your feedback and are working to be the best for you. If you have any suggestions, please leave them here.</p>
            <FeedbackForm source="whats_new" onDone={() => setStep(3)} />
            <div className="mt-ws-3 text-right"><button type="button" className="text-ws-sm text-ws-text-muted underline" onClick={() => setStep(3)}>Skip</button></div>
          </>
        )}
        {step === 3 && (
          <>
            <h2 className="text-ws-xl font-semibold text-ws-text">Quick tutorial</h2>
            <p className="mt-ws-2 mb-ws-3 text-ws-sm text-ws-text-muted">If you are not aware of all the main features of Watch Schedule just yet, watch this quick tutorial.</p>
            {TUTORIAL_VIDEO_URL && !videoFailed
              ? <video controls playsInline preload="metadata" onError={() => setVideoFailed(true)} className="w-full rounded-ws-sm" src={TUTORIAL_VIDEO_URL} />
              : <div role="img" aria-label="Tutorial video coming soon" className="flex aspect-video items-center justify-center rounded-ws-sm border border-ws-line bg-ws-steel-3 text-ws-sm text-ws-text-faint">Tutorial video coming soon</div>}
            <div className="mt-ws-4 text-right"><button type="button" className={btn} onClick={finish}>Finish</button></div>
          </>
        )}
      </section>
    </div>
  )
}
