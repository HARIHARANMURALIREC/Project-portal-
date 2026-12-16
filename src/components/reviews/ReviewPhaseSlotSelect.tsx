import {
  REVIEW_PHASE_OPTIONS,
  REVIEW_SLOT_OPTIONS,
  type ReviewPhase,
  type ReviewSlot,
} from '@/lib/reviewMarks'

export function ReviewPhaseSlotSelect({
  phase,
  slot,
  onPhaseChange,
  onSlotChange,
  phaseId,
  slotId,
  phaseLabel = 'Select phase',
  slotLabel = 'Select review',
  selectClassName = 'w-full max-w-xs rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20 dark:border-slate-600 dark:bg-app-surface dark:text-slate-100',
}: {
  phase: ReviewPhase
  slot: ReviewSlot
  onPhaseChange: (phase: ReviewPhase) => void
  onSlotChange: (slot: ReviewSlot) => void
  phaseId: string
  slotId: string
  phaseLabel?: string
  slotLabel?: string
  selectClassName?: string
}) {
  return (
    <div className="flex flex-wrap gap-4">
      <div>
        <label
          htmlFor={phaseId}
          className="mb-2 block text-sm font-semibold text-slate-900 dark:text-slate-100"
        >
          {phaseLabel}
        </label>
        <select
          id={phaseId}
          value={phase}
          onChange={(e) => onPhaseChange(e.target.value as ReviewPhase)}
          className={selectClassName}
        >
          {REVIEW_PHASE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label
          htmlFor={slotId}
          className="mb-2 block text-sm font-semibold text-slate-900 dark:text-slate-100"
        >
          {slotLabel}
        </label>
        <select
          id={slotId}
          value={slot}
          onChange={(e) => onSlotChange(e.target.value as ReviewSlot)}
          className={selectClassName}
        >
          {REVIEW_SLOT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
