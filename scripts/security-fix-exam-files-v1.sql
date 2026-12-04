-- =============================================================
-- security-fix-exam-files-v1.sql  -- APPLIED 4 Dec 2026
-- Run:  supabase db query --linked -f scripts/security-fix-exam-files-v1.sql
--
-- What it closes (LOW)  The storage read policy exam_files_read trusts
--   exam_notes.file_url. A classmate could insert a note whose file_url
--   points at someone else's object path and then sign it. Now file_url
--   must be null or start with the writer's own folder (uid || '/'),
--   the same rule as the exam_files_insert storage policy.
-- Existing conditions are kept. Idempotent (policy replaced in one tx).
-- =============================================================
begin;
drop policy if exists exam_notes_insert on public.exam_notes;
create policy exam_notes_insert on public.exam_notes
  for insert to authenticated
  with check (
    class = public.my_class()
    and created_by = auth.uid()
    and (file_url is null or file_url like (auth.uid()::text || '/%'))
  );
commit;

select policyname, with_check from pg_policies
 where tablename = 'exam_notes' and policyname = 'exam_notes_insert';
