# Security model

Three layers enforce the same rules:

1. Server code checks the session and role (for correct behaviour).
2. Postgres row-level security and column privileges enforce them again.
3. Database functions and triggers guard the state changes that must never be bypassed.

The running application holds **no key that bypasses RLS**.

## Credentials and what each can do

| Identity                                         | Held by                  | Can                                                            | Cannot                                                             |
| ------------------------------------------------ | ------------------------ | -------------------------------------------------------------- | ------------------------------------------------------------------ |
| Visitor's browser                                | visitor                  | read cached public pages; post the feedback form to the server | reach the database; hold any Supabase key                          |
| `anon` (publishable key, server-side only)       | host environment         | read **published** content                                     | write anything; read feedback, staff or audit data                 |
| Staff session (`authenticated`, httpOnly cookie) | staff browser            | what their **active** role allows                              | change their own role or status; anything once deactivated         |
| `feedback_writer` (direct pooled login)          | host environment         | `EXECUTE submit_feedback`                                      | any table access at all (decision A-13)                            |
| Service-role / secret key                        | Supabase dashboard only  | everything                                                     | it is not deployed anywhere, and the app refuses to start with one |
| Owner (`postgres`)                               | at most two named people | migrations; documented owner procedures                        | — (limited by who holds it)                                        |
| Backup custodian private key                     | custodian, offline       | decrypt exports                                                | —                                                                  |

## Controls and the tests that prove them

| Control                                                                                             | Tests (all executed locally)                                            |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Exact grants, policies, triggers, function EXECUTE; Supabase default grants revoked                 | DB C0–C3                                                                |
| No self-promotion; only active Administrators change roles; deactivated is final in-app             | DB T1.01–T1.20; E2E staff-admin                                         |
| Impersonation by setting JWT claims on a direct login is blocked (F-1)                              | DB T1.19; API probe confirms PostgREST logs in as `authenticator` (U-1) |
| At least one active Administrator, including under concurrent changes                               | DB T3.01–T3.10 (overlapping transactions, stress test); E2E last-admin  |
| Prices, names and contacts cannot go live unverified; any change needs re-verification              | DB V1–V6; E2E content lifecycle                                         |
| Draft and publish is atomic; failed publication leaves the previous version live                    | DB P1–P13                                                               |
| Public site survives a database outage                                                              | E2E H2 (PostgREST stopped mid-test)                                     |
| Visitors cannot read or insert feedback directly; writer has no table access                        | DB T2.01–T2.05; API probe; E2E feedback                                 |
| Per-visitor (10 per 10 min) and site-wide (30 per min) limits, including under concurrency          | DB T2.06–T2.09; E2E rate limit                                          |
| Bot check verified server-side; production refuses test keys and other verify URLs                  | unit `env.test.ts`                                                      |
| Audit log records privileged and review actions without feedback content; append-only for app roles | DB A1–A6; E2E feedback review                                           |
| Secrets never reach the browser; httpOnly cookies; security headers                                 | E2E public and auth suites; `scripts/smoke.mjs`                         |
| Encrypted backups restore with verified integrity                                                   | `scripts/backup/drill.sh`                                               |
| No secrets in Git history                                                                           | gitleaks (CI)                                                           |

## Known limits (accepted or pending)

- **Photo files are public by URL.** The bucket is public so pages load fast; file names are
  random and unguessable, and which photos the site shows is decided by database rows. A draft
  photo's file could be fetched by someone who already knows its exact random URL.

- **Audit log is application-level append-only, not tamper-proof.** A database owner can
  disable its triggers (test A6). Mitigation: weekly encrypted exports, and at most two owners.
- **CSP allows inline scripts.** A nonce-based policy would make every public page dynamic and
  remove the outage resilience. Script sources are limited to the site and Turnstile;
  framing, plugins and foreign form targets are blocked.
- **Shared campus IP addresses** share one per-visitor limit. Turnstile is the primary bot
  control. Tune A-11 from the campus network (test H7).
- **Multi-factor authentication for Administrators** is not implemented in Release 1
  (desirable, NFR-03). Supabase supports TOTP MFA; this is recommended as the first follow-up.
- **FORCE RLS is not enabled** (A-7). Tests X7.01–X7.02 show it would disable staff roles and
  publishing unless the SECURITY DEFINER functions move to a dedicated role.
- **Fallback (H10):** if the Supabase pooler rejects the custom `feedback_writer` login, run
  the same `submit_feedback` call from a Supabase Edge Function that logs in as
  `feedback_writer`. Never use the service-role key for it.

## Reporting a problem

Report suspected security issues privately to the system owner named in the handover, not
in a public issue. Rotate any exposed secret immediately (`OPERATIONS.md § Rotating secrets`).
