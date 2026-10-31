# Decision log

Status: **Confirmed** (decided) · **Provisional** (working assumption) · **Pending** (awaiting
Project Owner or management) · **Open** (awaiting technical decision) · **Superseded**.
Add rows; change status instead of deleting. Last updated 29 Oct 2026.

## Confirmed

| ID   | Decision                                                                                                                                                                                                                                                                    | By                                                                             | Evidence or reference                                                |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| C-01 | Official name: Janan Luwum Dining Hall                                                                                                                                                                                                                                      | Project Owner                                                                  | —                                                                    |
| C-03 | Release 1 scope: seven public pages, staff portal, versioned content, announcements, feedback review, access control, audit                                                                                                                                                 | Project Owner                                                                  | Implemented                                                          |
| C-04 | No online payments, customer accounts or subscription tracking without separate approval                                                                                                                                                                                    | Project Owner                                                                  | Not built                                                            |
| C-05 | Unverified business details are never published; payment details only after verification                                                                                                                                                                                    | Project Owner                                                                  | DB V1–V6; E2E content                                                |
| C-06 | Production accounts and domain owned by the client                                                                                                                                                                                                                          | Project Owner                                                                  | DEPLOYMENT.md                                                        |
| C-07 | Plan names provisional; public names await management                                                                                                                                                                                                                       | Project Owner                                                                  | Seed leaves `public_name` empty                                      |
| C-12 | Service-role key never available to the running application                                                                                                                                                                                                                 | Architect                                                                      | `lib/env.ts` refuses it; unit tests                                  |
| C-13 | Sensitive changes invalidate verification, enforced in the database                                                                                                                                                                                                         | Architect                                                                      | DB V3–V5                                                             |
| C-14 | Draft-and-publish with atomic publication                                                                                                                                                                                                                                   | Architect                                                                      | DB P1–P13; E2E                                                       |
| C-15 | Audit log is application-level append-only, not tamper-proof                                                                                                                                                                                                                | Architect                                                                      | DB A4, A6                                                            |
| A-1  | Schema approved for migration drafting; now five migrations, tested                                                                                                                                                                                                         | Architect (conditional)                                                        | 82 DB tests on the real Supabase Auth schema                         |
| A-3  | Versioned content and verification retained                                                                                                                                                                                                                                 | Architect                                                                      | —                                                                    |
| A-8  | Hosting-trial thresholds as initial targets                                                                                                                                                                                                                                 | Architect                                                                      | H1 measured 14.8 s (target 60 s)                                     |
| A-9  | Reactivation only by audited owner procedure                                                                                                                                                                                                                                | Architect                                                                      | `scripts/ops/reactivate-staff.sql` (tested)                          |
| A-10 | Feedback through a Next.js server action as `feedback_writer`                                                                                                                                                                                                               | Architect                                                                      | Implemented; E2E feedback                                            |
| A-11 | Feedback limits 10 per visitor per 10 min, 30 per min site-wide (provisional thresholds)                                                                                                                                                                                    | Architect                                                                      | DB T2.06–T2.09; E2E                                                  |
| A-12 | F-1 hardening: staff role resolves only for `authenticator` sessions                                                                                                                                                                                                        | Engineer (delegated)                                                           | DB T1.19; U-1 verified with real PostgREST                           |
| A-13 | F-2: `submit_feedback` is SECURITY DEFINER; writer has no table privileges                                                                                                                                                                                                  | Engineer (delegated)                                                           | Migration 5; DB T2.04b, C2.05                                        |
| A-14 | Public pages refresh on a 15 s timer instead of being purged on publish                                                                                                                                                                                                     | Engineer (delegated)                                                           | E2E H2 failed with purge (HTTP 500 during outage), passes with timer |
| A-15 | Next.js 15.5 (patched line) rather than 16; postcss overridden to 8.5.30; Vitest 5; npm 11.21                                                                                                                                                                               | Engineer (delegated)                                                           | `npm audit`: 0 vulnerabilities                                       |
| A-16 | Owner procedures take the staff user ID, not email (auth.users has RLS)                                                                                                                                                                                                     | Engineer (delegated)                                                           | Found while testing the procedures                                   |
| A-17 | Staff invitations from the Supabase dashboard, not the app (avoids the service-role key)                                                                                                                                                                                    | Engineer (delegated)                                                           | OPERATIONS.md                                                        |
| A-19 | Photos: one per meal of each day (versioned with the menu, live on menu publication) plus a gallery (own Publish step) on a Gallery page and the Home page; Administrators only; uploads re-encoded to WebP (EXIF/GPS removed), JPEG/PNG/WebP up to 4 MB, alt text required | Project Owner (scope, roles, timing, placement); Engineer (processing, limits) | Migration 6; DB PH/GA/ST tests; E2E photos suite                     |
| A-20 | CI blocks on vulnerabilities in production dependencies; development-only findings are reported, not blocking (a dev-only minimatch advisory has no compatible fix yet)                                                                                                     | Engineer (delegated)                                                           | `.github/workflows/ci.yml`                                           |
| A-21 | Staff accounts are created in the Supabase dashboard with a password (Add user, auto-confirm); the portal has no set-password or reset page yet, so email invitations are not used                                                                                          | Engineer (found during staging setup)                                          | OPERATIONS.md                                                        |
| A-18 | Draft seed content transcribed from source documents, unpublished; ambiguous items marked `CONFIRM:`; no bank details                                                                                                                                                       | Engineer (delegated)                                                           | `supabase/seed/content-drafts.sql`                                   |

## Open (technical)

| ID  | Decision                                                                    | Blocks     |
| --- | --------------------------------------------------------------------------- | ---------- |
| A-4 | Production host (Vercel or Netlify) after the trial (H1–H10)                | Deployment |
| A-6 | Require a second person to verify prices? (not enforced today)              | —          |
| A-7 | FORCE RLS: deferred; would need definer functions moved to a dedicated role | —          |
| MFA | Add TOTP MFA for Administrators (recommended first follow-up)               | —          |

## Pending (Project Owner or management)

| ID   | Decision                                                              | Blocks                              |
| ---- | --------------------------------------------------------------------- | ----------------------------------- |
| R-1  | GitHub repository location and access                                 | Handover push, CI                   |
| O-1  | Branding hierarchy; permission to use UCU marks                       | Launch (site uses words only today) |
| O-2  | Official public plan names                                            | Publishing meal plans               |
| O-3  | Date-specific menus, or weekly only                                   | Possible schema addition            |
| O-4  | Whether payment instructions and bank accounts appear on the site     | Publishing bank details             |
| O-5  | Anonymous feedback; retention period                                  | Privacy notice; retention job       |
| O-6  | Hosting budget; account-owning organisation                           | Deployment                          |
| O-7  | Opening hours and meal-service times                                  | Contact page content                |
| O-8  | Feedback categories (current list provisional)                        | —                                   |
| O-9  | Backup key custodian; number of exports kept                          | Backup workflow                     |
| O-10 | Expected visitor numbers (cost estimate H6)                           | Plan choice                         |
| O-11 | Every meal served every day? (completeness check off until confirmed) | —                                   |
| Q-15 | Meaning of menu terms (M/S, Ugali variants, white meat, white entula) | Publishing the seeded menu          |
| Q-17 | Data-protection registration; storage outside Uganda                  | Launch                              |
| —    | Production authorisation to apply migrations                          | Deployment                          |

## Assumptions about Supabase

| ID  | Assumption                                                                | Status                                     |
| --- | ------------------------------------------------------------------------- | ------------------------------------------ |
| U-1 | API requests reach Postgres as `authenticator`                            | **Verified** with PostgREST 12.2.3 locally |
| U-2 | Migration role owns the database and schema `public`                      | Pending (real project)                     |
| U-3 | Owner can create `feedback_writer`; pooler accepts it (H10)               | Pending                                    |
| U-4 | Owner can create a trigger on `auth.users`                                | Pending                                    |
| U-5 | Supabase default grants match the test emulation (migrations revoke them) | Pending                                    |
| U-6 | Postgres version (tests ran on 16.15)                                     | Pending                                    |
| U-7 | Owner may set `session_replication_role` for restores                     | Pending                                    |
| U-8 | Backup export role can read `auth.users` (RLS enabled by Supabase Auth)   | Pending                                    |

## Superseded

| ID         | Was                                        | Replaced by                      |
| ---------- | ------------------------------------------ | -------------------------------- |
| P-10       | Public feedback inserted by role `anon`    | A-10, A-13                       |
| v2/v3 A-3  | Edit-in-place menu                         | C-14                             |
| v3 §5.4    | Purge public cache on publish              | A-14                             |
| v3 trigger | Count-then-decide last-Administrator check | Counter with CHECK (migration 2) |
