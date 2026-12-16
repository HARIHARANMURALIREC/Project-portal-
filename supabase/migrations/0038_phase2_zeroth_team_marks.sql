-- Let supervisors and reviewers open Phase 2 Review 0 mark dropdowns for every allotted team,
-- even before the coordinator publishes the common schedule.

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

-- If faculty already opened Phase 2 Review 0, reuse that row when the coordinator schedules it.
create or replace function public.coordinator_schedule_review_for_all(
  p_review_title text,
  p_scheduled_at timestamptz,
  p_remarks text default null,
  p_scheduled_end_at timestamptz default null,
  p_announced_at timestamptz default null
)
returns table (
  schedule_group_id uuid,
  teams_scheduled integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group_id uuid := gen_random_uuid();
  v_count integer := 0;
  v_updated integer := 0;
  v_batch_id text;
  v_announced timestamptz := coalesce(p_announced_at, now());
  v_title text := trim(p_review_title);
begin
  if not is_lead_teacher() and not is_admin() and not is_batch_coordinator() then
    raise exception 'not authorized';
  end if;

  if p_review_title is null or length(v_title) = 0 then
    raise exception 'review title is required';
  end if;

  if p_scheduled_at is null then
    raise exception 'scheduled date/time is required';
  end if;

  if p_scheduled_end_at is not null and p_scheduled_end_at < p_scheduled_at then
    raise exception 'end date must be on or after start date';
  end if;

  if is_lead_teacher() or is_admin() then
    if v_title = 'Phase 2 Zeroth Review' then
      update public.team_reviews tr
      set
        scheduled_at = p_scheduled_at,
        scheduled_end_at = p_scheduled_end_at,
        announced_at = v_announced,
        remarks = nullif(trim(coalesce(p_remarks, '')), ''),
        schedule_group_id = v_group_id,
        updated_at = now()
      where tr.review_title = v_title;
      get diagnostics v_updated = row_count;
    end if;

    insert into team_reviews (
      team_id, review_title, scheduled_at, scheduled_end_at, announced_at,
      remarks, created_by, schedule_group_id
    )
    select t.id, v_title, p_scheduled_at, p_scheduled_end_at, v_announced,
           nullif(trim(coalesce(p_remarks, '')), ''), auth.uid(), v_group_id
    from teams t
    where v_title <> 'Phase 2 Zeroth Review'
       or not exists (
         select 1 from team_reviews tr
         where tr.team_id = t.id
           and tr.review_title = v_title
       );
  else
    v_batch_id := get_my_batch_coordinator_batch_id();
    if v_batch_id is null then
      raise exception 'no batch assigned to this coordinator';
    end if;

    if v_title = 'Phase 2 Zeroth Review' then
      update public.team_reviews tr
      set
        scheduled_at = p_scheduled_at,
        scheduled_end_at = p_scheduled_end_at,
        announced_at = v_announced,
        remarks = nullif(trim(coalesce(p_remarks, '')), ''),
        schedule_group_id = v_group_id,
        updated_at = now()
      from teams t
      where tr.team_id = t.id
        and t.batch_id = v_batch_id
        and tr.review_title = v_title;
      get diagnostics v_updated = row_count;
    end if;

    insert into team_reviews (
      team_id, review_title, scheduled_at, scheduled_end_at, announced_at,
      remarks, created_by, schedule_group_id
    )
    select t.id, v_title, p_scheduled_at, p_scheduled_end_at, v_announced,
           nullif(trim(coalesce(p_remarks, '')), ''), auth.uid(), v_group_id
    from teams t
    where t.batch_id = v_batch_id
      and (
        v_title <> 'Phase 2 Zeroth Review'
        or not exists (
          select 1 from team_reviews tr
          where tr.team_id = t.id
            and tr.review_title = v_title
        )
      );
  end if;

  get diagnostics v_count = row_count;
  return query select v_group_id, v_count + v_updated;
end;
$$;

revoke execute on function public.coordinator_schedule_review_for_all(text, timestamptz, text, timestamptz, timestamptz) from anon;
grant execute on function public.coordinator_schedule_review_for_all(text, timestamptz, text, timestamptz, timestamptz) to authenticated;

notify pgrst, 'reload schema';
