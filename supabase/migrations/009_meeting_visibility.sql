-- 009: a counsellor can see the name of a student who booked a meeting with them,
-- even when they aren't that student's assigned counsellor.
create or replace function public.has_meeting_with_me(student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.meetings m where m.student_id = student and m.counselor_id = auth.uid())
$$;

drop policy "profiles: read own, staff directory, counselor's students" on public.profiles;
create policy "profiles: read own, staff directory, counselor's students"
  on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or role in ('counselor', 'admin')
    or public.counsels(id)
    or public.has_shared_essay_with_me(id)
    or public.asked_me_for_letter(id)
    or public.has_meeting_with_me(id)
  );
