# Supabase email templates

Paste these into Supabase → Authentication → Emails → Templates. Supabase doesn't read
them from this folder, so paste them again after every change here.

| Template in Supabase | File | Subject |
| --- | --- | --- |
| Reset Password | `reset-password.html` | Reset your Admissions Prep password |
| Confirm signup | `confirm-signup.html` | Confirm your email for Admissions Prep |
| Magic Link | `magic-link.html` | Your Admissions Prep sign-in link |

Every link goes to `/auth/confirm` (app/auth/confirm/route.ts). Because it uses `token_hash`, it works on
any device, unlike the default `{{ .ConfirmationURL }}`, which only works in the browser that asked for the email.
`{{ .SiteURL }}` is the Site URL under Authentication → URL Configuration, so it must be the live site, not localhost.
