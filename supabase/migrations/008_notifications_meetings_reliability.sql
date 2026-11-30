-- 008: notifications (in-app + email), replies, meeting booking, error log, scheduled jobs,
-- and account export/deletion.

-- ---------------------------------------------------------------------------
-- Private settings and job bookkeeping (not exposed through the API).
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;

create table private.settings (key text primary key, value text not null);
create table private.job_runs (job text primary key, last_run_at timestamptz not null default now(), detail text);

-- Scheduled jobs call in with a shared secret (CRON_SECRET in Vercel). Stored here, never in the browser.
create or replace function private.job_ok(secret text)
returns boolean language sql stable security definer set search_path = private, public as $$
  select coalesce(length(secret) >= 32 and secret = (select value from private.settings where key = 'job_secret'), false)
$$;

-- ---------------------------------------------------------------------------
-- Email preferences
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column email_updates boolean not null default true,
  add column email_digest boolean not null default true;

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  kind text not null,
  title text not null,
  body text,
  href text,
  read_at timestamptz,
  emailed_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc);
create index on public.notifications (created_at) where emailed_at is null;
alter table public.notifications enable row level security;
create policy "notifications: read own" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "notifications: delete own" on public.notifications for delete to authenticated using (user_id = auth.uid());

create or replace function public.mark_notifications_read(ids uuid[] default null)
returns void language sql security definer set search_path = public as $$
  update public.notifications set read_at = now()
  where user_id = auth.uid() and read_at is null and (ids is null or id = any(ids))
$$;

-- Internal: called only from triggers. Repeated events of the same kind on the same page fold
-- into the one unread notification, so ten comments make one bell item and one email.
create or replace function public.notify(recipient uuid, actor uuid, kind text, title text, body text, href text)
returns void language plpgsql security definer set search_path = public as $$
declare existing uuid;
begin
  if recipient is null or recipient = actor then return; end if;
  select n.id into existing from public.notifications n
  where n.user_id = recipient and n.kind = notify.kind and n.href is not distinct from notify.href
    and n.read_at is null and n.created_at > now() - interval '12 hours'
  limit 1;
  if existing is not null then
    update public.notifications n set title = notify.title, body = notify.body, actor_id = actor, created_at = now() where n.id = existing;
  else
    insert into public.notifications (user_id, actor_id, kind, title, body, href)
    values (recipient, actor, kind, title, left(body, 400), href);
  end if;
end $$;
revoke execute on function public.notify(uuid, uuid, text, text, text, text) from public, anon, authenticated;

create or replace function public.display_name(person uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(full_name, ''), split_part(email, '@', 1), 'Someone') from public.profiles where id = person
$$;

-- Essays: sent for review, reviewed, meeting set.
create or replace function public.notify_essay()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.submitted_at is not null and new.submitted_at is distinct from old.submitted_at then
    perform public.notify(new.counselor_id, new.user_id, 'essay_submitted',
      public.display_name(new.user_id) || ' sent an essay for review', new.title, '/counselor/essays/' || new.id);
  end if;
  if new.review_status is distinct from old.review_status and new.review_status = 'reviewed' then
    perform public.notify(new.user_id, coalesce(auth.uid(), new.counselor_id), 'essay_reviewed',
      'Your counsellor reviewed “' || new.title || '”', 'Open the Feedback tab to see the comments.', '/essays/' || new.id);
  end if;
  if new.meeting_at is not null and new.meeting_at is distinct from old.meeting_at then
    perform public.notify(new.user_id, coalesce(auth.uid(), new.counselor_id), 'essay_meeting',
      'Meeting set to discuss “' || new.title || '”', to_char(new.meeting_at at time zone 'Asia/Ulaanbaatar', 'Dy DD Mon, HH24:MI'), '/essays/' || new.id);
  end if;
  return new;
end $$;
create trigger notify_essay after update on public.user_essays for each row execute function public.notify_essay();

-- Replies under a specific essay comment.
alter table public.essay_feedback add column parent_id uuid references public.essay_feedback (id) on delete cascade;

create or replace function public.notify_essay_comment()
returns trigger language plpgsql security definer set search_path = public as $$
declare e record;
begin
  select id, user_id, counselor_id, title into e from public.user_essays where id = new.essay_id;
  if new.author_id = e.user_id then
    perform public.notify(e.counselor_id, new.author_id, 'essay_reply',
      public.display_name(new.author_id) || ' replied on “' || e.title || '”', new.comment, '/counselor/essays/' || e.id);
  else
    perform public.notify(e.user_id, new.author_id, 'essay_comment',
      'New comments on “' || e.title || '”', new.comment, '/essays/' || e.id);
  end if;
  return new;
end $$;
create trigger notify_essay_comment after insert on public.essay_feedback for each row execute function public.notify_essay_comment();

-- Whole-profile reviews.
create or replace function public.notify_profile_review()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.status = 'submitted' then
    perform public.notify(new.counselor_id, new.student_id, 'profile_submitted',
      public.display_name(new.student_id) || ' sent their whole profile for feedback', new.student_note, '/counselor/profiles/' || new.id);
  elsif tg_op = 'UPDATE' and new.status = 'reviewed' and old.status is distinct from 'reviewed' then
    perform public.notify(new.student_id, new.counselor_id, 'profile_reviewed',
      'Your counsellor sent feedback on your profile', new.overall_feedback, '/profile?view=preview');
  end if;
  return new;
end $$;
create trigger notify_profile_review after insert or update on public.profile_reviews for each row execute function public.notify_profile_review();

-- Tasks.
create or replace function public.notify_task()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.notify(new.student_id, new.created_by, 'task',
    'New task from your counsellor: ' || new.title,
    case when new.due_date is not null then 'Due ' || to_char(new.due_date, 'Dy DD Mon') else new.details end, '/dashboard');
  return new;
end $$;
create trigger notify_task after insert on public.counselor_tasks for each row execute function public.notify_task();

-- Counsellor letters.
create or replace function public.notify_letter()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.notify(new.counselor_id, new.student_id, 'letter_requested',
      public.display_name(new.student_id) || ' asked you for a recommendation letter',
      coalesce(new.student_message, case when new.due_date is not null then 'Needed by ' || to_char(new.due_date, 'DD Mon YYYY') end),
      '/counselor/letters/' || new.id);
  elsif new.status = 'done' and old.status <> 'done' then
    perform public.notify(new.student_id, new.counselor_id, 'letter_done',
      'Your counsellor finished your recommendation letter', 'It stays confidential, as universities expect.', '/recommenders');
  end if;
  return new;
end $$;
create trigger notify_letter after insert or update on public.counselor_letters for each row execute function public.notify_letter();

-- ---------------------------------------------------------------------------
-- Conversations on a profile review or a recommendation letter.
-- ---------------------------------------------------------------------------
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  topic text not null check (topic in ('profile_review', 'letter')),
  topic_id uuid not null,
  student_id uuid not null references public.profiles (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index on public.comments (topic, topic_id, created_at);
alter table public.comments enable row level security;

-- Who is in the conversation: the student, and the counsellor the review or letter belongs to.
create or replace function public.topic_parties(t text, tid uuid, out student uuid, out counselor uuid, out open_to_student boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if t = 'profile_review' then
    select r.student_id, r.counselor_id, r.status <> 'draft' into student, counselor, open_to_student from public.profile_reviews r where r.id = tid;
  elsif t = 'letter' then
    select l.student_id, l.counselor_id, true into student, counselor, open_to_student from public.counselor_letters l where l.id = tid;
  end if;
end $$;

create or replace function public.in_topic(t text, tid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    (p.student = auth.uid() and p.open_to_student) or p.counselor = auth.uid() or public.counsels(p.student) or public.is_admin(),
    false)
  from public.topic_parties(t, tid) p
$$;

create policy "comments: read" on public.comments for select to authenticated using (public.in_topic(topic, topic_id));
create policy "comments: write" on public.comments for insert to authenticated
  with check (author_id = auth.uid() and public.in_topic(topic, topic_id));
create policy "comments: delete own" on public.comments for delete to authenticated using (author_id = auth.uid());

create or replace function public.prepare_comment()
returns trigger language plpgsql security definer set search_path = public as $$
declare p record;
begin
  select * into p from public.topic_parties(new.topic, new.topic_id);
  if p.student is null then raise exception 'Conversation not found'; end if;
  new.student_id := p.student;
  new.body := btrim(new.body);
  return new;
end $$;
create trigger prepare_comment before insert on public.comments for each row execute function public.prepare_comment();

create or replace function public.notify_comment()
returns trigger language plpgsql security definer set search_path = public as $$
declare p record; place text;
begin
  select * into p from public.topic_parties(new.topic, new.topic_id);
  place := case new.topic when 'letter' then 'your recommendation letter' else 'your profile feedback' end;
  if new.author_id = p.student then
    perform public.notify(p.counselor, new.author_id, 'comment',
      public.display_name(new.author_id) || ' replied about ' || replace(place, 'your ', 'their '), new.body,
      case new.topic when 'letter' then '/counselor/letters/' else '/counselor/profiles/' end || new.topic_id);
  else
    perform public.notify(p.student, new.author_id, 'comment',
      'Your counsellor wrote about ' || place, new.body,
      case new.topic when 'letter' then '/recommenders' else '/profile' end);
  end if;
  return new;
end $$;
create trigger notify_comment after insert on public.comments for each row execute function public.notify_comment();

-- ---------------------------------------------------------------------------
-- Meetings: counsellors publish weekly hours, students book a slot.
-- Times are in the school's time zone, Asia/Ulaanbaatar.
-- ---------------------------------------------------------------------------
create table public.availability (
  id uuid primary key default gen_random_uuid(),
  counselor_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7), -- 1 = Monday
  start_time time not null,
  end_time time not null,
  slot_minutes smallint not null default 30 check (slot_minutes in (15, 20, 30, 45, 60)),
  location text check (length(location) <= 200),
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);
create index on public.availability (counselor_id, weekday);
alter table public.availability enable row level security;
create policy "availability: read" on public.availability for select to authenticated using (true);
create policy "availability: own" on public.availability for all to authenticated
  using (counselor_id = auth.uid() and public.is_staff())
  with check (counselor_id = auth.uid() and public.is_staff());

create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  counselor_id uuid not null references public.profiles (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  topic text check (length(topic) <= 500),
  location text check (length(location) <= 200),
  status text not null default 'booked' check (status in ('booked', 'cancelled')),
  cancelled_by uuid references public.profiles (id) on delete set null,
  cancel_reason text check (length(cancel_reason) <= 300),
  reminder_sent_at timestamptz,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create unique index meetings_no_double_booking on public.meetings (counselor_id, starts_at) where status = 'booked';
create index on public.meetings (student_id, starts_at);
create index on public.meetings (starts_at) where status = 'booked';
alter table public.meetings enable row level security;
create policy "meetings: read" on public.meetings for select to authenticated
  using (student_id = auth.uid() or counselor_id = auth.uid() or public.counsels(student_id));
create policy "meetings: book" on public.meetings for insert to authenticated
  with check (
    status = 'booked' and reminder_sent_at is null
    and exists (select 1 from public.profiles p where p.id = counselor_id and p.role in ('counselor', 'admin'))
    and (student_id = auth.uid() or (counselor_id = auth.uid() and public.counsels(student_id)) or public.is_admin())
  );
create policy "meetings: update" on public.meetings for update to authenticated
  using (student_id = auth.uid() or counselor_id = auth.uid() or public.is_admin())
  with check (student_id = auth.uid() or counselor_id = auth.uid() or public.is_admin());

-- Busy times for a counsellor, without revealing who booked them.
create or replace function public.counselor_busy(counselor uuid, from_ts timestamptz, to_ts timestamptz)
returns table (starts_at timestamptz, ends_at timestamptz) language sql stable security definer set search_path = public as $$
  select m.starts_at, m.ends_at from public.meetings m
  where m.counselor_id = counselor and m.status = 'booked' and m.starts_at < to_ts and m.ends_at > from_ts
$$;

create or replace function public.guard_meeting()
returns trigger language plpgsql security definer set search_path = public as $$
declare local timestamp; slot record; open_count int;
begin
  if tg_op = 'INSERT' then
    if new.starts_at < now() + interval '1 hour' then raise exception 'Pick a time at least an hour from now'; end if;
    if new.starts_at > now() + interval '60 days' then raise exception 'Meetings can be booked up to 60 days ahead'; end if;
    -- Students book only inside the counsellor's published hours, on the slot grid.
    if auth.uid() = new.student_id and not public.is_staff() then
      local := new.starts_at at time zone 'Asia/Ulaanbaatar';
      select * into slot from public.availability a
      where a.counselor_id = new.counselor_id
        and a.weekday = extract(isodow from local)
        and local::time >= a.start_time
        and (local::time + make_interval(mins => a.slot_minutes)) <= a.end_time
        and (extract(epoch from (local::time - a.start_time))::int / 60) % a.slot_minutes = 0
      limit 1;
      if slot is null then raise exception 'That time is not one of your counsellor''s open slots'; end if;
      new.ends_at := new.starts_at + make_interval(mins => slot.slot_minutes);
      new.location := coalesce(new.location, slot.location);
      select count(*) into open_count from public.meetings m
      where m.student_id = new.student_id and m.status = 'booked' and m.starts_at > now();
      if open_count >= 3 then raise exception 'You already have 3 upcoming meetings. Cancel one to book another.'; end if;
    end if;
    if exists (select 1 from public.meetings m where m.counselor_id = new.counselor_id and m.status = 'booked'
               and m.starts_at < new.ends_at and m.ends_at > new.starts_at) then
      raise exception 'That time was just taken. Please pick another.';
    end if;
    new.cancelled_by := null; new.cancel_reason := null;
    return new;
  end if;

  if auth.uid() is null then return new; end if; -- scheduled jobs (reminders)
  if new.student_id is distinct from old.student_id or new.counselor_id is distinct from old.counselor_id
     or new.created_by is distinct from old.created_by or new.reminder_sent_at is distinct from old.reminder_sent_at then
    raise exception 'Those details cannot change';
  end if;
  if old.status = 'cancelled' and new.status = 'booked' then raise exception 'Book a new time instead'; end if;
  if auth.uid() = old.student_id and not public.is_staff() then
    if new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at
       or new.location is distinct from old.location then
      raise exception 'Cancel and book a new time to change it';
    end if;
  end if;
  if new.status = 'cancelled' and old.status = 'booked' then
    new.cancelled_by := auth.uid();
  end if;
  return new;
end $$;
create trigger guard_meeting before insert or update on public.meetings for each row execute function public.guard_meeting();

create or replace function public.notify_meeting()
returns trigger language plpgsql security definer set search_path = public as $$
declare at_text text; other uuid; who uuid;
begin
  at_text := to_char(new.starts_at at time zone 'Asia/Ulaanbaatar', 'Dy DD Mon, HH24:MI');
  who := coalesce(auth.uid(), new.created_by);
  if tg_op = 'INSERT' then
    other := case when who = new.student_id then new.counselor_id else new.student_id end;
    perform public.notify(other, who, 'meeting_booked',
      case when other = new.counselor_id then public.display_name(new.student_id) || ' booked a meeting' else 'Your counsellor booked a meeting with you' end,
      at_text || coalesce(' · ' || new.topic, ''),
      case when other = new.counselor_id then '/counselor/meetings' else '/meetings' end);
  elsif new.status = 'cancelled' and old.status = 'booked' then
    other := case when new.cancelled_by = new.student_id then new.counselor_id else new.student_id end;
    perform public.notify(other, new.cancelled_by, 'meeting_cancelled',
      'Meeting on ' || at_text || ' was cancelled', new.cancel_reason,
      case when other = new.counselor_id then '/counselor/meetings' else '/meetings' end);
  end if;
  return new;
end $$;
create trigger notify_meeting after insert or update on public.meetings for each row execute function public.notify_meeting();

-- ---------------------------------------------------------------------------
-- Error log. Anyone can report (rate-limited); only admins read it.
-- ---------------------------------------------------------------------------
create table public.error_events (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('server', 'client')),
  message text not null,
  digest text,
  path text,
  detail text,
  user_id uuid,
  created_at timestamptz not null default now()
);
create index on public.error_events (created_at desc);
alter table public.error_events enable row level security;
create policy "error_events: admin" on public.error_events for all to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.report_error(source text, message text, path text default null, digest text default null, detail text default null)
returns void language plpgsql security definer set search_path = public as $$
declare recent int; admin_id uuid;
begin
  if source not in ('server', 'client') then return; end if;
  select count(*) into recent from public.error_events where created_at > now() - interval '1 hour';
  if recent >= 300 then return; end if;
  insert into public.error_events (source, message, path, digest, detail, user_id)
  values (source, left(coalesce(message, 'Unknown error'), 1000), left(path, 300), left(digest, 100), left(detail, 4000), auth.uid());
  for admin_id in select id from public.profiles where role = 'admin' loop
    perform public.notify(admin_id, null, 'site_error', 'The site had an error',
      left(coalesce(message, 'Unknown error'), 200) || coalesce(' · ' || path, ''), '/admin/health');
  end loop;
end $$;
grant execute on function public.report_error(text, text, text, text, text) to anon, authenticated;

create or replace function public.site_health()
returns jsonb language plpgsql stable security definer set search_path = public, private as $$
begin
  if not public.is_admin() then return null; end if;
  return jsonb_build_object(
    'jobs', coalesce((select jsonb_object_agg(job, jsonb_build_object('at', last_run_at, 'detail', detail)) from private.job_runs), '{}'::jsonb),
    'unsent_emails', (select count(*) from public.notifications where emailed_at is null and created_at > now() - interval '2 days'),
    'errors_24h', (select count(*) from public.error_events where created_at > now() - interval '24 hours'),
    'job_secret_set', exists (select 1 from private.settings where key = 'job_secret')
  );
end $$;

-- ---------------------------------------------------------------------------
-- Scheduled jobs (called by the server with the secret, as the anonymous role).
-- ---------------------------------------------------------------------------
create or replace function public.job_heartbeat(secret text, job_name text, note text default null)
returns boolean language plpgsql security definer set search_path = public, private as $$
begin
  if not private.job_ok(secret) then return false; end if;
  insert into private.job_runs (job, last_run_at, detail) values (job_name, now(), note)
  on conflict (job) do update set last_run_at = excluded.last_run_at, detail = excluded.detail;
  return true;
end $$;

-- Claims unsent notifications so two senders never email the same one.
create or replace function public.job_claim_emails(secret text, max_rows int default 50)
returns table (id uuid, email text, full_name text, kind text, title text, body text, href text)
language plpgsql security definer set search_path = public, private as $$
#variable_conflict use_column
begin
  if not private.job_ok(secret) then return; end if;
  -- Turned-off recipients are marked handled without an email.
  update public.notifications n set emailed_at = now()
  from public.profiles p
  where p.id = n.user_id and n.emailed_at is null and (not p.email_updates or p.email is null);
  return query
  with picked as (
    select n.id from public.notifications n
    where n.emailed_at is null and n.created_at > now() - interval '2 days'
    order by n.created_at limit max_rows for update skip locked
  )
  update public.notifications n set emailed_at = now()
  from picked, public.profiles p
  where n.id = picked.id and p.id = n.user_id
  returning n.id, p.email, p.full_name, n.kind, n.title, n.body, n.href;
end $$;

create or replace function public.job_unclaim_emails(secret text, ids uuid[])
returns void language plpgsql security definer set search_path = public, private as $$
begin
  if not private.job_ok(secret) then return; end if;
  update public.notifications set emailed_at = null where id = any(ids);
end $$;

-- Meetings in the next 36 hours that haven't had a reminder. Claimed as they're returned.
create or replace function public.job_claim_meeting_reminders(secret text)
returns table (id uuid, starts_at timestamptz, ends_at timestamptz, topic text, location text,
               student_email text, student_name text, student_ok boolean,
               counselor_email text, counselor_name text, counselor_ok boolean)
language plpgsql security definer set search_path = public, private as $$
#variable_conflict use_column
begin
  if not private.job_ok(secret) then return; end if;
  return query
  update public.meetings m set reminder_sent_at = now()
  from public.profiles s, public.profiles c
  where s.id = m.student_id and c.id = m.counselor_id and m.status = 'booked' and m.reminder_sent_at is null
    and m.starts_at > now() and m.starts_at < now() + interval '36 hours'
  returning m.id, m.starts_at, m.ends_at, m.topic, m.location,
    s.email, s.full_name, s.email_updates, c.email, c.full_name, c.email_updates;
end $$;

-- Everything the weekly summary needs, in one call.
create or replace function public.job_digest_data(secret text)
returns jsonb language plpgsql stable security definer set search_path = public, private as $$
begin
  if not private.job_ok(secret) then return null; end if;
  return jsonb_build_object(
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'email', p.email, 'name', p.full_name, 'counselor', p.assigned_counselor_id, 'wants', p.email_digest,
        'open_tasks', (select count(*) from public.counselor_tasks t where t.student_id = p.id and t.done_at is null),
        'overdue_tasks', (select count(*) from public.counselor_tasks t where t.student_id = p.id and t.done_at is null and t.due_date < current_date),
        'last_practice', (select max(a.created_at) from public.sat_attempts a where a.user_id = p.id),
        'last_essay_edit', (select max(e.updated_at) from public.user_essays e where e.user_id = p.id),
        'next_meeting', (select min(m.starts_at) from public.meetings m where m.student_id = p.id and m.status = 'booked' and m.starts_at > now()),
        'unread', (select count(*) from public.notifications n where n.user_id = p.id and n.read_at is null),
        'universities', coalesce((select jsonb_agg(jsonb_build_object('name', u.name, 'round', uu.round, 'status', uu.status, 'deadlines', u.deadlines))
           from public.user_universities uu join public.universities u on u.id = uu.university_id where uu.user_id = p.id), '[]'::jsonb)
      )) from public.profiles p where p.role = 'student' and p.email is not null), '[]'::jsonb),
    'counselors', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'email', c.email, 'name', c.full_name, 'wants', c.email_digest,
        'letters', (select count(*) from public.counselor_letters l where l.counselor_id = c.id and l.status <> 'done'),
        'essays', (select count(*) from public.user_essays e where e.counselor_id = c.id and e.review_status = 'submitted'),
        'reviews', (select count(*) from public.profile_reviews r where r.counselor_id = c.id and r.status = 'submitted'),
        'meetings', (select count(*) from public.meetings m where m.counselor_id = c.id and m.status = 'booked' and m.starts_at > now() and m.starts_at < now() + interval '7 days')
      )) from public.profiles c where c.role in ('counselor', 'admin') and c.email is not null), '[]'::jsonb)
  );
end $$;

grant usage on schema public to anon;
grant execute on function public.job_heartbeat(text, text, text), public.job_claim_emails(text, int), public.job_unclaim_emails(text, uuid[]),
  public.job_claim_meeting_reminders(text), public.job_digest_data(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Your data: students can delete their own account. Staff accounts are removed by an admin,
-- so letters and notes a counsellor owns don't vanish by accident.
-- ---------------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if public.app_role() <> 'student' then raise exception 'Staff accounts are removed by an admin'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Helpers used only inside policies and triggers.
revoke execute on function public.display_name(uuid), public.topic_parties(text, uuid) from public, anon, authenticated;
revoke execute on function public.counselor_busy(uuid, timestamptz, timestamptz), public.site_health(), public.mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.counselor_busy(uuid, timestamptz, timestamptz), public.site_health(), public.mark_notifications_read(uuid[]) to authenticated;

-- Live bell updates.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
