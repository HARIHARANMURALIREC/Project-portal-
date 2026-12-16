import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ensurePhase2ZerothReview } from '@/lib/reviews'

/** Creates the Phase 2 Review 0 row when faculty open a team so mark dropdowns can save. */
export function useEnsurePhase2ZerothReview(teamId: string, enabled: boolean) {
  const queryClient = useQueryClient()

  return useQuery({
    queryKey: ['ensure-phase2-zeroth-review', teamId],
    queryFn: async () => {
      const review = await ensurePhase2ZerothReview(teamId)
      await queryClient.invalidateQueries({ queryKey: ['team-reviews', teamId] })
      return review
    },
    enabled,
    staleTime: 5 * 60_000,
    retry: 1,
  })
}
