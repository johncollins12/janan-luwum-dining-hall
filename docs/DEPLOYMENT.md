# Deployment runbook

Status: **not yet deployed.** Production needs accounts and approvals listed in
[HANDOVER.md § Outstanding](HANDOVER.md#outstanding-external-dependencies). Everything below
has been prepared and, where marked ✅, rehearsed locally against the real Supabase Auth
and PostgREST binaries. Steps marked ⚠️ depend on the real Supabase project or host and are
not yet verified.

All production accounts (GitHub, Supabase, hosting, Cloudflare, domain) must be owned by the
client or its authorised organisation (decision C-06). The developer is invited as a member.

## 1. Before you start

- Written authorisation from the Project Owner to apply the migrations to production (C-08).
- Budget approved for the chosen plans (O-6). Re-check prices on the providers' pages on the
  day of purchase.
- Hosting provider chosen after the trial (A-4, tests H1–H10 in Review v3 § 6.2).
- The Supabase project's Postgres version noted (local tests ran on 16.15; assumption U-6).

## 2. Supabase project

1. Create the project in the client-owned organisation. Choose the region with management
   (data stored outside Uganda: Q-17). Use the plan approved in O-6; the Free plan pauses
   after inactivity and has no backups, so it is not suitable for production.
2. **Authentication settings:**
   - Disable new user sign-ups (staff are invited only).
   - Email provider on; confirm email on.
   - Minimum password length 12.
   - Site URL = the production site URL; redirect allow-list = `https://<domain>/**`.
3. **API keys:** copy the project URL and the _publishable_ (anon) key for the app.
   The secret/service-role key is **never** given to the app. The app refuses to start with one.

## 3. Apply the database migrations ⚠️

Apply the files in `supabase/migrations/` in filename order (eight as of migration 8; run migration 7 on its own before migration 8), as the project's owner
role (`postgres`), using the direct connection string (not the pooler):

```bash
for f in supabase/migrations/*.sql; do
  psql "$OWNER_DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f" || break
done
```

(Supabase CLI alternative: `supabase link` then `supabase db push`.)

Verify, and stop if any check fails:

```sql
-- 11 tables, all with RLS enabled
SELECT count(*), bool_and(relrowsecurity) FROM pg_class
WHERE relnamespace = 'public'::regnamespace AND relkind = 'r';
-- trigger on auth.users exists (assumption U-4)
SELECT tgname FROM pg_trigger WHERE tgrelid = 'auth.users'::regclass AND NOT tgisinternal;
-- no client role can use any function by default
SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proacl IS NULL;  -- expect 0 rows
```

Then set the feedback role's password (generate 32+ random characters; store it only in the
host's encrypted environment and the client's password manager):

```sql
ALTER ROLE feedback_writer PASSWORD '<generated>';
```

**Do not** load `supabase/seed/content-drafts.sql` until management has agreed. It creates
unpublished drafts only, and can be loaded later at any time.

## 4. First Administrator ✅ (procedure rehearsed locally)

1. In Supabase: Authentication → Users → **Invite user** (the first Administrator's email).
2. They accept the invitation and set a password. They now exist as a _pending_ staff member.
3. Copy their user ID from the dashboard, then run:

```bash
psql "$OWNER_DATABASE_URL" -v id=<user-uuid> -f scripts/ops/bootstrap-first-admin.sql
```

All later staff are invited the same way and activated by an Administrator in the portal.

## 4a. Password emails (needed for "Forgot your password?", A-29)

1. **Custom SMTP:** Supabase's built-in email is for testing only. It sends a few emails per
   hour and only to members of the Supabase team. Under Authentication → Emails → SMTP
   settings, enter an email provider's SMTP details (a free tier from a provider such as
   Brevo or Resend is enough), with a sender like `noreply@<domain>`.
2. **Redirect URLs:** Authentication → URL Configuration → add
   `https://<domain>/admin/auth/confirm`.
3. **Recovery email template** (so the link works on any device, not only the browser that
   asked): Authentication → Emails → Templates → **Reset password**, and make the link:
   `{{ .SiteURL }}/admin/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/admin/reset-password`
4. **Minimum password length:** Authentication → Providers → Email → set to 12.
5. **Test:** use "Forgot your password?" on the sign-in page with a staff email.

## 5. Cloudflare Turnstile

Create a widget for the production domain, in managed mode. Note the **site key** (public)
and **secret key**. Test keys are refused in production.

## 6. Hosting ⚠️

Settings for either Vercel or Netlify:

- **Framework:** Next.js. **Node:** 22. **Install:** `npm ci` (npm 11.21). **Build:** `npm run build`.
- **Environment variables:** every name in `.env.example`, with `APP_ENV=production`.
  - `FEEDBACK_DATABASE_URL` uses the Supabase **pooler**, with the user written as
    `feedback_writer.<project-ref>` and `sslmode=require`. Whether the pooler accepts this
    custom role is test H10; if it does not, see `docs/SECURITY.md § Fallback`.
  - `CLIENT_IP_HEADER`: Vercel `x-forwarded-for`; Netlify `x-nf-client-connection-ip`.
- The build pre-renders public pages from the database, so the Supabase project must be
  reachable at build time. A failed build leaves the previous deployment live (test H3).
- Turn on the host's preview deployments for pull requests, using a **staging** Supabase
  project, never production data.

## 7. Domain and HTTPS

Add the domain in the host, then set the DNS records the host shows. HTTPS certificates are
issued automatically. Then update `SITE_URL`, the Supabase Site URL and the Turnstile
hostname to match. HSTS is sent by the app (`max-age` two years).

## 8. Smoke test ✅ (script rehearsed locally)

```bash
node scripts/smoke.mjs https://<domain>
```

It checks every public page, the health endpoint, security headers, that the staff portal
requires sign-in, and that no Supabase key or service-role JWT appears in delivered HTML.
Then by hand:

1. Sign in as the Administrator and open every portal page.
2. Send one feedback message from a phone on mobile data. Confirm it reaches the inbox.
3. Publish a test announcement. Confirm it appears within about 30 seconds, then archive it.
4. Confirm the site with management before loading or publishing any real content.

## 9. Backups ✅ (drill passed locally)

- Supabase daily backups are included on paid plans; confirm they are on.
- Weekly encrypted export: create the GitHub environment `production-backup` with secrets
  `SOURCE_DATABASE_URL` and `AGE_RECIPIENT` (the custodian's **public** key), then run the
  _Weekly encrypted backup_ workflow once by hand.
  - The export reads `auth.users`, which has RLS. On Supabase this needs a role allowed to
    read it (assumption U-8). Test it on the first manual run.
- Within the first week, run the restore drill in `docs/OPERATIONS.md § Restore` into a
  scratch project.

## 10. Rollback

| What went wrong             | Action                                                                                                                          |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Bad application release     | In the host, promote the previous deployment (instant; no data change).                                                         |
| Wrong content published     | Portal → section → Earlier versions → _Restore as new draft_ → publish.                                                         |
| Bad database migration      | Migrations are forward-only. Write a corrective migration and test it in CI. If data was damaged, follow the restore procedure. |
| Database loss or corruption | `docs/OPERATIONS.md § Restore`. The public site keeps serving cached pages meanwhile.                                           |
| Leaked secret               | Rotate it (`docs/OPERATIONS.md § Rotating secrets`), redeploy, review the audit log.                                            |
