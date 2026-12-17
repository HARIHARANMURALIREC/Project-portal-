import { useMemo, useState } from 'react'
import { CalendarCheck } from 'lucide-react'
import { StudentPageShell } from '@/components/student/StudentPageShell'
import { ReviewSubmissionPanel, ReviewUploadPlaceholder } from '@/components/reviews/ReviewSubmissionPanel'
import { ZerothReviewRubricsInfo } from '@/components/reviews/ZerothReviewRubricsInfo'
import { Card } from '@/components/ui/Card'
import { Select } from '@/components/ui/Input'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useEnsurePhase2ZerothReview } from '@/hooks/useEnsurePhase2ZerothReview'
import { useTeamReviews } from '@/hooks/useTeamReviews'
import {
  PHASE_2_ZEROTH_REVIEW_TITLE,
  REVIEW_PHASE_OPTIONS,
  isPhase2ZerothReview,
  reviewPhaseFromTitle,
  type ReviewPhase,
} from '@/lib/reviewMarks'
import { formatReviewDateTime, formatReviewSchedule, isReviewCompleted } from '@/lib/reviews'
import type { StudentContext } from '@/types/student'

function StudentReviewsContent({ context }: { context: StudentContext }) {
  const { data: reviews = [], isLoading } = useTeamReviews(context.team.id)
  const [reviewPhase, setReviewPhase] = useState<ReviewPhase>('1')
  const ensurePhase2 = useEnsurePhase2ZerothReview(
    context.team.id,
    reviewPhase === '2' && Boolean(context.team.id),
  )
  const sorted = useMemo(() => {
    const list = reviews.slice()
    if (ensurePhase2.data && !list.some((review) => review.id === ensurePhase2.data.id)) {
      list.push(ensurePhase2.data)
    }
    return list
      .filter((review) => {
        const phase = reviewPhaseFromTitle(review.review_title)
        if (phase) return phase === reviewPhase
        return reviewPhase === '1'
      })
      .sort((a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime())
  }, [reviews, reviewPhase, ensurePhase2.data])
  const filenameExample =
    reviewPhase === '2'
      ? `${context.team.batch_code}_Phase2ZerothReview.pdf`
      : `${context.team.batch_code}_ZerothReview_.pdf`
  const showPhase2ZerothRubrics =
    reviewPhase === '2' && !sorted.some((review) => isPhase2ZerothReview(review.review_title))

  return (
    <div className="space-y-6">
      <Card padding="lg" className="border-violet-100 dark:border-violet-800">
        <Select
          id="student-reviews-phase"
          label="Select phase"
          value={reviewPhase}
          onChange={(e) => setReviewPhase(e.target.value as ReviewPhase)}
          className="w-full max-w-xs"
        >
          {REVIEW_PHASE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </Select>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {reviewPhase === '2'
            ? 'Phase 2 has a separate set of 0th–3rd reviews. Phase 2 0th Review uses Progress of the modules (max 10) and Status of the conference paper (max 10).'
            : 'Phase 1 shows Zeroth, First, Second, and Third Review. Zeroth Review uses Novelty, Abstract, and SDG marks.'}
        </p>
      </Card>

      <Card padding="lg" className="border-violet-100 dark:border-violet-800 ring-1 ring-violet-50 dark:ring-violet-900">
        <div className="mb-4 flex items-center gap-2">
          <CalendarCheck className="h-5 w-5 text-violet-600 dark:text-violet-400" />
          <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Project Reviews</h3>
        </div>
        <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">
          The coordinator sets common review dates for all teams. Upload one PDF per review.
          Filename must include team ID, review name, and date (example:{' '}
          <span className="font-mono text-xs">{filenameExample}</span>).
          {reviewPhase === '2'
            ? ' For Phase 2 Zeroth Review you can see the rubrics below; your marks are not shown.'
            : ' For Zeroth Review you can see the rubrics below; your marks are not shown.'}
        </p>
        {(context.team.supervisor_name || context.team.reviewer_name) && (
          <div className="mb-4 space-y-2">
            {context.team.supervisor_name && (
              <p className="rounded-lg border border-violet-100 bg-violet-50 px-3 py-2 text-sm text-violet-900 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-200">
                Project supervisor: <span className="font-semibold">{context.team.supervisor_name}</span>
              </p>
            )}
            {context.team.reviewer_name && (
              <p className="rounded-lg border border-sky-100 bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
                Reviewer: <span className="font-semibold">{context.team.reviewer_name}</span>
              </p>
            )}
          </div>
        )}
        {showPhase2ZerothRubrics && (
          <div className="mb-4">
            <ZerothReviewRubricsInfo reviewTitle={PHASE_2_ZEROTH_REVIEW_TITLE} />
          </div>
        )}
        {isLoading || (reviewPhase === '2' && ensurePhase2.isLoading) ? (
          <div className="flex justify-center py-8">
            <LoadingSpinner />
          </div>
        ) : reviewPhase === '2' && ensurePhase2.isError && sorted.length === 0 ? (
          <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
            Could not open Phase 2 Zeroth Review PDF upload. Refresh the page and try again.
          </p>
        ) : sorted.length === 0 ? (
          reviewPhase === '2' ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              Phase 2 Zeroth Review is not ready yet. Refresh the page and try the PDF upload again.
            </p>
          ) : (
            <ReviewUploadPlaceholder batchCode={context.team.batch_code} />
          )
        ) : (
          <ul className="space-y-4">
            {sorted.map((review) => (
              <li
                key={review.id}
                className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/80"
              >
                <div>
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{review.review_title}</p>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                      Review date: {formatReviewSchedule(review.scheduled_at, review.scheduled_end_at)}
                    </p>
                    {(review.announced_at || review.created_at) && (
                      <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                        Announcement date:{' '}
                        {formatReviewDateTime(review.announced_at ?? review.created_at)}
                      </p>
                    )}
                    {isReviewCompleted(review) && review.completed_at && (
                      <p className="mt-0.5 text-sm text-emerald-700 dark:text-emerald-300">
                        Completed: {formatReviewDateTime(review.completed_at)}
                      </p>
                    )}
                    {review.remarks && (
                      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                        <span className="font-medium">Notes:</span> {review.remarks}
                      </p>
                    )}
                    {review.reviewer_remarks && (
                      <div className="mt-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 dark:border-sky-800 dark:bg-sky-950/40">
                        <p className="text-sm font-semibold text-sky-900 dark:text-sky-200">Reviewer Remarks</p>
                        <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">{review.reviewer_remarks}</p>
                        {review.reviewer_remarks_date && (
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Date: {formatReviewDateTime(review.reviewer_remarks_date)}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                <ZerothReviewRubricsInfo reviewTitle={review.review_title} />
                <ReviewSubmissionPanel
                  teamId={context.team.id}
                  batchCode={context.team.batch_code}
                  review={review}
                  canUpload
                />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

export function StudentReviews() {
  return (
    <StudentPageShell title="Reviews" activeNav="reviews">
      {(context) => <StudentReviewsContent context={context} />}
    </StudentPageShell>
  )
}
