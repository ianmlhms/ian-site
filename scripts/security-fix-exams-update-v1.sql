-- =============================================================
-- security-fix-exams-update-v1.sql  -- APPLIED 4 Dec 2026
-- Run:  supabase db query --linked -f scripts/security-fix-exams-update-v1.sql
--
-- exams_update (from waves-3-7.sql): the WITH CHECK was only
-- "class = my_class()", so an admin could edit an exam only when the
-- resulting row had the admin's own class. Now admins may edit any
-- class; creators still cannot move an exam to another class.
-- USING clause unchanged. Idempotent.
-- =============================================================
begin;
drop policy if exists exams_update on public.exams;
create policy exams_update on public.exams
  for update to authenticated
  using (created_by = auth.uid() or public.is_admin())
  with check (public.is_admin() or class = public.my_class());
commit;

select policyname, qual, with_check from pg_policies
 where tablename = 'exams' and policyname = 'exams_update';
