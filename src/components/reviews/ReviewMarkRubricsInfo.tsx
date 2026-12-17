import {
  PHASE_2_ZEROTH_REVIEW_RUBRICS,
  PHASE_2_ZEROTH_REVIEW_TOTAL_MAX,
  PROGRESSIVE_REVIEW_TOTAL_MAX,
  ZEROTH_REVIEW_RUBRICS,
  ZEROTH_REVIEW_TOTAL_MAX,
  getProgressiveRubricsForSlot,
  isPhase2ZerothReview,
  isZerothReview,
  type ReviewSlot,
} from '@/lib/reviewMarks'

export function ReviewMarkRubricsInfo({
  reviewTitle,
  reviewSlot,
  className = '',
}: {
  reviewTitle: string
  reviewSlot: ReviewSlot
  className?: string
}) {
  const zeroth = reviewSlot === '0th' || isZerothReview(reviewTitle)
  const phase2Zeroth = zeroth && isPhase2ZerothReview(reviewTitle)
  const zerothRubrics = phase2Zeroth ? PHASE_2_ZEROTH_REVIEW_RUBRICS : ZEROTH_REVIEW_RUBRICS
  const progressiveRubrics = getProgressiveRubricsForSlot(reviewSlot)
  const totalMax = zeroth
    ? phase2Zeroth
      ? PHASE_2_ZEROTH_REVIEW_TOTAL_MAX
      : ZEROTH_REVIEW_TOTAL_MAX
    : PROGRESSIVE_REVIEW_TOTAL_MAX

  return (
    <div
      className={`w-full rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-600 dark:bg-app-surface ${className}`}
    >
      <p className="mb-2 text-xs font-semibold uppercase leading-5 tracking-wide text-slate-600 dark:text-slate-300">
        Mark allotment
      </p>
      <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-200">
        {zeroth
          ? zerothRubrics.map((rubric) => (
              <li key={rubric.key}>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4">
                  <span>{rubric.label}</span>
                  <span className="text-right font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    Max {rubric.max}
                  </span>
                </div>
                {'guide' in rubric ? (
                  <ul className="mt-0.5 space-y-0.5 pl-3 text-xs leading-5 text-slate-500 dark:text-slate-400">
                    {rubric.guide.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))
          : progressiveRubrics.map((rubric) => (
              <li key={rubric.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4">
                <span>{rubric.label}</span>
                <span className="text-right font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  Max {rubric.max}
                </span>
              </li>
            ))}
        <li className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 border-t border-slate-200 pt-2 font-semibold dark:border-slate-600">
          <span>Total</span>
          <span className="text-right tabular-nums">Max {totalMax}</span>
        </li>
      </ul>
    </div>
  )
}

export function ReviewAnnouncementRubricsRow({
  announcementText,
  reviewTitle,
  reviewSlot,
}: {
  announcementText?: string | null
  reviewTitle: string
  reviewSlot: ReviewSlot
}) {
  return (
    <div className="mt-1 grid items-start gap-x-6 gap-y-2 md:grid-cols-[minmax(12rem,1fr)_minmax(18rem,26rem)]">
      {announcementText ? (
        <p className="text-sm leading-5 text-slate-600 dark:text-slate-300 md:pt-[9px]">
          Announcement date: {announcementText}
        </p>
      ) : (
        <span className="hidden md:block" />
      )}
      <ReviewMarkRubricsInfo
        reviewTitle={reviewTitle}
        reviewSlot={reviewSlot}
        className="w-full"
      />
    </div>
  )
}
