-- Allow per-student Zeroth Review marks for Phase 2 as well as Phase 1.
-- Phase 2 reviews are stored as separate team_reviews rows titled "Phase 2 Zeroth Review".

drop policy if exists "Teachers can insert student review marks" on student_review_marks;

create policy "Teachers can insert student review marks"
  on student_review_marks for insert
  to authenticated
  with check (
    can_edit_student_review_marks(team_id, role)
    and marked_by = auth.uid()
    and exists (
      select 1 from team_reviews tr
      where tr.id = team_review_id
        and tr.team_id = team_id
        and (
          tr.review_title = 'Zeroth Review'
          or tr.review_title = 'Phase 2 Zeroth Review'
          or lower(tr.review_title) like '%zeroth%'
        )
    )
    and exists (
      select 1 from team_members tm
      where tm.id = team_member_id
        and tm.team_id = team_id
    )
  );
