import { supabase } from '@/lib/supabase'
import { isSectionReviewer } from '@/lib/sectionReviewers'
import type {
  Profile,
  ReviewMarkerRole,
  StudentProgressiveReviewMarks,
  StudentReviewMarks,
} from '@/types/database'

export function reviewerMarkerRoleForProfile(
  profile: Pick<Profile, 'role' | 'supervisor_name'> | null | undefined,
): Extract<ReviewMarkerRole, 'internal_reviewer' | 'external_reviewer'> {
  return isSectionReviewer(profile) ? 'external_reviewer' : 'internal_reviewer'
}

export function isInternalReviewerRole(role: ReviewMarkerRole): boolean {
  return role === 'internal_reviewer' || role === 'reviewer'
}

export function isExternalReviewerRole(role: ReviewMarkerRole): boolean {
  return role === 'external_reviewer'
}

/** Roles to try when reading/writing reviewer marks (legacy `reviewer` first for live RLS compatibility). */
export function reviewerRoleLookupOrder(role: ReviewMarkerRole): ReviewMarkerRole[] {
  if (role === 'external_reviewer') return ['external_reviewer', 'reviewer']
  if (role === 'internal_reviewer' || role === 'reviewer') return ['reviewer', 'internal_reviewer']
  return [role]
}

function throwSaveError(
  error: { message?: string; details?: string; hint?: string; code?: string } | null,
): never {
  const parts = [error?.message, error?.details, error?.hint].filter(Boolean)
  throw new Error(parts.join(' — ') || 'Failed to save marks')
}

function isRoleCompatibilityError(error: { message?: string; code?: string } | null): boolean {
  const msg = (error?.message ?? '').toLowerCase()
  return (
    error?.code === '23514' ||
    error?.code === '42501' ||
    msg.includes('row-level security') ||
    msg.includes('violates check constraint') ||
    msg.includes('role_check')
  )
}

export const ZEROTH_REVIEW_TITLE = 'Zeroth Review'
export const PHASE_2_ZEROTH_REVIEW_TITLE = 'Phase 2 Zeroth Review'

export type ReviewPhase = '1' | '2'

export const REVIEW_PHASE_OPTIONS: { value: ReviewPhase; label: string }[] = [
  { value: '1', label: 'Phase 1' },
  { value: '2', label: 'Phase 2' },
]

export const PHASE_REVIEW_TITLES: Record<ReviewPhase, Record<ReviewSlot, string>> = {
  '1': {
    '0th': 'Zeroth Review',
    '1st': 'First Review',
    '2nd': 'Second Review',
    '3rd': 'Third Review',
  },
  '2': {
    '0th': 'Phase 2 Zeroth Review',
    '1st': 'Phase 2 First Review',
    '2nd': 'Phase 2 Second Review',
    '3rd': 'Phase 2 Third Review',
  },
}

export function reviewTitleForPhaseSlot(phase: ReviewPhase, slot: ReviewSlot): string {
  return PHASE_REVIEW_TITLES[phase][slot]
}

export function reviewPhaseFromTitle(title: string): ReviewPhase | null {
  const t = title.trim().toLowerCase()
  if (t.startsWith('phase 2') || /\bphase\s*2\b/.test(t)) return '2'
  if (
    t === 'zeroth review' ||
    t === 'first review' ||
    t === 'second review' ||
    t === 'third review' ||
    /\b0th\b/.test(t) ||
    /\bzeroth\b/.test(t) ||
    /\b1st\b/.test(t) ||
    /\bfirst\b/.test(t) ||
    /\b2nd\b/.test(t) ||
    /\bsecond\b/.test(t) ||
    /\breview\s*ii\b/.test(t) ||
    /\b3rd\b/.test(t) ||
    /\bthird\b/.test(t)
  ) {
    return '1'
  }
  return null
}

export function reviewSlotLabel(phase: ReviewPhase, slot: ReviewSlot): string {
  const slotLabel = REVIEW_SLOT_OPTIONS.find((o) => o.value === slot)?.label ?? slot
  return phase === '2' ? `Phase 2 ${slotLabel}` : slotLabel
}

export const ZEROTH_REVIEW_RUBRICS = [
  { key: 'novelty_idea' as const, label: 'Novelty Idea', max: 10 },
  { key: 'abstract_content' as const, label: 'Abstract Content', max: 5 },
  { key: 'sdg_goal_mapping' as const, label: 'SDG Goal mapping', max: 10 },
] as const

export const ZEROTH_REVIEW_TOTAL_MAX = 25

export const PHASE_2_ZEROTH_REVIEW_RUBRICS = [
  {
    key: 'remaining_modules_progress' as const,
    label: 'Progress of the modules',
    short: 'Modules',
    max: 10,
    guide: [
      'No progress (0 mark)',
      'Phase II - 1 or 2 modules implementation (1 - 5 marks)',
      'Phase II - All modules implementation (6 - 10 marks)',
    ],
  },
  {
    key: 'conference_paper_status' as const,
    label: 'Status of the conference paper',
    short: 'Paper',
    max: 10,
    guide: [
      'No activity towards conference (0 mark)',
      'Applied (1 - 3 marks)',
      'Acceptance received (4 - 5 marks)',
      'Acceptance received & corrections updated (6 - 7 marks)',
      'Payment completed (8 - 9 marks)',
      'Presented with certificate proof (10 marks)',
    ],
  },
] as const

export const PHASE_2_ZEROTH_REVIEW_TOTAL_MAX = 20

export type Phase2ZerothRubricKey = (typeof PHASE_2_ZEROTH_REVIEW_RUBRICS)[number]['key']

export type ReviewSlot = '0th' | '1st' | '2nd' | '3rd'

export const REVIEW_SLOT_OPTIONS: { value: ReviewSlot; label: string }[] = [
  { value: '0th', label: '0th Review' },
  { value: '1st', label: '1st Review' },
  { value: '2nd', label: '2nd Review' },
  { value: '3rd', label: '3rd Review' },
]

export const PROGRESSIVE_REVIEW_RUBRICS = [
  { key: 'feasibility' as const, label: 'Feasibility', short: 'Fea', max: 10 },
  { key: 'proposed_methodology' as const, label: 'Proposed Methodology', short: 'Met', max: 10 },
  { key: 'background' as const, label: 'Background', short: 'Bkg', max: 10 },
  { key: 'literature_survey' as const, label: 'Literature Survey', short: 'Lit', max: 10 },
  { key: 'reference_paper' as const, label: 'Reference Paper', short: 'Ref', max: 10 },
] as const

/** Review II — same DB columns as 1st/3rd, different rubric labels (max 10 each, total 50). */
export const SECOND_REVIEW_RUBRICS = [
  {
    key: 'feasibility' as const,
    label: 'Problem statement & Architecture',
    short: 'PSA',
    max: 10,
  },
  { key: 'proposed_methodology' as const, label: 'Proposed Methodology', short: 'Met', max: 10 },
  {
    key: 'background' as const,
    label: 'Modules Design & Description',
    short: 'Mod',
    max: 10,
  },
  { key: 'literature_survey' as const, label: 'Modules Demo', short: 'Demo', max: 10 },
  {
    key: 'reference_paper' as const,
    label: 'Journal/Conference paper readiness',
    short: 'Jour',
    max: 10,
  },
] as const

export const PROGRESSIVE_REVIEW_TOTAL_MAX = 50

export type ProgressiveRubricKey = (typeof PROGRESSIVE_REVIEW_RUBRICS)[number]['key']
export type ProgressiveRubricConfig = {
  key: ProgressiveRubricKey
  label: string
  short: string
  max: number
}

export function getProgressiveRubricsForSlot(slot: ReviewSlot): ProgressiveRubricConfig[] {
  if (slot === '2nd') return [...SECOND_REVIEW_RUBRICS]
  if (slot === '1st' || slot === '3rd') return [...PROGRESSIVE_REVIEW_RUBRICS]
  return [...PROGRESSIVE_REVIEW_RUBRICS]
}

export function progressiveRubricDescription(slot: ReviewSlot): string {
  return getProgressiveRubricsForSlot(slot)
    .map((r) => `${r.label} (${r.max})`)
    .join(', ')
}

export function emptyProgressiveScores(): Record<ProgressiveRubricKey, string> {
  return {
    feasibility: '',
    proposed_methodology: '',
    background: '',
    literature_survey: '',
    reference_paper: '',
  }
}

export function isZerothReview(title: string): boolean {
  const t = title.trim().toLowerCase()
  return t === ZEROTH_REVIEW_TITLE.toLowerCase() || t === PHASE_2_ZEROTH_REVIEW_TITLE.toLowerCase() || /\bzeroth\b/.test(t)
}

export function isPhase2ZerothReview(title: string): boolean {
  return isZerothReview(title) && reviewPhaseFromTitle(title) === '2'
}

export function zerothReviewTotalMax(title: string): number {
  return isPhase2ZerothReview(title) ? PHASE_2_ZEROTH_REVIEW_TOTAL_MAX : ZEROTH_REVIEW_TOTAL_MAX
}

function titleWithoutPhase(title: string): string {
  return title.trim().toLowerCase().replace(/^phase\s*2\s*/i, '')
}

function titleMatchesSlot(title: string, slot: ReviewSlot): boolean {
  const t = titleWithoutPhase(title)
  if (slot === '0th') {
    return t === 'zeroth review' || /\b0th\b/.test(t) || /\bzeroth\b/.test(t)
  }
  if (slot === '1st') {
    return /\b1st\b/.test(t) || /\bfirst\b/.test(t) || t === 'review 1' || t.includes('review-1')
  }
  if (slot === '2nd') {
    return (
      /\b2nd\b/.test(t) ||
      /\bsecond\b/.test(t) ||
      /\breview\s*ii\b/.test(t) ||
      t === 'review 2' ||
      t.includes('review-2')
    )
  }
  return /\b3rd\b/.test(t) || /\bthird\b/.test(t) || t === 'review 3' || t.includes('review-3')
}

export function matchReviewSlot(title: string, slot: ReviewSlot, phase: ReviewPhase = '1'): boolean {
  const titlePhase = reviewPhaseFromTitle(title)
  if (titlePhase && titlePhase !== phase) return false
  if (!titlePhase && phase === '2') return false
  return titleMatchesSlot(title, slot)
}

export function isProgressiveReviewSlot(slot: ReviewSlot): boolean {
  return slot === '1st' || slot === '2nd' || slot === '3rd'
}

export function computeZerothTotal(input: {
  novelty_idea: number
  abstract_content: number
  sdg_goal_mapping: number
}): number {
  return Number((input.novelty_idea + input.abstract_content + input.sdg_goal_mapping).toFixed(1))
}

export function computePhase2ZerothTotal(input: {
  remaining_modules_progress: number
  conference_paper_status: number
}): number {
  return Number((input.remaining_modules_progress + input.conference_paper_status).toFixed(1))
}

export function computeProgressiveTotal(input: Record<ProgressiveRubricKey, number>): number {
  return computeProgressiveTotalForRubrics(PROGRESSIVE_REVIEW_RUBRICS, input)
}

export function computeProgressiveTotalForRubrics(
  rubrics: readonly ProgressiveRubricConfig[],
  input: Record<ProgressiveRubricKey, number>,
): number {
  return Number(rubrics.reduce((sum, r) => sum + input[r.key], 0).toFixed(1))
}

export async function fetchStudentMarksForReview(teamReviewId: string): Promise<StudentReviewMarks[]> {
  const { data, error } = await supabase
    .from('student_review_marks')
    .select('*')
    .eq('team_review_id', teamReviewId)

  if (error) throw error
  return (data ?? []) as StudentReviewMarks[]
}

export async function fetchStudentMarksForReviews(teamReviewIds: string[]): Promise<StudentReviewMarks[]> {
  if (teamReviewIds.length === 0) return []
  const { data, error } = await supabase
    .from('student_review_marks')
    .select('*')
    .in('team_review_id', teamReviewIds)

  if (error) throw error
  return (data ?? []) as StudentReviewMarks[]
}

export async function upsertStudentZerothMarks(input: {
  teamReviewId: string
  teamId: string
  teamMemberId: string
  role: ReviewMarkerRole
  novelty_idea: number
  abstract_content: number
  sdg_goal_mapping: number
  markedBy: string
}): Promise<StudentReviewMarks> {
  const roles = reviewerRoleLookupOrder(input.role)
  let existing: { id: string; role: ReviewMarkerRole } | null = null

  for (const role of roles) {
    const { data } = await supabase
      .from('student_review_marks')
      .select('id, role')
      .eq('team_review_id', input.teamReviewId)
      .eq('team_member_id', input.teamMemberId)
      .eq('role', role)
      .maybeSingle()
    if (data?.id) {
      existing = data as { id: string; role: ReviewMarkerRole }
      break
    }
  }

  const basePayload = {
    team_review_id: input.teamReviewId,
    team_id: input.teamId,
    team_member_id: input.teamMemberId,
    novelty_idea: input.novelty_idea,
    abstract_content: input.abstract_content,
    sdg_goal_mapping: input.sdg_goal_mapping,
    remaining_modules_progress: null,
    conference_paper_status: null,
    marked_by: input.markedBy,
    updated_at: new Date().toISOString(),
  }

  if (existing?.id) {
    const { data, error } = await supabase
      .from('student_review_marks')
      .update({ ...basePayload, role: existing.role })
      .eq('id', existing.id)
      .select('*')
      .single()
    if (error) throwSaveError(error)
    return data as StudentReviewMarks
  }

  let lastError: { message?: string; details?: string; hint?: string; code?: string } | null = null
  for (const role of roles) {
    const { data, error } = await supabase
      .from('student_review_marks')
      .insert({ ...basePayload, role })
      .select('*')
      .single()
    if (!error) return data as StudentReviewMarks
    lastError = error
    if (!isRoleCompatibilityError(error)) throwSaveError(error)
  }
  throwSaveError(lastError)
}

export async function upsertStudentPhase2ZerothMarks(input: {
  teamReviewId: string
  teamId: string
  teamMemberId: string
  role: ReviewMarkerRole
  remaining_modules_progress: number
  conference_paper_status: number
  markedBy: string
}): Promise<StudentReviewMarks> {
  const roles = reviewerRoleLookupOrder(input.role)
  let existing: { id: string; role: ReviewMarkerRole } | null = null

  for (const role of roles) {
    const { data } = await supabase
      .from('student_review_marks')
      .select('id, role')
      .eq('team_review_id', input.teamReviewId)
      .eq('team_member_id', input.teamMemberId)
      .eq('role', role)
      .maybeSingle()
    if (data?.id) {
      existing = data as { id: string; role: ReviewMarkerRole }
      break
    }
  }

  const basePayload = {
    team_review_id: input.teamReviewId,
    team_id: input.teamId,
    team_member_id: input.teamMemberId,
    novelty_idea: 0,
    abstract_content: 0,
    sdg_goal_mapping: 0,
    remaining_modules_progress: input.remaining_modules_progress,
    conference_paper_status: input.conference_paper_status,
    marked_by: input.markedBy,
    updated_at: new Date().toISOString(),
  }

  if (existing?.id) {
    const { data, error } = await supabase
      .from('student_review_marks')
      .update({ ...basePayload, role: existing.role })
      .eq('id', existing.id)
      .select('*')
      .single()
    if (error) throwSaveError(error)
    return data as StudentReviewMarks
  }

  let lastError: { message?: string; details?: string; hint?: string; code?: string } | null = null
  for (const role of roles) {
    const { data, error } = await supabase
      .from('student_review_marks')
      .insert({ ...basePayload, role })
      .select('*')
      .single()
    if (!error) return data as StudentReviewMarks
    lastError = error
    if (!isRoleCompatibilityError(error)) throwSaveError(error)
  }
  throwSaveError(lastError)
}

export async function fetchProgressiveMarksForReview(
  teamReviewId: string,
): Promise<StudentProgressiveReviewMarks[]> {
  const { data, error } = await supabase
    .from('student_progressive_review_marks')
    .select('*')
    .eq('team_review_id', teamReviewId)

  if (error) throw error
  return (data ?? []) as StudentProgressiveReviewMarks[]
}

export async function upsertStudentProgressiveMarks(input: {
  teamReviewId: string
  teamId: string
  teamMemberId: string
  role: ReviewMarkerRole
  feasibility: number
  proposed_methodology: number
  background: number
  literature_survey: number
  reference_paper: number
  markedBy: string
}): Promise<StudentProgressiveReviewMarks> {
  const roles = reviewerRoleLookupOrder(input.role)
  let existing: { id: string; role: ReviewMarkerRole } | null = null

  for (const role of roles) {
    const { data } = await supabase
      .from('student_progressive_review_marks')
      .select('id, role')
      .eq('team_review_id', input.teamReviewId)
      .eq('team_member_id', input.teamMemberId)
      .eq('role', role)
      .maybeSingle()
    if (data?.id) {
      existing = data as { id: string; role: ReviewMarkerRole }
      break
    }
  }

  const basePayload = {
    team_review_id: input.teamReviewId,
    team_id: input.teamId,
    team_member_id: input.teamMemberId,
    feasibility: input.feasibility,
    proposed_methodology: input.proposed_methodology,
    background: input.background,
    literature_survey: input.literature_survey,
    reference_paper: input.reference_paper,
    marked_by: input.markedBy,
    updated_at: new Date().toISOString(),
  }

  if (existing?.id) {
    const { data, error } = await supabase
      .from('student_progressive_review_marks')
      .update({ ...basePayload, role: existing.role })
      .eq('id', existing.id)
      .select('*')
      .single()
    if (error) throwSaveError(error)
    return data as StudentProgressiveReviewMarks
  }

  let lastError: { message?: string; details?: string; hint?: string; code?: string } | null = null
  for (const role of roles) {
    const { data, error } = await supabase
      .from('student_progressive_review_marks')
      .insert({ ...basePayload, role })
      .select('*')
      .single()
    if (!error) return data as StudentProgressiveReviewMarks
    lastError = error
    if (!isRoleCompatibilityError(error)) throwSaveError(error)
  }
  throwSaveError(lastError)
}

export function marksKey(teamMemberId: string, role: ReviewMarkerRole): string {
  return `${teamMemberId}:${role}`
}

export function indexStudentMarks(rows: StudentReviewMarks[]): Record<string, StudentReviewMarks> {
  return Object.fromEntries(rows.map((r) => [marksKey(r.team_member_id, r.role), r]))
}

export function indexProgressiveMarks(
  rows: StudentProgressiveReviewMarks[],
): Record<string, StudentProgressiveReviewMarks> {
  return Object.fromEntries(rows.map((r) => [marksKey(r.team_member_id, r.role), r]))
}

export function lookupMarksForRole<T>(
  index: Record<string, T>,
  teamMemberId: string,
  role: ReviewMarkerRole,
): T | undefined {
  for (const candidate of reviewerRoleLookupOrder(role)) {
    const hit = index[marksKey(teamMemberId, candidate)]
    if (hit) return hit
  }
  return undefined
}
