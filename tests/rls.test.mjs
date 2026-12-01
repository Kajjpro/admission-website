// Permission tests: loads the real schema and migrations into an in-memory Postgres (PGlite)
// and checks who can see and change what. Run with `npm run test:rls`.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const root = new URL("../supabase/", import.meta.url);
const db = new PGlite();

const S = "11111111-1111-1111-1111-111111111111"; // student, assigned to C
const S2 = "22222222-2222-2222-2222-222222222222"; // another student, assigned to nobody
const C = "33333333-3333-3333-3333-333333333333"; // counsellor
const O = "44444444-4444-4444-4444-444444444444"; // other counsellor
const SECRET = "x".repeat(40);

/** Runs SQL as a signed-in user (or anon when uid is null). Returns rows, or throws. */
async function as(uid, sql) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
  try {
    return (await db.query(sql)).rows;
  } finally {
    await db.exec("reset role");
  }
}
const rejects = (uid, sql, re) => assert.rejects(() => as(uid, sql), re);

before(async () => {
  await db.exec(`
    create role authenticated; create role anon; create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, email_confirmed_at timestamptz, confirmation_sent_at timestamptz, created_at timestamptz not null default now());
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;`);
  const files = ["schema.sql", "seed_universities.sql", ...readdirSync(new URL("migrations/", root)).filter((f) => f.endsWith(".sql")).sort().map((f) => `migrations/${f}`)];
  for (const f of files) await db.exec(readFileSync(new URL(f, root), "utf8"));
  await db.exec(`
    grant usage on schema public, auth to authenticated, anon;
    grant all on all tables in schema public to authenticated, anon;
    grant execute on all functions in schema auth to authenticated, anon;
    insert into private.settings values ('job_secret', '${SECRET}');
    insert into auth.users values ('${S}','s@x.com','{"full_name":"Sara"}'),('${S2}','t@x.com','{"full_name":"Tuya"}'),('${C}','c@x.com','{"full_name":"Ms C"}'),('${O}','o@x.com','{}');
    update profiles set role = 'counselor' where id in ('${C}','${O}');
    update profiles set assigned_counselor_id = '${C}' where id = '${S}';`);
});

test("private counsellor notes stay private", async () => {
  await as(C, `insert into counselor_notes (student_id, body) values ('${S}', 'family situation')`);
  assert.equal((await as(S, `select * from counselor_notes`)).length, 0);
  assert.equal((await as(O, `select * from counselor_notes`)).length, 0);
  assert.equal((await as(C, `select * from counselor_notes`)).length, 1);
});

test("students can only tick their tasks", async () => {
  await rejects(S, `insert into counselor_tasks (student_id, title) values ('${S}', 'self-assigned')`);
  await as(C, `insert into counselor_tasks (student_id, title) values ('${S}', 'Draft your essay')`);
  await rejects(S, `update counselor_tasks set title = 'nothing'`, /only mark tasks done/);
  assert.equal((await as(S, `update counselor_tasks set done_at = now() returning id`)).length, 1);
  await rejects(O, `insert into counselor_tasks (student_id, title) values ('${S}', 'not my student')`);
});

test("letter text is confidential from the student", async () => {
  const [l] = await as(S, `insert into counselor_letters (student_id, counselor_id) values ('${S}', '${C}') returning id`);
  await as(C, `insert into counselor_letter_bodies (letter_id, body) values ('${l.id}', 'Sara is wonderful')`);
  assert.equal((await as(S, `select * from counselor_letter_bodies`)).length, 0);
  await rejects(S, `update counselor_letters set status = 'done'`, /Only your counsellor/);
  assert.equal((await as(O, `select * from counselor_letters`)).length, 0);
});

test("notifications: created by triggers, visible only to their owner", async () => {
  const mine = await as(S, `select kind, title from notifications order by created_at`);
  assert.ok(mine.some((n) => n.kind === "task"), "student is told about the new task");
  const counsellor = await as(C, `select kind from notifications`);
  assert.ok(counsellor.some((n) => n.kind === "letter_requested"), "counsellor is told about the letter request");
  assert.equal((await as(O, `select * from notifications`)).length, 0);
  await rejects(S, `insert into notifications (user_id, kind, title) values ('${C}', 'x', 'spam')`);
  await rejects(S, `select notify('${C}', '${S}', 'x', 'spam', null, null)`, /permission denied/);
  await as(S, `select mark_notifications_read()`);
  assert.equal((await as(S, `select * from notifications where read_at is null`)).length, 0);
});

test("repeated comments fold into one unread notification", async () => {
  const [e] = await as(S, `insert into user_essays (user_id, essay_type, title, content) values ('${S}', 'personal_statement', 'PS', 'hello world') returning id`);
  await as(S, `update user_essays set counselor_id = '${C}', submitted_at = now(), review_status = 'submitted' where id = '${e.id}'`);
  for (const c of ["one", "two", "three"]) await as(C, `insert into essay_feedback (essay_id, author_id, comment) values ('${e.id}', '${C}', '${c}')`);
  const rows = await as(S, `select body from notifications where kind = 'essay_comment'`);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].body, "three");
  const [top] = await as(C, `select id from essay_feedback where comment = 'one'`);
  await as(S, `insert into essay_feedback (essay_id, author_id, comment, parent_id) values ('${e.id}', '${S}', 'thanks', '${top.id}')`);
  assert.ok((await as(C, `select * from notifications where kind = 'essay_reply'`)).length === 1);
});

test("conversations: only the student and their counsellor", async () => {
  const [l] = await as(C, `select id from counselor_letters`);
  await as(C, `insert into comments (topic, topic_id, body) values ('letter', '${l.id}', 'Which project are you proudest of?')`);
  assert.equal((await as(S, `select body from comments`)).length, 1);
  await as(S, `insert into comments (topic, topic_id, body) values ('letter', '${l.id}', 'The robot')`);
  assert.equal((await as(O, `select * from comments`)).length, 0);
  await rejects(O, `insert into comments (topic, topic_id, body) values ('letter', '${l.id}', 'hi')`);
  await rejects(S2, `insert into comments (topic, topic_id, body) values ('letter', '${l.id}', 'hi')`);
  // A draft review stays hidden, including its conversation.
  const [r] = await as(C, `insert into profile_reviews (student_id, counselor_id, status, started_by_counselor, snapshot) values ('${S}', '${C}', 'draft', true, '{}') returning id`);
  await as(C, `insert into comments (topic, topic_id, body) values ('profile_review', '${r.id}', 'note to self')`);
  assert.equal((await as(S, `select * from comments where topic = 'profile_review'`)).length, 0);
  await rejects(S, `insert into comments (topic, topic_id, body) values ('profile_review', '${r.id}', 'peek')`);
});

test("meetings: students book only open slots, no double booking", async () => {
  // Counsellor C is open every day 09:00–12:00 Ulaanbaatar time, 30-minute slots.
  for (let d = 1; d <= 7; d++) await as(C, `insert into availability (weekday, start_time, end_time, location) values (${d}, '09:00', '12:00', 'Room 204')`);
  await rejects(S, `insert into availability (counselor_id, weekday, start_time, end_time) values ('${S}', 1, '09:00', '10:00')`);
  const day = `(date_trunc('day', now() at time zone 'Asia/Ulaanbaatar') + interval '3 days')`;
  const at = (hm) => `((${day} + interval '${hm}') at time zone 'Asia/Ulaanbaatar')`;
  const [m] = await as(S, `insert into meetings (counselor_id, student_id, starts_at, ends_at, topic) values ('${C}', '${S}', ${at("09:30")}, ${at("23:00")}, 'Essay') returning id, location, extract(epoch from ends_at - starts_at) / 60 as mins`);
  assert.equal(m.location, "Room 204");
  assert.equal(Number(m.mins), 30, "the slot length comes from the counsellor's hours, not the request");
  await rejects(S2, `insert into meetings (counselor_id, student_id, starts_at, ends_at) values ('${C}', '${S2}', ${at("09:30")}, ${at("10:00")})`, /just taken|duplicate/);
  await rejects(S2, `insert into meetings (counselor_id, student_id, starts_at, ends_at) values ('${C}', '${S2}', ${at("09:40")}, ${at("10:10")})`, /open slots/);
  await rejects(S2, `insert into meetings (counselor_id, student_id, starts_at, ends_at) values ('${C}', '${S2}', ${at("14:00")}, ${at("14:30")})`, /open slots/);
  await rejects(S2, `insert into meetings (counselor_id, student_id, starts_at, ends_at) values ('${C}', '${S}', ${at("10:00")}, ${at("10:30")})`);
  // The other student sees the slot as busy but not who booked it.
  assert.equal((await as(S2, `select * from meetings`)).length, 0);
  assert.equal((await as(S2, `select * from counselor_busy('${C}', now(), now() + interval '7 days')`)).length, 1);
  await rejects(S, `update meetings set starts_at = starts_at + interval '1 day' where id = '${m.id}'`, /Cancel and book/);
  assert.equal((await as(S, `update meetings set status = 'cancelled', cancel_reason = 'sick' where id = '${m.id}' returning cancelled_by`))[0].cancelled_by, S);
  assert.ok((await as(C, `select * from notifications where kind = 'meeting_cancelled'`)).length === 1);
});

test("scheduled jobs need the secret", async () => {
  assert.equal((await as(null, `select job_heartbeat('wrong', 'daily') as ok`))[0].ok, false);
  assert.equal((await as(null, `select * from job_claim_emails('wrong')`)).length, 0);
  assert.equal((await as(null, `select job_digest_data('wrong') as d`))[0].d, null);
  assert.equal((await as(null, `select job_heartbeat('${SECRET}', 'daily') as ok`))[0].ok, true);
  const claimed = await as(null, `select * from job_claim_emails('${SECRET}')`);
  assert.ok(claimed.length > 0 && claimed.every((r) => r.email));
  assert.equal((await as(null, `select * from job_claim_emails('${SECRET}')`)).length, 0, "an email is never claimed twice");
  await rejects(null, `select * from private.settings`);
  const digest = (await as(null, `select job_digest_data('${SECRET}') as d`))[0].d;
  assert.ok(digest.students.length === 2 && digest.counselors.length === 2);
});

test("errors: anyone reports, only admins read", async () => {
  await as(null, `select report_error('client', 'boom', '/dashboard')`);
  assert.equal((await as(S, `select * from error_events`)).length, 0);
  assert.equal((await as(S, `select site_health() as h`))[0].h, null);
});

test("account deletion: students only, and it removes their data", async () => {
  await rejects(C, `select delete_my_account()`, /Staff accounts/);
  await as(S2, `select delete_my_account()`);
  assert.equal((await db.query(`select * from profiles where id = '${S2}'`)).rows.length, 0);
  assert.equal((await db.query(`select * from auth.users where id = '${S2}'`)).rows.length, 0);
});

test("a counsellor sees the name of a student who booked them", async () => {
  // S2 was deleted above, so use a fresh student with no assigned counsellor.
  const S3 = "55555555-5555-5555-5555-555555555555";
  await db.exec(`insert into auth.users values ('${S3}', 'u@x.com', '{"full_name":"Uyanga"}')`);
  assert.equal((await as(O, `select full_name from profiles where id = '${S3}'`)).length, 0);
  for (let d = 1; d <= 7; d++) await as(O, `insert into availability (weekday, start_time, end_time) values (${d}, '14:00', '15:00')`);
  await as(S3, `insert into meetings (counselor_id, student_id, starts_at, ends_at) values ('${O}', '${S3}', ((date_trunc('day', now() at time zone 'Asia/Ulaanbaatar') + interval '2 days 14 hours') at time zone 'Asia/Ulaanbaatar'), now() + interval '3 days')`);
  assert.equal((await as(O, `select full_name from profiles where id = '${S3}'`))[0].full_name, "Uyanga");
});

test("only admins can see and confirm waiting sign-ups", async () => {
  await rejects(C, `select admin_confirm_user('${S}')`, /Only admins/);
  assert.equal((await as(S, `select * from admin_unconfirmed_users()`)).length, 0);
  await rejects(null, `select * from admin_unconfirmed_users()`, /permission denied/);
  const A = "66666666-6666-6666-6666-666666666666";
  await db.exec(`insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values ('${A}', 'a@x.com', '{}', now()); update profiles set role = 'admin' where id = '${A}'`);
  assert.equal((await as(A, `select * from admin_unconfirmed_users() where id = '${S}'`)).length, 1);
  assert.equal((await as(A, `select admin_confirm_user('${S}') as ok`))[0].ok, true);
  assert.equal((await as(A, `select * from admin_unconfirmed_users() where id = '${S}'`)).length, 0);
});
