# Running the site

Admins can see everything below at a glance on **Content & users → Site health** (`/admin/health`).

## 1. Email (needed for notifications, reminders, weekly summaries and password resets)

The site sends email through any SMTP account. The simplest free option is a school Gmail account:

1. Sign in to the Gmail account the emails should come from. Turn on 2-Step Verification.
2. Go to <https://myaccount.google.com/apppasswords>, create an app password named "Admissions Prep", and copy the 16 characters.
3. In Vercel → admission-website → Settings → Environment Variables, add (Production):
   - `SMTP_HOST` = `smtp.gmail.com`
   - `SMTP_PORT` = `465`
   - `SMTP_USER` = the Gmail address
   - `SMTP_PASS` = the app password
   - `EMAIL_FROM` = `Admissions Prep <the Gmail address>`
4. Redeploy, then press **Send me a test email** on Site health.

Gmail allows about 500 emails a day, which is plenty for a school. Brevo (300/day) or Resend (needs your own domain) work the same way with their SMTP settings.

### Sign-up and password-reset emails

Supabase sends these itself, and its built-in sender is only for testing (a few emails an hour). Use the same account:
Supabase → Authentication → Emails → SMTP Settings → enable custom SMTP, with host `smtp.gmail.com`, port `465`, the same username and app password, and sender name "Admissions Prep".

Also check Supabase → Authentication → URL Configuration: Site URL `https://admission-website-pi.vercel.app`, and redirect URL `https://admission-website-pi.vercel.app/auth/callback`.

## 2. Daily job

`/api/cron/daily` runs every day at 00:00 UTC (08:00 in Ulaanbaatar), set in `vercel.json`. It:

- sends any notification emails that are still waiting,
- emails reminders for meetings in the next 36 hours,
- on Mondays, sends the weekly summary to everyone who hasn't turned it off,
- keeps the free Supabase project awake (free projects pause after 7 days with no activity).

It's protected by `CRON_SECRET` (already set in Vercel and in the database's `private.settings`).
To run it by hand: `curl -H "Authorization: Bearer $CRON_SECRET" https://admission-website-pi.vercel.app/api/cron/daily`.

## 3. Nightly backups

The free Supabase plan has no downloadable backups, so `.github/workflows/backup.yml` makes one every night at 02:00 Ulaanbaatar time. It keeps 30 days of copies as encrypted files under GitHub → Actions → Nightly backup → Artifacts.

One-time setup, in GitHub → Kajjpro/admission-website → Settings → Secrets and variables → Actions → New repository secret:

- `SUPABASE_DB_URL`: the session pooler connection string from Supabase → Connect, with the database password filled in
  (`postgresql://postgres.khpgmratalosoubcgcfa:PASSWORD@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres`)
- `BACKUP_PASSPHRASE`: a long passphrase you make up. **Store it somewhere safe (a password manager).** Without it, the backups can't be opened.

Then Actions → Nightly backup → Run workflow, to check it works. GitHub pauses scheduled workflows after 60 days with no commits to the repository, so if the site goes untouched for that long, re-enable it from the Actions tab.

### Restoring

```sh
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in backup-YYYY-MM-DD.tgz.enc -out backup.tgz   # asks for the passphrase
tar xzf backup.tgz
# Into a new, empty Supabase project:
psql "$NEW_DB_URL" -f backup/auth-users.sql   # accounts first
psql "$NEW_DB_URL" -f backup/app.sql          # then everything else
```

## 4. Checks on every push

`.github/workflows/ci.yml` runs the type checker and `tests/rls.test.mjs` on every push. The tests load the real database schema into an in-memory Postgres and check who can see and change what. For example, students can't read their recommendation letter, counsellors can't see students who aren't theirs, and two students can't book the same slot. Run them locally with `npm run test:rls`.

## 5. Database changes

Migrations live in `supabase/migrations/`. Add a test to `tests/rls.test.mjs`, run `npm run test:rls`, then apply the migration to production.
