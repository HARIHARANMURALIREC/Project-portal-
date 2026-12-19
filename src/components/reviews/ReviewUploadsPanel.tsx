import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Download, FileArchive, Trash2 } from 'lucide-react'
import * as XLSX from 'xlsx'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Input'
import { TableSkeleton } from '@/components/LoadingSkeleton'
import { useCoordinatorTeams } from '@/hooks/useCoordinatorTeams'
import {
  fetchAllCoordinatorTeams,
  fetchAllReviewFiles,
  fetchAllTeamReviews,
} from '@/lib/coordinatorData'
import {
  buildReviewFilesZip,
  deleteReviewFile,
  getReviewFileDownloadUrl,
  triggerBlobDownload,
  type ZipReviewFileEntry,
} from '@/lib/reviewFiles'
import { formatReviewSchedule, STANDARD_REVIEW_TITLES } from '@/lib/reviews'
import { matchReviewSlot, reviewPhaseFromTitle, reviewSlotLabel, type ReviewPhase } from '@/lib/reviewMarks'
import { teamBatchOptions, teamMatchesFilters, uniqueSorted } from '@/lib/teamFilters'
import {
  TEMPLATE_CONFIGS,
  PHASE2_LEGACY_TEMPLATE_CONFIGS,
  PHASE2_TEMPLATE_CONFIGS,
  SECOND_REVIEW_TEMPLATE_CONFIGS,
  SECOND_REVIEW_UPLOAD_TYPES,
  buildTemplateFilesZip,
  deleteTeamTemplateUpload,
  fetchAllTeamTemplateUploads,
  getTemplateFileUrl,
  type TeamTemplateUpload,
  type TemplateConfig,
  type TemplateType,
  templateUploadPhase,
} from '@/lib/templateUploads'
import type { TeamReview, TeamReviewFile, TeamWithDetails } from '@/types/database'

const FIRST_REVIEW_TITLE = 'First Review'
const FIRST_REVIEW_UPLOAD_TYPES = TEMPLATE_CONFIGS.map((c) => c.type)
const NO_PROOF_CONFIGS: TemplateConfig[] = []

function buildTemplateReviewRows(
  teams: TeamWithDetails[],
  batchFilter: string,
  supervisorFilter: string,
  reviewerFilter: string,
  search: string,
  uploadFilter: string,
  uploadsByTeam: Map<string, Map<TemplateType, TeamTemplateUpload>>,
  reviewByTeam: Map<string, TeamReview>,
  uploadTypes: TemplateType[],
) {
  return teams
    .filter((team) =>
      teamMatchesFilters(team, {
        batchId: batchFilter,
        supervisor: supervisorFilter,
        reviewer: reviewerFilter,
        search,
      }),
    )
    .map((team) => {
      const byType = uploadsByTeam.get(team.id)
      const uploads = Object.fromEntries(
        uploadTypes.map((type) => [type, byType?.get(type) ?? null]),
      ) as Record<TemplateType, TeamTemplateUpload | null>
      return {
        team,
        review: reviewByTeam.get(team.id) ?? null,
        uploads,
      }
    })
    .filter(({ review, uploads }) => {
      if (!uploadFilter) return true
      const uploadedCount = uploadTypes.filter((t) => uploads[t]).length
      if (uploadFilter === 'all_uploaded') return uploadedCount === uploadTypes.length
      if (uploadFilter === 'incomplete') return uploadedCount < uploadTypes.length
      if (uploadFilter === 'none_scheduled') return review == null
      if (uploadFilter.startsWith('missing:')) {
        const type = uploadFilter.slice('missing:'.length) as TemplateType
        return uploads[type] == null
      }
      return true
    })
}

function DownloadLink({ file }: { file: TeamReviewFile }) {
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      disabled={busy}
      className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:underline dark:text-violet-300"
      onClick={() => {
        void (async () => {
          setBusy(true)
          try {
            const url = await getReviewFileDownloadUrl(file.storage_path)
            window.open(url, '_blank', 'noopener,noreferrer')
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Download failed')
          } finally {
            setBusy(false)
          }
        })()
      }}
    >
      <Download className="h-3.5 w-3.5" />
      {busy ? '…' : file.file_type.toUpperCase()}
    </button>
  )
}

function DeleteFileButton({ file, onDeleted }: { file: TeamReviewFile; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      disabled={busy}
      title={`Delete ${file.file_type.toUpperCase()}`}
      className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300 disabled:opacity-50"
      onClick={() => {
        if (!window.confirm(`Delete ${file.original_filename}?\n\nThis cannot be undone.`)) return
        void (async () => {
          setBusy(true)
          try {
            await deleteReviewFile(file)
            toast.success(`${file.file_type.toUpperCase()} deleted`)
            onDeleted()
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Delete failed')
          } finally {
            setBusy(false)
          }
        })()
      }}
    >
      <Trash2 className="h-3.5 w-3.5" />
      {busy ? '…' : 'Delete'}
    </button>
  )
}

function TemplateDownloadLink({ upload }: { upload: TeamTemplateUpload }) {
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      disabled={busy}
      className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:underline dark:text-violet-300"
      onClick={() => {
        void (async () => {
          setBusy(true)
          try {
            const url = await getTemplateFileUrl(upload.storage_path)
            window.open(url, '_blank', 'noopener,noreferrer')
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Download failed')
          } finally {
            setBusy(false)
          }
        })()
      }}
    >
      <Download className="h-3.5 w-3.5" />
      {busy ? '…' : 'File'}
    </button>
  )
}

function TemplateDeleteButton({
  upload,
  onDeleted,
}: {
  upload: TeamTemplateUpload
  onDeleted: () => void
}) {
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      disabled={busy}
      title={`Delete ${upload.original_filename}`}
      className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300 disabled:opacity-50"
      onClick={() => {
        if (!window.confirm(`Delete ${upload.original_filename}?\n\nThis cannot be undone.`)) return
        void (async () => {
          setBusy(true)
          try {
            await deleteTeamTemplateUpload(upload)
            toast.success('File deleted')
            onDeleted()
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Delete failed')
          } finally {
            setBusy(false)
          }
        })()
      }}
    >
      <Trash2 className="h-3.5 w-3.5" />
      {busy ? '…' : 'Delete'}
    </button>
  )
}

function TemplateUploadCell({
  upload,
  showDelete,
  onDeleted,
  earlier = [],
}: {
  upload: TeamTemplateUpload | null
  showDelete: boolean
  onDeleted: () => void
  earlier?: { label: string; upload: TeamTemplateUpload }[]
}) {
  return (
    <div className="space-y-2">
      {upload ? (
        <div>
          <div className="flex items-center gap-2">
            <TemplateDownloadLink upload={upload} />
            {showDelete && <TemplateDeleteButton upload={upload} onDeleted={onDeleted} />}
          </div>
          <p className="mt-0.5 max-w-[160px] truncate text-xs text-slate-500">{upload.original_filename}</p>
        </div>
      ) : (
        <span className="text-xs font-medium text-amber-700 dark:text-amber-300">Missing</span>
      )}
      {earlier.length > 0 && (
        <div className="space-y-1 border-t border-slate-100 pt-1.5 dark:border-slate-800">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Earlier uploads</p>
          {earlier.map(({ label, upload: e }) => (
            <div key={e.id} className="flex items-center gap-2">
              <span className="w-24 truncate text-xs text-slate-500">{label}</span>
              <TemplateDownloadLink upload={e} />
              {showDelete && <TemplateDeleteButton upload={e} onDeleted={onDeleted} />}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function ReviewUploadsPanel({ exportPrefix = 'review-uploads', showDelete = false }: { exportPrefix?: string; showDelete?: boolean } = {}) {
  const queryClient = useQueryClient()
  const coordinatorScoped = exportPrefix.startsWith('coordinator')
  const [batchFilter, setBatchFilter] = useState('')
  const [supervisorFilter, setSupervisorFilter] = useState('')
  const [reviewerFilter, setReviewerFilter] = useState('')
  const [reviewTitleFilter, setReviewTitleFilter] = useState(FIRST_REVIEW_TITLE)
  const [uploadFilter, setUploadFilter] = useState('')
  const [search, setSearch] = useState('')
  const [zipBusy, setZipBusy] = useState(false)
  const [zipProgress, setZipProgress] = useState<string | null>(null)

  const selectedReviewPhase: ReviewPhase = reviewPhaseFromTitle(reviewTitleFilter) ?? '1'
  const isFirstReviewView = Boolean(reviewTitleFilter) && matchReviewSlot(reviewTitleFilter, '1st', selectedReviewPhase)
  const isSecondReviewView = Boolean(reviewTitleFilter) && matchReviewSlot(reviewTitleFilter, '2nd', selectedReviewPhase)
  const isTemplateReviewView = isFirstReviewView || isSecondReviewView
  const isZerothReviewView = Boolean(reviewTitleFilter) && matchReviewSlot(reviewTitleFilter, '0th', selectedReviewPhase)
  const hidePptColumn = isZerothReviewView
  const isPhase2ZerothView = isZerothReviewView && selectedReviewPhase === '2'
  const proofConfigs = isPhase2ZerothView ? PHASE2_TEMPLATE_CONFIGS : NO_PROOF_CONFIGS
  const fileColumnCount = (hidePptColumn ? 1 : 2) + proofConfigs.length
  const legacyProofConfigs = isPhase2ZerothView ? PHASE2_LEGACY_TEMPLATE_CONFIGS : NO_PROOF_CONFIGS
  const activeTemplateConfigs = isSecondReviewView ? SECOND_REVIEW_TEMPLATE_CONFIGS : TEMPLATE_CONFIGS
  const activeUploadTypes = isSecondReviewView ? SECOND_REVIEW_UPLOAD_TYPES : FIRST_REVIEW_UPLOAD_TYPES

  const invalidateFiles = () =>
    void queryClient.invalidateQueries({ queryKey: ['coordinator-all-review-files'] })
  const invalidateTemplateUploads = () =>
    void queryClient.invalidateQueries({ queryKey: ['all-team-template-uploads'] })

  const coordinatorTeamsQuery = useCoordinatorTeams()
  const allTeamsQuery = useQuery({
    queryKey: ['coordinator-teams', 'all'],
    queryFn: fetchAllCoordinatorTeams,
    enabled: !coordinatorScoped,
  })

  const { data: teams = [], isLoading: teamsLoading } = coordinatorScoped
    ? coordinatorTeamsQuery
    : allTeamsQuery
  const { data: reviews = [], isLoading: reviewsLoading } = useQuery({
    queryKey: ['coordinator-all-reviews'],
    queryFn: fetchAllTeamReviews,
  })
  const { data: files = [], isLoading: filesLoading } = useQuery({
    queryKey: ['coordinator-all-review-files'],
    queryFn: fetchAllReviewFiles,
  })
  const { data: templateUploads = [], isLoading: templatesLoading } = useQuery({
    queryKey: ['all-team-template-uploads'],
    queryFn: fetchAllTeamTemplateUploads,
  })

  const isLoading = teamsLoading || reviewsLoading || filesLoading || templatesLoading

  const batches = useMemo(() => teamBatchOptions(teams), [teams])
  const supervisors = useMemo(() => uniqueSorted(teams.map((t) => t.supervisor_name)), [teams])
  const reviewers = useMemo(() => uniqueSorted(teams.map((t) => t.reviewer_name)), [teams])

  const rows = useMemo(() => {
    const reviewsByTeam = new Map<string, typeof reviews>()
    for (const r of reviews) {
      const list = reviewsByTeam.get(r.team_id) ?? []
      list.push(r)
      reviewsByTeam.set(r.team_id, list)
    }
    const filesByReview = new Map<string, TeamReviewFile[]>()
    for (const f of files) {
      const list = filesByReview.get(f.team_review_id) ?? []
      list.push(f)
      filesByReview.set(f.team_review_id, list)
    }

    return teams.map((team) => {
      const teamReviews = (reviewsByTeam.get(team.id) ?? []).slice().sort(
        (a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime(),
      )
      return {
        team,
        reviews: teamReviews.map((review) => {
          const reviewFiles = filesByReview.get(review.id) ?? []
          return {
            review,
            pdf: reviewFiles.find((f) => f.file_type === 'pdf') ?? null,
            ppt: reviewFiles.find((f) => f.file_type === 'ppt') ?? null,
          }
        }),
      }
    })
  }, [teams, reviews, files])

  const uploadsByTeam = useMemo(() => {
    const map = new Map<string, Map<TemplateType, TeamTemplateUpload>>()
    for (const upload of templateUploads) {
      if (templateUploadPhase(upload) !== selectedReviewPhase) continue
      let byType = map.get(upload.team_id)
      if (!byType) {
        byType = new Map()
        map.set(upload.team_id, byType)
      }
      byType.set(upload.template_type, upload)
    }
    return map
  }, [templateUploads, selectedReviewPhase])

  const earlierProofs = (teamId: string) =>
    legacyProofConfigs.flatMap((cfg) => {
      const upload = uploadsByTeam.get(teamId)?.get(cfg.type)
      return upload ? [{ label: cfg.label, upload }] : []
    })

  const firstReviewByTeam = useMemo(() => {
    const map = new Map<string, TeamReview>()
    for (const r of reviews) {
      if (!matchReviewSlot(r.review_title, '1st', selectedReviewPhase)) continue
      const existing = map.get(r.team_id)
      if (!existing || new Date(r.scheduled_at) < new Date(existing.scheduled_at)) {
        map.set(r.team_id, r)
      }
    }
    return map
  }, [reviews, selectedReviewPhase])

  const secondReviewByTeam = useMemo(() => {
    const map = new Map<string, TeamReview>()
    for (const r of reviews) {
      if (!matchReviewSlot(r.review_title, '2nd', selectedReviewPhase)) continue
      const existing = map.get(r.team_id)
      if (!existing || new Date(r.scheduled_at) < new Date(existing.scheduled_at)) {
        map.set(r.team_id, r)
      }
    }
    return map
  }, [reviews, selectedReviewPhase])

  const firstReviewRows = useMemo(
    () =>
      buildTemplateReviewRows(
        teams,
        batchFilter,
        supervisorFilter,
        reviewerFilter,
        search,
        uploadFilter,
        uploadsByTeam,
        firstReviewByTeam,
        FIRST_REVIEW_UPLOAD_TYPES,
      ),
    [
      teams,
      batchFilter,
      supervisorFilter,
      reviewerFilter,
      search,
      uploadFilter,
      uploadsByTeam,
      firstReviewByTeam,
    ],
  )

  const secondReviewRows = useMemo(
    () =>
      buildTemplateReviewRows(
        teams,
        batchFilter,
        supervisorFilter,
        reviewerFilter,
        search,
        uploadFilter,
        uploadsByTeam,
        secondReviewByTeam,
        SECOND_REVIEW_UPLOAD_TYPES,
      ),
    [
      teams,
      batchFilter,
      supervisorFilter,
      reviewerFilter,
      search,
      uploadFilter,
      uploadsByTeam,
      secondReviewByTeam,
    ],
  )

  const templateReviewRows = isSecondReviewView ? secondReviewRows : firstReviewRows

  const filtered = useMemo(() => {
    return rows
      .filter(({ team }) =>
        teamMatchesFilters(team, {
          batchId: batchFilter,
          supervisor: supervisorFilter,
          reviewer: reviewerFilter,
          search,
        }),
      )
      .map(({ team, reviews: teamReviews }) => {
        const matching = reviewTitleFilter
          ? teamReviews.filter((r) => r.review.review_title === reviewTitleFilter)
          : teamReviews
        let nextReviews = matching
        if (uploadFilter === 'none_scheduled') {
          return matching.length === 0 ? { team, reviews: [] as typeof teamReviews } : null
        }
        if (uploadFilter.startsWith('missing:')) {
          const type = uploadFilter.slice('missing:'.length) as TemplateType
          if (uploadsByTeam.get(team.id)?.get(type)) return null
        } else if (uploadFilter === 'proofs_complete') {
          const byType = uploadsByTeam.get(team.id)
          if (!PHASE2_TEMPLATE_CONFIGS.every((c) => byType?.get(c.type))) return null
        } else if (uploadFilter === 'pdf_missing') {
          nextReviews = nextReviews.filter((r) => !r.pdf)
        } else if (uploadFilter === 'ppt_missing') {
          nextReviews = nextReviews.filter((r) => !r.ppt)
        } else if (uploadFilter === 'both') {
          nextReviews = nextReviews.filter((r) => (hidePptColumn ? !!r.pdf : r.pdf && r.ppt))
        } else if (uploadFilter === 'incomplete') {
          nextReviews = nextReviews.filter((r) => (hidePptColumn ? !r.pdf : !r.pdf || !r.ppt))
        }

        if (nextReviews.length > 0) return { team, reviews: nextReviews }
        // Zeroth Review lists every team in scope, even before its review is scheduled.
        const showUnscheduled =
          matching.length === 0 &&
          (isZerothReviewView
            ? uploadFilter !== 'both'
            : !reviewTitleFilter && !uploadFilter)
        return showUnscheduled ? { team, reviews: [] as typeof teamReviews } : null
      })
      .filter((row): row is NonNullable<typeof row> => row != null)
  }, [
    rows,
    batchFilter,
    supervisorFilter,
    reviewerFilter,
    reviewTitleFilter,
    uploadFilter,
    search,
    hidePptColumn,
    isZerothReviewView,
    uploadsByTeam,
  ])

  const stats = useMemo(() => {
    if (isTemplateReviewView) {
      const counts = Object.fromEntries(activeUploadTypes.map((t) => [t, 0])) as Record<
        TemplateType,
        number
      >
      let scheduled = 0
      for (const row of templateReviewRows) {
        if (row.review) scheduled += 1
        for (const type of activeUploadTypes) {
          if (row.uploads[type]) counts[type] += 1
        }
      }
      if (isSecondReviewView) {
        return {
          teams: templateReviewRows.length,
          scheduled,
          withPdf: counts.second_review_report,
          withPpt: counts.second_review_ppt,
          withReport: counts.second_review_report,
          withJournal: counts.second_journal_papers,
        }
      }
      return {
        teams: templateReviewRows.length,
        scheduled,
        withPdf: counts.literature_survey,
        withPpt: counts.first_review_ppt,
        withReport: counts.review_report,
        withJournal: counts.journal_papers,
      }
    }

    let withPdf = 0
    let withPpt = 0
    let scheduled = 0
    for (const row of filtered) {
      for (const r of row.reviews) {
        scheduled += 1
        if (r.pdf) withPdf += 1
        if (r.ppt) withPpt += 1
      }
    }
    const proofCounts = Object.fromEntries(
      PHASE2_TEMPLATE_CONFIGS.map((cfg) => [
        cfg.type,
        filtered.filter(({ team }) => uploadsByTeam.get(team.id)?.get(cfg.type)).length,
      ]),
    ) as Partial<Record<TemplateType, number>>
    return {
      scheduled,
      withPdf,
      withPpt,
      teams: filtered.length,
      withReport: 0,
      withJournal: 0,
      proofCounts,
    }
  }, [filtered, templateReviewRows, isTemplateReviewView, isSecondReviewView, activeUploadTypes, uploadsByTeam])

  const clearFilters = () => {
    setBatchFilter('')
    setSupervisorFilter('')
    setReviewerFilter('')
    setReviewTitleFilter(FIRST_REVIEW_TITLE)
    setUploadFilter('')
    setSearch('')
  }

  const zipEntries = useMemo((): ZipReviewFileEntry[] => {
    if (isTemplateReviewView) return []

    const entries: ZipReviewFileEntry[] = []
    for (const { team, reviews: teamReviews } of filtered) {
      for (const { review, pdf, ppt } of teamReviews) {
        if (pdf) {
          entries.push({
            storage_path: pdf.storage_path,
            original_filename: pdf.original_filename,
            batchCode: team.batch_code,
            reviewTitle: review.review_title,
          })
        }
        if (!hidePptColumn && ppt) {
          entries.push({
            storage_path: ppt.storage_path,
            original_filename: ppt.original_filename,
            batchCode: team.batch_code,
            reviewTitle: review.review_title,
          })
        }
      }
      const proofFolder = teamReviews[0]?.review.review_title ?? reviewTitleFilter
      for (const cfg of [...proofConfigs, ...legacyProofConfigs]) {
        const upload = uploadsByTeam.get(team.id)?.get(cfg.type)
        if (!upload) continue
        entries.push({
          storage_path: upload.storage_path,
          original_filename: upload.original_filename,
          batchCode: team.batch_code,
          reviewTitle: `${proofFolder}/${cfg.label}`,
          source: 'template',
        })
      }
    }
    return entries
  }, [filtered, isTemplateReviewView, hidePptColumn, proofConfigs, legacyProofConfigs, uploadsByTeam, reviewTitleFilter])

  const templateReviewZipCount = useMemo(() => {
    if (!isTemplateReviewView) return 0
    let count = 0
    for (const { uploads } of templateReviewRows) {
      for (const type of activeUploadTypes) {
        if (uploads[type]) count += 1
      }
    }
    return count
  }, [templateReviewRows, isTemplateReviewView, activeUploadTypes])

  const exportExcel = () => {
    if (isTemplateReviewView) {
      const reviewLabel = isSecondReviewView
        ? reviewSlotLabel(selectedReviewPhase, '2nd')
        : reviewSlotLabel(selectedReviewPhase, '1st')
      const exportRows = templateReviewRows.map(({ team, review, uploads }) => {
        const base = {
          'Team ID': team.batch_code,
          Supervisor: team.supervisor_name ?? '',
          Reviewer: team.reviewer_name ?? '',
          [reviewLabel]: review
            ? formatReviewSchedule(review.scheduled_at, review.scheduled_end_at)
            : 'Not scheduled',
        }
        const docCols = Object.fromEntries(
          activeTemplateConfigs.map((cfg) => [
            cfg.label,
            uploads[cfg.type]?.original_filename ?? 'Missing',
          ]),
        )
        return { ...base, ...docCols }
      })
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(exportRows), reviewLabel)
      const slug = `${selectedReviewPhase === '2' ? 'phase2-' : ''}${isSecondReviewView ? 'second-review' : 'first-review'}`
      XLSX.writeFile(wb, `${exportPrefix}-${slug}-${new Date().toISOString().slice(0, 10)}.xlsx`)
      toast.success(`${reviewLabel} report downloaded`)
      return
    }

  const proofColumns = (teamId: string) => {
    if (proofConfigs.length === 0) return {}
    const earlier = earlierProofs(teamId)
      .map(({ label, upload }) => `${label}: ${upload.original_filename}`)
      .join('; ')
    return {
      ...Object.fromEntries(
        proofConfigs.map((cfg) => [
          cfg.label,
          uploadsByTeam.get(teamId)?.get(cfg.type)?.original_filename ?? 'Missing',
        ]),
      ),
      'Earlier uploads': earlier,
    }
  }

    const exportRows = filtered.flatMap(({ team, reviews: teamReviews }) => {
      if (teamReviews.length === 0) {
        return [
          {
            'Team ID': team.batch_code,
            Supervisor: team.supervisor_name ?? '',
            Reviewer: team.reviewer_name ?? '',
            Review: isZerothReviewView ? 'Not scheduled' : '—',
            PDF: 'No',
            ...(hidePptColumn ? {} : { PPT: 'No', 'PPT filename': '' }),
            'PDF filename': '',
            ...proofColumns(team.id),
          },
        ]
      }
      return teamReviews.map(({ review, pdf, ppt }) => ({
        'Team ID': team.batch_code,
        Supervisor: team.supervisor_name ?? '',
        Reviewer: team.reviewer_name ?? '',
        Review: review.review_title,
        Scheduled: formatReviewSchedule(review.scheduled_at, review.scheduled_end_at),
        PDF: pdf ? 'Yes' : 'No',
        ...(hidePptColumn
          ? {}
          : {
              PPT: ppt ? 'Yes' : 'No',
              'PPT filename': ppt?.original_filename ?? '',
            }),
        'PDF filename': pdf?.original_filename ?? '',
        ...proofColumns(team.id),
      }))
    })
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(exportRows), 'Uploads')
    XLSX.writeFile(wb, `${exportPrefix}-${new Date().toISOString().slice(0, 10)}.xlsx`)
    toast.success('Upload report downloaded')
  }

  const downloadZip = () => {
    if (isTemplateReviewView) {
      const entries = templateReviewRows.flatMap(({ team, uploads }) =>
        activeUploadTypes.flatMap((type) => {
          const upload = uploads[type]
          if (!upload) return []
          const label = activeTemplateConfigs.find((c) => c.type === type)?.label ?? type
          return [
            {
              storage_path: upload.storage_path,
              original_filename: upload.original_filename,
              batchCode: team.batch_code,
              documentLabel: label,
            },
          ]
        }),
      )
      if (entries.length === 0) {
        toast.error('No uploaded files match the current filters')
        return
      }
      void (async () => {
        setZipBusy(true)
        setZipProgress(`0 / ${entries.length}`)
        try {
          const blob = await buildTemplateFilesZip(entries, (done, total) => {
            setZipProgress(`${done} / ${total}`)
          })
          const stamp = new Date().toISOString().slice(0, 10)
          const slug = `${selectedReviewPhase === '2' ? 'phase2-' : ''}${isSecondReviewView ? 'second-review' : 'first-review'}`
          triggerBlobDownload(blob, `${exportPrefix}-${slug}-${stamp}.zip`)
          toast.success(`Downloaded ZIP with ${entries.length} file${entries.length === 1 ? '' : 's'}`)
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'ZIP download failed')
        } finally {
          setZipBusy(false)
          setZipProgress(null)
        }
      })()
      return
    }

    if (zipEntries.length === 0) {
      toast.error('No uploaded files match the current filters')
      return
    }

    void (async () => {
      setZipBusy(true)
      setZipProgress(`0 / ${zipEntries.length}`)
      try {
        const blob = await buildReviewFilesZip(zipEntries, (done, total) => {
          setZipProgress(`${done} / ${total}`)
        })
        const stamp = new Date().toISOString().slice(0, 10)
        triggerBlobDownload(blob, `${exportPrefix}-${stamp}.zip`)
        toast.success(`Downloaded ZIP with ${zipEntries.length} file${zipEntries.length === 1 ? '' : 's'}`)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'ZIP download failed')
      } finally {
        setZipBusy(false)
        setZipProgress(null)
      }
    })()
  }

  const tableEmpty = isTemplateReviewView ? templateReviewRows.length === 0 : filtered.length === 0
  const exportDisabled = isLoading || tableEmpty

  return (
    <>
      <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">
        {isFirstReviewView
          ? `${reviewSlotLabel(selectedReviewPhase, '1st')} schedule and template uploads (Literature Survey, PPT, Review Report, Journal Papers) for every team.`
          : isSecondReviewView
            ? `${reviewSlotLabel(selectedReviewPhase, '2nd')} schedule and uploads (Conference Paper / Journal Papers, Review Report, Second Review PPT) for every team.`
            : isPhase2ZerothView
              ? 'Phase 2 Zeroth Review PDF plus each team\'s Conference Documents (Acceptance, Payment Proof, and Certificate in one PDF). Download individual files, pack filtered uploads as a ZIP, or export status to Excel.'
              : hidePptColumn
              ? `PDF (abstract) uploads for ${reviewSlotLabel(selectedReviewPhase, '0th')}. Download individual files, pack filtered uploads as a ZIP, or export status to Excel.`
              : 'PDF and PPT uploads for every team. Download individual files, pack filtered uploads as a ZIP, or export status to Excel.'}
      </p>
      <div className="mb-4 flex flex-wrap gap-3">
        <Card padding="sm" className="inline-flex items-center gap-2">
          <span className="text-lg font-bold text-slate-900 dark:text-slate-100">{stats.teams}</span>
          <span className="text-xs text-slate-500">teams shown</span>
        </Card>
        <Card padding="sm" className="inline-flex items-center gap-2">
          <span className="text-lg font-bold text-slate-900 dark:text-slate-100">{stats.scheduled}</span>
          <span className="text-xs text-slate-500">
            {isTemplateReviewView
              ? isSecondReviewView
                ? 'second reviews scheduled'
                : 'first reviews scheduled'
              : 'scheduled reviews'}
          </span>
        </Card>
        {isTemplateReviewView ? (
          <>
            {isSecondReviewView ? (
              <>
                <Card padding="sm" className="inline-flex items-center gap-2 border-sky-100 dark:border-sky-800">
                  <span className="text-lg font-bold text-sky-700 dark:text-sky-300">{stats.withJournal}</span>
                  <span className="text-xs text-sky-700 dark:text-sky-300">Conference / Journal Papers</span>
                </Card>
                <Card padding="sm" className="inline-flex items-center gap-2 border-violet-100 dark:border-violet-800">
                  <span className="text-lg font-bold text-violet-700 dark:text-violet-300">{stats.withReport}</span>
                  <span className="text-xs text-violet-700 dark:text-violet-300">Review Report</span>
                </Card>
                <Card padding="sm" className="inline-flex items-center gap-2 border-orange-100 dark:border-orange-800">
                  <span className="text-lg font-bold text-orange-700 dark:text-orange-300">{stats.withPpt}</span>
                  <span className="text-xs text-orange-700 dark:text-orange-300">Second Review PPT</span>
                </Card>
              </>
            ) : (
              <>
                <Card padding="sm" className="inline-flex items-center gap-2 border-rose-100 dark:border-rose-800">
                  <span className="text-lg font-bold text-rose-700 dark:text-rose-300">{stats.withPdf}</span>
                  <span className="text-xs text-rose-700 dark:text-rose-300">Literature Survey</span>
                </Card>
                <Card padding="sm" className="inline-flex items-center gap-2 border-orange-100 dark:border-orange-800">
                  <span className="text-lg font-bold text-orange-700 dark:text-orange-300">{stats.withPpt}</span>
                  <span className="text-xs text-orange-700 dark:text-orange-300">First Review PPT</span>
                </Card>
                <Card padding="sm" className="inline-flex items-center gap-2 border-violet-100 dark:border-violet-800">
                  <span className="text-lg font-bold text-violet-700 dark:text-violet-300">{stats.withReport}</span>
                  <span className="text-xs text-violet-700 dark:text-violet-300">Review Report</span>
                </Card>
                <Card padding="sm" className="inline-flex items-center gap-2 border-sky-100 dark:border-sky-800">
                  <span className="text-lg font-bold text-sky-700 dark:text-sky-300">{stats.withJournal}</span>
                  <span className="text-xs text-sky-700 dark:text-sky-300">Journal Papers</span>
                </Card>
              </>
            )}
          </>
        ) : (
          <>
            <Card padding="sm" className="inline-flex items-center gap-2 border-emerald-100 dark:border-emerald-800">
              <span className="text-lg font-bold text-emerald-700 dark:text-emerald-300">{stats.withPdf}</span>
              <span className="text-xs text-emerald-700 dark:text-emerald-300">PDF uploaded</span>
            </Card>
            {!hidePptColumn && (
              <Card padding="sm" className="inline-flex items-center gap-2 border-sky-100 dark:border-sky-800">
                <span className="text-lg font-bold text-sky-700 dark:text-sky-300">{stats.withPpt}</span>
                <span className="text-xs text-sky-700 dark:text-sky-300">PPT uploaded</span>
              </Card>
            )}
            {proofConfigs.map((cfg) => (
              <Card key={cfg.type} padding="sm" className="inline-flex items-center gap-2 border-violet-100 dark:border-violet-800">
                <span className="text-lg font-bold text-violet-700 dark:text-violet-300">
                  {stats.proofCounts?.[cfg.type] ?? 0}
                </span>
                <span className="text-xs text-violet-700 dark:text-violet-300">{cfg.label}</span>
              </Card>
            ))}
          </>
        )}
      </div>

      <Card className="mb-4" padding="md">
        <div className="flex flex-wrap items-end gap-3">
          <Select label="Batch" value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)}>
            <option value="">All batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </Select>
          <Select
            label="Supervisor"
            value={supervisorFilter}
            onChange={(e) => setSupervisorFilter(e.target.value)}
          >
            <option value="">All supervisors</option>
            {supervisors.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Select
            label="Reviewer"
            value={reviewerFilter}
            onChange={(e) => setReviewerFilter(e.target.value)}
          >
            <option value="">All reviewers</option>
            {reviewers.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </Select>
          <Select
            label="Review"
            value={reviewTitleFilter}
            onChange={(e) => {
              setReviewTitleFilter(e.target.value)
              setUploadFilter('')
            }}
          >
            <option value="">All reviews</option>
            {STANDARD_REVIEW_TITLES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
          <Select label="Upload status" value={uploadFilter} onChange={(e) => setUploadFilter(e.target.value)}>
            <option value="">All statuses</option>
            {isFirstReviewView ? (
              <>
                <option value="all_uploaded">All 4 uploaded</option>
                <option value="incomplete">Missing any upload</option>
                <option value="missing:literature_survey">Literature Survey missing</option>
                <option value="missing:first_review_ppt">First Review PPT missing</option>
                <option value="missing:review_report">Review Report missing</option>
                <option value="missing:journal_papers">Journal Papers missing</option>
                <option value="none_scheduled">No {reviewSlotLabel(selectedReviewPhase, '1st')} scheduled</option>
              </>
            ) : isSecondReviewView ? (
              <>
                <option value="all_uploaded">All 3 uploaded</option>
                <option value="incomplete">Missing any upload</option>
                <option value="missing:second_journal_papers">Conference / Journal Papers missing</option>
                <option value="missing:second_review_report">Review Report missing</option>
                <option value="missing:second_review_ppt">Second Review PPT missing</option>
                <option value="none_scheduled">No {reviewSlotLabel(selectedReviewPhase, '2nd')} scheduled</option>
              </>
            ) : hidePptColumn ? (
              <>
                <option value="pdf_missing">PDF missing</option>
                <option value="both">PDF uploaded</option>
                {isPhase2ZerothView && (
                  <>
                    <option value="proofs_complete">Conference Documents uploaded</option>
                    {PHASE2_TEMPLATE_CONFIGS.map((cfg) => (
                      <option key={cfg.type} value={`missing:${cfg.type}`}>
                        {cfg.label} missing
                      </option>
                    ))}
                  </>
                )}
                <option value="none_scheduled">No review scheduled</option>
              </>
            ) : (
              <>
                <option value="both">PDF + PPT uploaded</option>
                <option value="incomplete">Missing PDF or PPT</option>
                <option value="pdf_missing">PDF missing</option>
                <option value="ppt_missing">PPT missing</option>
                <option value="none_scheduled">No review scheduled</option>
              </>
            )}
          </Select>
          <div className="min-w-[200px] flex-1">
            <Input
              label="Search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Team / supervisor / student…"
            />
          </div>
          <Button variant="secondary" onClick={clearFilters}>
            Clear
          </Button>
          <Button
            variant="secondary"
            onClick={downloadZip}
            disabled={
              isLoading ||
              zipBusy ||
              (isTemplateReviewView ? templateReviewZipCount === 0 : zipEntries.length === 0)
            }
            className="gap-1.5"
          >
            <FileArchive className="h-4 w-4" />
            {zipBusy
              ? `Zipping ${zipProgress ?? ''}…`
              : `Download ZIP (${isTemplateReviewView ? templateReviewZipCount : zipEntries.length})`}
          </Button>
          <Button onClick={exportExcel} disabled={exportDisabled}>
            Export Excel
          </Button>
        </div>
      </Card>

      {isLoading ? (
        <TableSkeleton rows={10} />
      ) : isTemplateReviewView ? (
        <TemplateReviewUploadsTable
          rows={templateReviewRows}
          showDelete={showDelete}
          onDeleted={invalidateTemplateUploads}
          reviewColumnLabel={isSecondReviewView ? reviewSlotLabel(selectedReviewPhase, '2nd') : reviewSlotLabel(selectedReviewPhase, '1st')}
          uploadConfigs={activeTemplateConfigs}
          uploadTypes={activeUploadTypes}
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-700">
              <thead className="bg-slate-50 dark:bg-slate-800/80">
                <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <th className="px-4 py-3">Team</th>
                  <th className="px-4 py-3">Supervisor</th>
                  <th className="px-4 py-3">Reviewer</th>
                  <th className="px-4 py-3">Review</th>
                  <th className="px-4 py-3">{isPhase2ZerothView ? 'Review PDF' : 'PDF (abstract)'}</th>
                  {!hidePptColumn && <th className="px-4 py-3">PPT</th>}
                  {proofConfigs.map((cfg) => (
                    <th key={cfg.type} className="px-4 py-3">
                      {cfg.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4 + fileColumnCount}
                      className="px-4 py-8 text-center text-slate-500 dark:text-slate-400"
                    >
                      No teams match these filters.
                    </td>
                  </tr>
                ) : (
                  filtered.flatMap(({ team, reviews: teamReviews }) => {
                    if (teamReviews.length === 0) {
                      return [
                        <tr key={team.id} className="bg-white dark:bg-app-surface">
                          <td className="px-4 py-3 font-mono font-semibold text-violet-700 dark:text-violet-300">
                            {team.batch_code}
                          </td>
                          <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{team.supervisor_name ?? '—'}</td>
                          <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{team.reviewer_name ?? '—'}</td>
                          {isZerothReviewView ? (
                            <>
                              <td className="px-4 py-3 text-slate-500">Not scheduled</td>
                              <td className="px-4 py-3">
                                <span className="text-xs font-medium text-amber-700 dark:text-amber-300">Missing</span>
                              </td>
                              {proofConfigs.map((cfg) => (
                                <td key={cfg.type} className="px-4 py-3">
                                  <TemplateUploadCell
                                    upload={uploadsByTeam.get(team.id)?.get(cfg.type) ?? null}
                                    showDelete={showDelete}
                                    onDeleted={invalidateTemplateUploads}
                                    earlier={earlierProofs(team.id)}
                                  />
                                </td>
                              ))}
                            </>
                          ) : (
                            <td className="px-4 py-3 text-slate-500" colSpan={1 + fileColumnCount}>
                              No review scheduled
                            </td>
                          )}
                        </tr>,
                      ]
                    }
                    return teamReviews.map(({ review, pdf, ppt }, idx) => (
                      <tr key={`${team.id}-${review.id}`} className="bg-white dark:bg-app-surface">
                        {idx === 0 && (
                          <>
                            <td className="px-4 py-3 font-mono font-semibold text-violet-700 dark:text-violet-300" rowSpan={teamReviews.length}>
                              {team.batch_code}
                            </td>
                            <td className="px-4 py-3 text-slate-700 dark:text-slate-300" rowSpan={teamReviews.length}>
                              {team.supervisor_name ?? '—'}
                            </td>
                            <td className="px-4 py-3 text-slate-700 dark:text-slate-300" rowSpan={teamReviews.length}>
                              {team.reviewer_name ?? '—'}
                            </td>
                          </>
                        )}
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900 dark:text-slate-100">{review.review_title}</p>
                          <p className="text-xs text-slate-500">
                            {formatReviewSchedule(review.scheduled_at, review.scheduled_end_at)}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          {pdf ? (
                            <div>
                              <div className="flex items-center gap-2">
                                <DownloadLink file={pdf} />
                                {showDelete && (
                                  <DeleteFileButton file={pdf} onDeleted={invalidateFiles} />
                                )}
                              </div>
                              <p className="mt-0.5 max-w-[180px] truncate text-xs text-slate-500">{pdf.original_filename}</p>
                            </div>
                          ) : (
                            <span className="text-xs font-medium text-amber-700 dark:text-amber-300">Missing</span>
                          )}
                        </td>
                        {!hidePptColumn && (
                          <td className="px-4 py-3">
                            {ppt ? (
                              <div>
                                <div className="flex items-center gap-2">
                                  <DownloadLink file={ppt} />
                                  {showDelete && (
                                    <DeleteFileButton file={ppt} onDeleted={invalidateFiles} />
                                  )}
                                </div>
                                <p className="mt-0.5 max-w-[180px] truncate text-xs text-slate-500">{ppt.original_filename}</p>
                              </div>
                            ) : (
                              <span className="text-xs font-medium text-amber-700 dark:text-amber-300">Missing</span>
                            )}
                          </td>
                        )}
                        {idx === 0 &&
                          proofConfigs.map((cfg) => (
                            <td key={cfg.type} className="px-4 py-3" rowSpan={teamReviews.length}>
                              <TemplateUploadCell
                                upload={uploadsByTeam.get(team.id)?.get(cfg.type) ?? null}
                                showDelete={showDelete}
                                onDeleted={invalidateTemplateUploads}
                                earlier={earlierProofs(team.id)}
                              />
                            </td>
                          ))}
                      </tr>
                    ))
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  )
}

function TemplateReviewUploadsTable({
  rows,
  showDelete,
  onDeleted,
  reviewColumnLabel,
  uploadConfigs,
  uploadTypes,
}: {
  rows: {
    team: TeamWithDetails
    review: TeamReview | null
    uploads: Record<TemplateType, TeamTemplateUpload | null>
  }[]
  showDelete: boolean
  onDeleted: () => void
  reviewColumnLabel: string
  uploadConfigs: TemplateConfig[]
  uploadTypes: TemplateType[]
}) {
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-700">
          <thead className="bg-slate-50 dark:bg-slate-800/80">
            <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <th className="px-4 py-3" rowSpan={2}>
                Team
              </th>
              <th className="px-4 py-3" rowSpan={2}>
                Supervisor
              </th>
              <th className="px-4 py-3" rowSpan={2}>
                Reviewer
              </th>
              <th className="px-4 py-3" rowSpan={2}>
                {reviewColumnLabel}
              </th>
              <th className="px-4 py-2 text-center" colSpan={uploadConfigs.length}>
                Uploads
              </th>
            </tr>
            <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {uploadConfigs.map((cfg) => (
                <th key={cfg.type} className="px-4 py-2 font-semibold normal-case tracking-normal">
                  {cfg.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={4 + uploadConfigs.length}
                  className="px-4 py-8 text-center text-slate-500 dark:text-slate-400"
                >
                  No teams match these filters.
                </td>
              </tr>
            ) : (
              rows.map(({ team, review, uploads }) => (
                <tr key={team.id} className="bg-white dark:bg-app-surface">
                  <td className="px-4 py-3 font-mono font-semibold text-violet-700 dark:text-violet-300">
                    {team.batch_code}
                  </td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{team.supervisor_name ?? '—'}</td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{team.reviewer_name ?? '—'}</td>
                  <td className="px-4 py-3">
                    {review ? (
                      <>
                        <p className="font-medium text-slate-900 dark:text-slate-100">{review.review_title}</p>
                        <p className="text-xs text-slate-500">
                          {formatReviewSchedule(review.scheduled_at, review.scheduled_end_at)}
                        </p>
                      </>
                    ) : (
                      <span className="text-xs font-medium text-slate-500">Not scheduled</span>
                    )}
                  </td>
                  {uploadTypes.map((type) => (
                    <td key={type} className="px-4 py-3">
                      <TemplateUploadCell
                        upload={uploads[type]}
                        showDelete={showDelete}
                        onDeleted={onDeleted}
                      />
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
