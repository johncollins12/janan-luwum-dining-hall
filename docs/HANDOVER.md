# Handover report — Janani Luwum Dining Hall website

Version 1.0.0-rc.1 · 30 October 2026 · prepared by Claude (Software Engineer)

## Summary

The website and staff portal are **built and tested end to end, but not deployed**. Every
release-1 feature works against the real Supabase Auth and PostgREST software, running
locally. Deployment needs accounts, secrets and approvals that only the Project Owner or
client can provide (see [Outstanding](#outstanding-external-dependencies)). No live URL exists yet.

## What was implemented

**Public website** (static, cached, mobile-first): Home with today's menu, plan summary,
announcements and visit details; weekly **Menu** with day and meal switching and a full-week
view, defaulting to today in Kampala time; **Meal Plans**; **About**; **Feedback** form;
**Contact** with tap-to-call; **Privacy notice**. Content that has not been published shows
an honest "being confirmed" message, never placeholder prices.

**Staff portal** (`/admin`), with three roles (Administrator, Content editor, Feedback reviewer):

- sign-in, a dashboard with real figures, and a manual site refresh
- **menu** editor: draft, preview, reorder, CONFIRM guard, publish, history and restore
- **meal plans and prices** and **contacts, hours and bank details**: draft, verify (Administrator, with confirmation), publish, re-verification after any change
- **announcements** with Kampala-time windows
- **feedback inbox**: filters, review status, internal notes, delete with audit
- **staff**: activate, change role, deactivate; last-Administrator protection
- **audit log** and **my account**

**Database:** five reviewed migrations with 11 tables, RLS on all of them, column-level
grants, a draft/verify/publish state machine, a counter-based last-Administrator invariant,
a content-free feedback audit, and a least-privilege feedback role.

**Draft content** (`supabase/seed/content-drafts.sql`, unpublished): the full weekly menu from
the supplied document (101 items, seven marked CONFIRM), the four plan prices plus walk-in
from the flyer and document (public names left empty, pending O-2), and the four enquiry
numbers. Bank accounts are **not** included (C-05, O-4).

**Operations:** encrypted weekly backup workflow, restore with integrity verification, owner
procedures (bootstrap, reactivation, retention), health endpoint, smoke test, CI workflow.

## What was tested (all executed in this environment)

| Suite                                     | Result            | Notes                                                                                                                                                                                                                                                                                                     |
| ----------------------------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database (`npm run test:db`)              | **82/82 passed**  | Real Supabase Auth v2.164.0 schema; Postgres 16.15. Concurrency stress: about 2,000 overlapping staff changes per run, 150 last-Administrator refusals, 0 deadlocks, 0 violations                                                                                                                         |
| End-to-end (`npm run test:e2e`)           | **58/58 passed**  | Full run. After a final header fix (mobile navigation label), the public and sign-in files (26 tests) were re-run: 26/26. Production build; Supabase Auth and PostgREST binaries; Playwright on Chromium 153; 45 desktop and 13 mobile tests; zero WCAG 2.2 AA violations on every public and portal page |
| Unit (`npm run test:unit`)                | **30/30 passed**  | Production configuration safety, validation, visitor key, Kampala time, error messages                                                                                                                                                                                                                    |
| API probe                                 | 13/13 as designed | Anonymous access, sign-up disabled, forged JWT, self-promotion; confirmed U-1                                                                                                                                                                                                                             |
| Restore drill (`scripts/backup/drill.sh`) | **Passed**        | Encrypted, no plaintext; 11 tables match on row count and checksum; wrong key refused                                                                                                                                                                                                                     |
| Owner procedures                          | **Passed**        | Bootstrap, reactivation and retention, including their failure cases                                                                                                                                                                                                                                      |
| Smoke test (`scripts/smoke.mjs`)          | **29/29**         | Against the local production build                                                                                                                                                                                                                                                                        |
| Static checks                             | Pass              | ESLint, TypeScript strict, Prettier, `npm audit` 0 vulnerabilities, gitleaks 0 leaks                                                                                                                                                                                                                      |

**Measured:** a published change was visible on the public site in **14.8 s** (target 60 s).
With the database API stopped, the public menu kept serving the last good version.

**Not executed here:**

- GitHub Actions: there is no repository yet. The workflow is written but has not run.
- Anything against a real Supabase project, a real host, real Cloudflare Turnstile, or the
  Supabase connection pooler (H10).
- Real-device speed on a Ugandan mobile network (H8).
- Cost metering (H6).

## Engineering decisions made during implementation

Full list in [decision-log.md](decision-log.md). The ones that changed the approved design:

- **A-13:** the feedback function is now the _only_ write path. The feedback role has no
  table access, which closes the per-visitor limit bypass.
- **A-14:** public pages refresh every 15 s instead of being purged on publish. The outage
  test failed under the approved design (Next.js 15 returned HTTP 500), and passes with this.
- **A-16:** owner procedures use staff IDs. Supabase Auth enables RLS on `auth.users`, so the
  email-based versions silently did nothing; I found this while testing them.
- **A-15:** dependency choices (Next.js 15.5 patched line, PostCSS override, Vitest 5, npm 11)
  to reach zero known vulnerabilities.

## Outstanding external dependencies

Only these block going live. Each is one action by the owner of the account or decision.

| #   | Needed                                          | Who                    | Shortest action                                                                                                  |
| --- | ----------------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1   | GitHub repository                               | Project Owner          | Create an empty private repo under your account or organisation; then follow "Importing the code" below          |
| 2   | Supabase project and plan                       | Client / Project Owner | Create the project in a client-owned organisation; approve a paid plan (the Free plan pauses and has no backups) |
| 3   | Hosting account (Vercel or Netlify) and plan    | Client / Project Owner | Create the team account; approve the plan after the trial (A-4)                                                  |
| 4   | Cloudflare Turnstile keys                       | Client / Project Owner | Create a widget for the domain; give the site key and secret to whoever configures hosting                       |
| 5   | Domain                                          | Client                 | Provide one, or approve the host's temporary URL                                                                 |
| 6   | Authorisation to apply migrations to production | Project Owner          | Written approval (C-08)                                                                                          |
| 7   | Backup key custodian                            | Management             | Name a person; they generate the key (OPERATIONS.md)                                                             |
| 8   | Content decisions                               | Management             | O-1 branding and UCU marks, O-2 plan names, O-4 payment details, O-7 hours, Q-15 menu terms                      |
| 9   | Privacy decisions                               | Management             | O-5 anonymity and retention, Q-17 data-protection registration and storage location                              |

With items 1–6 in place, deployment follows [DEPLOYMENT.md](DEPLOYMENT.md). It also verifies
the remaining Supabase assumptions U-2 to U-8 on the real project.

## Known limitations and recommended next steps

1. **MFA for Administrators** (Supabase TOTP): recommended first follow-up.
2. **Upgrade to Next.js 16** when convenient, then re-test whether on-demand refresh can
   keep the last good page (and possibly reverse A-14).
3. Run the hosting trial H1–H10 on the real accounts, especially H10 (pooler login) and H7
   (the rate limit from the campus network).
4. Image upload with alt text (desirable, not built); printable weekly menu (desirable).
5. Second-person price verification (A-6), if management wants it.

## Importing the code into your repository

The deliverable includes `janan-luwum-dining-hall.bundle` (full Git history). After
creating an **empty** private repository:

```bash
git clone janan-luwum-dining-hall.bundle janan-luwum-dining-hall
cd janan-luwum-dining-hall
git remote set-url origin git@github.com:<you>/<repo>.git
git push -u origin main
```

Check that `git log --oneline` shows the commit listed in the delivery note. CI then runs
automatically on the next pull request.
