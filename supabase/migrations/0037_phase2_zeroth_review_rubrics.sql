-- Phase 2 Review 0 uses two 10-mark rubrics instead of Phase 1 Novelty / Abstract / SDG.
-- Phase 1 rows keep the existing three columns. Phase 2 rows fill the new columns.

alter table public.student_review_marks
  add column if not exists remaining_modules_progress numeric(4,1),
  add column if not exists conference_paper_status numeric(4,1);

alter table public.student_review_marks
  drop constraint if exists student_review_marks_remaining_modules_progress_check,
  drop constraint if exists student_review_marks_conference_paper_status_check;

alter table public.student_review_marks
  add constraint student_review_marks_remaining_modules_progress_check
    check (
      remaining_modules_progress is null
      or (remaining_modules_progress >= 0 and remaining_modules_progress <= 10)
    ),
  add constraint student_review_marks_conference_paper_status_check
    check (
      conference_paper_status is null
      or (conference_paper_status >= 0 and conference_paper_status <= 10)
    );

alter table public.student_review_marks
  drop column if exists total;

alter table public.student_review_marks
  add column total numeric(5,1) generated always as (
    case
      when remaining_modules_progress is not null
       and conference_paper_status is not null
        then remaining_modules_progress + conference_paper_status
      else novelty_idea + abstract_content + sdg_goal_mapping
    end
  ) stored;
