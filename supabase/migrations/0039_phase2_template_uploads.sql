-- Keep Phase 1 and Phase 2 template submissions separate.
-- Existing rows stay Phase 1. Phase 2 starts with no student files.

alter table public.team_template_uploads
  add column if not exists review_phase text not null default '1';

alter table public.team_template_uploads
  drop constraint if exists team_template_uploads_review_phase_check;

alter table public.team_template_uploads
  add constraint team_template_uploads_review_phase_check
  check (review_phase in ('1', '2'));

alter table public.team_template_uploads
  drop constraint if exists team_template_uploads_team_id_template_type_key;

alter table public.team_template_uploads
  drop constraint if exists team_template_uploads_team_id_template_type_review_phase_key;

alter table public.team_template_uploads
  add constraint team_template_uploads_team_id_template_type_review_phase_key
  unique (team_id, template_type, review_phase);

notify pgrst, 'reload schema';
