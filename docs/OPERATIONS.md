# Operations guide

For the dining hall's Administrators and for whoever maintains the system after handover.

## Staff accounts

| Task                          | How                                                                                                                                                                                                |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add a staff member            | Supabase dashboard → Authentication → Users → **Invite user**. After they accept, they appear in the portal under **Staff** as _pending_; an Administrator chooses a role and clicks **Activate**. |
| Change a role                 | Portal → Staff → choose role → **Change role**. Takes effect on that person's next click.                                                                                                          |
| Remove access                 | Portal → Staff → tick _Confirm deactivation_ → **Deactivate**. Access ends immediately, even mid-session. Also block the user in Supabase Auth.                                                    |
| Restore a deactivated account | Not possible in the portal (decision A-9). The system owner records the reason in the decision log and runs `scripts/ops/reactivate-staff.sql` with the user's ID.                                 |
| Forgotten password            | Supabase dashboard → Users → the user → **Send password recovery**.                                                                                                                                |
| First Administrator           | `docs/DEPLOYMENT.md § 4`.                                                                                                                                                                          |

Roles: **Administrator** (everything, including prices, contacts and staff);
**Content editor** (menu and announcements); **Feedback reviewer** (feedback inbox only).
The system always keeps at least one active Administrator; the portal refuses any change
that would remove the last one.

## Publishing content

- **Menu:** Menu → _Start editing_ (copies the live menu) → edit, reorder, add or remove
  items → **Preview** → **Publish to website**. Items with a note starting `CONFIRM:` are
  open questions from the source documents. Answer them with management and remove the
  note; publishing is refused until none remain.
- **Meal plans and contacts:** Administrator only. Edit the draft, confirm every price,
  name, number and bank detail **with management**, tick the confirmation, **Verify**, then
  **Publish**. Any later change needs verifying again. Bank accounts stay hidden unless
  management has decided to publish payment details (O-4).
- **Meal photos (Administrators):** in the menu draft, each meal of each day has a photo box: choose a JPEG, PNG or WebP (up to 4 MB), describe it, **Upload photo**. It goes live with the next menu publication. Photos are resized, cropped to landscape (4:3) and their hidden location data is removed automatically; portrait photos work, but keep the food near the centre.
- **Gallery (Administrators):** Portal → **Gallery** → upload with a description and optional caption; it stays a draft until **Publish**. **Archive** removes it from the site. Every published gallery photo also appears in the Home page slideshow (moves every 5 seconds; visitors can pause it).
- **Snacks & Drinks (Administrators):** Portal → **Snacks & Drinks** → _Start editing_ → add each product with its section (Snacks, Drinks or Ice cream), name, price and a photo; edit or remove as needed. Confirm the prices with management, tick the box, **Verify**, then **Publish to website**. A price change later works the same way: nothing changes on the site until the new list is verified and published. _Earlier versions_ lets you restore a previous price list.
- **Announcements:** write, set the dates (Kampala time), **Publish**, and **Archive** when no
  longer needed.
- **Timing:** the public site shows a published change within about 30 seconds (decision
  A-14). _Refresh public website_ on the dashboard is immediate, but use it only when the
  database is healthy.
- **Undo:** each section keeps earlier versions. Use **Restore as new draft**, then publish.

## Feedback

Review new messages in the Feedback inbox. Set a status, and add internal notes (never
shown publicly). Contact details may be used only where the person ticked the consent box.
Administrators can delete a message permanently, for example on request; the audit log
records the deletion without its content.

**Retention:** not yet decided by management (O-5). When it is, schedule
`scripts/ops/delete-expired-feedback.sql` (for example monthly) with the agreed number of
months, and update the privacy notice.

## Backups

| Layer                   | What                                | Where                                 | Check                                   |
| ----------------------- | ----------------------------------- | ------------------------------------- | --------------------------------------- |
| Supabase daily backups  | Whole database                      | Supabase (paid plans)                 | Dashboard → Database → Backups          |
| Weekly encrypted export | Application data and staff accounts | GitHub Actions artifact, kept 56 days | _Weekly encrypted backup_ workflow runs |
| Code and migrations     | Schema and application              | GitHub repository                     | —                                       |

Photos live in the Storage bucket `menu-photos`. Supabase's database backups do **not**
include Storage files, so the weekly export downloads every photo the database refers to and
includes it in the encrypted file (needs the `SUPABASE_URL` variable on the backup workflow).
Files that no version or gallery item refers to any more are left in the bucket; that is
harmless, and they can be cleaned up by hand if space ever matters.

**Key custody (O-9):** the custodian runs `age-keygen -o custodian.key` on their own
computer. They give only the printed **public** key to the `AGE_RECIPIENT` secret, and keep
`custodian.key` in two places the client controls (password manager plus an offline copy).
Without that file, the exports cannot be decrypted.

## Restore

The public site keeps serving cached pages throughout.

1. Record the incident in the decision log. Ask staff to stop publishing.
2. Choose the restore point: a Supabase backup for losses within its retention, otherwise
   the newest weekly export from before the problem.
3. **Supabase backup:** restore it from the dashboard (into a new project first if available).
4. **Weekly export:** create a scratch project, apply all migrations (`DEPLOYMENT.md § 3`),
   then, with the custodian present:
   ```bash
   BACKUP_FILE=jldh-<stamp>.tar.age AGE_IDENTITY=custodian.key \
   TARGET_DATABASE_URL=<scratch owner connection> bash scripts/backup/restore.sh
   ```
   It verifies the file hashes, loads the data, and then checks every table's row count and
   checksum and the Administrator invariant. **Promote only if it prints `restore verified`.**
5. Point the application at the restored database, or restore the same point into production.
   If photos were lost, upload the files restore.sh placed in `restored-photos/` to the
   `menu-photos` bucket with the same folder paths (Supabase dashboard → Storage).
6. Press **Refresh public website** in the portal. Cached pages may otherwise keep showing
   pre-restore content.
7. Run `node scripts/smoke.mjs https://<domain>` and check one portal journey. Re-enable publishing.
8. Record the cause, the restore point, the data lost and the time taken.

**Drill:** `bash scripts/backup/drill.sh` locally, and the full procedure into a scratch
Supabase project before launch and every quarter.

## Monitoring

- Point an uptime monitor at `https://<domain>/api/health`. It returns 200 when the database
  is reachable, and 503 otherwise, without revealing details.
- Weekly: run `scripts/ops/check-invariants.sql` (must return `t`). Review the portal's
  audit log for changes marked _outside portal_.

## Rotating secrets

| Secret                     | Rotate by                                                                                       |
| -------------------------- | ----------------------------------------------------------------------------------------------- |
| `feedback_writer` password | `ALTER ROLE feedback_writer PASSWORD '…'`, update `FEEDBACK_DATABASE_URL` in the host, redeploy |
| Supabase publishable key   | Supabase → API keys → roll; update the host; redeploy                                           |
| Turnstile secret           | Cloudflare → rotate; update the host; redeploy                                                  |
| `RATE_LIMIT_SECRET`        | New random value; redeploy (resets rate-limit windows)                                          |
| Backup key                 | New custodian key; update `AGE_RECIPIENT`; keep the old private key until old exports expire    |

## Maintenance

- Monthly: `npm audit`. Apply patch releases of Next.js 15.5 and React 19.2 promptly (both
  have had security fixes).
- Planned: upgrade to Next.js 16 (on-demand refresh can then keep the last good page,
  which may allow reversing decision A-14 after testing).
- Before any schema change: add a new migration file, run `npm run test:db`, review, apply.
