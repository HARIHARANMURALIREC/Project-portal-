-- Students need the Phase 2 Zeroth Review row so they can upload the review PDF
-- from the student Reviews page, even before a coordinator schedule exists.

create or replace function public.ensure_phase2_zeroth_review(p_team_id uuid)
returns public.team_reviews
language plpgsql
security definer
set search_path = public
as $$
declare
  v_review public.team_reviews;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;

  if not (
    can_edit_student_review_marks(p_team_id, 'supervisor')
    or can_edit_student_review_marks(p_team_id, 'reviewer')
    or can_edit_student_review_marks(p_team_id, 'internal_reviewer')
    or can_edit_student_review_marks(p_team_id, 'external_reviewer')
    or p_team_id = get_my_team_id()
  ) then
    raise exception 'not authorized';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_team_id::text || ':phase2-zeroth'));

  select *
    into v_review
  from public.team_reviews
  where team_id = p_team_id
    and review_title = 'Phase 2 Zeroth Review'
  order by scheduled_at desc
  limit 1;

  if v_review.id is not null then
    return v_review;
  end if;

  insert into public.team_reviews (
    team_id,
    review_title,
    scheduled_at,
    announced_at,
    created_by
  )
  values (
    p_team_id,
    'Phase 2 Zeroth Review',
    now(),
    now(),
    auth.uid()
  )
  returning * into v_review;

  return v_review;
end;
$$;

revoke all on function public.ensure_phase2_zeroth_review(uuid) from public;
revoke execute on function public.ensure_phase2_zeroth_review(uuid) from anon;
grant execute on function public.ensure_phase2_zeroth_review(uuid) to authenticated;

notify pgrst, 'reload schema';
