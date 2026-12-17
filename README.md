# Back2You

FCSIT lost and found. Finders can publish and leave. Owners use the location, note, photo and optional surroundings video to find the item. Only mark it retrieved after physically collecting it. No finder approval or meeting is required.

## Try the board locally

Use Node.js 24 and run `npm ci` followed by `npm run dev -- --hostname 127.0.0.1`. Visit the local address printed by Next.js.

With no `SUPABASE_URL` set, local development starts in **Local demo**. Use fictional information, for example `demo@siswa.um.edu.my`. Choose **Get demo code** and enter the code shown in the form. No mail is sent. Demo data, including simulated private fields and attachments, lives in memory in the current tab. Navigate using the site's links. Reloading resets everything. Production and Vercel builds never fall back to demo mode.

- Drag to pan, use Center to return, or search by name, location, category or note. Select a match and tap the highlighted bubble.
- Report Found Item accepts a photo up to 4 MB and a video up to 20 MB. Both are optional. Avoid posting personal data in public photos, videos and notes.
- Mark as Retrieved asks for physical collection, name, matric or staff number, a private description, optional proof and UM email verification. Email verification establishes mailbox access only. Ownership is self-reported.
- Report Incorrect Claim requires a separate code, a reason and optional proof. The first report marks the item Disputed. Retrieved and disputed items remain searchable during the listing period. The finder has no follow-up tasks.

## Review disputes

Open the shield on the board or visit `/admin`. In local demo choose **Open demo dashboard**, then **Pending → Hoodie**. Open each **View private proof** to compare the fictional attachments. In a connected installation, sign in with an authorized UM mailbox and a fresh code. The server checks the administrator list on every protected request. An empty list denies all admin access. A verified student mailbox alone cannot open the queue.

- **Keep as Retrieved** closes the report and keeps the retrieval. **Revoke retrieval and reopen** clears the retrieval and closes its conversations. Verify that the physical item is available before reopening it. Neither action extends the original listing period. Expired cases stay off the board.
- Record the reason, avoid personal details in the note, then confirm. The database rejects a decision if someone else already handled that report. **History** shows up to 50 recent decisions for retained items. The site does not expose closed evidence through the review screen.
- On revocation, optionally restrict the retriever's new retrievals and outbound messages for 1, 7 or 30 days. No restriction is applied by default. **Restrictions** lets an administrator lift a restriction early. These restrictions apply to the verified mailbox. Browsing, publishing and filing reports remain available.

## Contact a retriever

Select **Contact Retriever** on a retrieved or disputed listing. Return via the envelope or `/inbox`. In local demo try `sam@siswa.um.edu.my` as the sender and `alex@siswa.um.edu.my` as the retriever. Sign out between roles in the same tab.

Messages stay in the app. Use **Refresh** to check for replies. No notification emails are sent. Each side sees only the message text, times, item and participant roles. The server stores both verified addresses for routing. Do not share identifying information in the message body. The inbox shows the latest 500 messages. The connected service allows 20 messages per participant per conversation per hour. Conversations end on revocation or listing expiry.

## Connect a new Supabase project later

1. Use a fresh project. Run [supabase/phase-one.sql](supabase/phase-one.sql) once, followed by [supabase/phase-two.sql](supabase/phase-two.sql) once in the SQL editor. If phase one is already installed, apply only phase two. These migrations leave the old `lost_items` table and `media` bucket untouched. No old records are imported. Separately review legacy public links and permissions before reusing an old project.
2. Enable email sign-in and new user signups. In Supabase Auth, configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) for delivery to campus addresses. Include `{{ .Token }}` in the [Magic Link and Confirm signup templates](https://supabase.com/docs/guides/auth/auth-email-templates). Use a 6–10 digit code and test both first and returning users. Review Auth rate limits and add host rate limits for public uploads and OTP requests before a public rollout.
3. Set these server variables in the ignored local file `.env.local` or the corresponding Vercel environment. Get the URL and [API keys](https://supabase.com/docs/guides/getting-started/api-keys) from the new project. Use a fresh random value for the cron secret. Keep keys out of Git and browser code.

```dotenv
SUPABASE_URL=
SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SECRET_KEY=
CRON_SECRET=
ADMIN_EMAILS=
```

4. Set `ADMIN_EMAILS` to a comma-separated list of individual UM addresses authorized to handle evidence. Keep the list on the server. Restart the local server. Verify that the status is Connected, then use synthetic listings and authorized test mailboxes. Browsing and publishing are public. Both retrieval and dispute verify a fresh code server-side for an exact `@siswa.um.edu.my` or `@um.edu.my` address. Admin and inbox sessions use independent HTTP-only cookies, expiring after 30 and 60 minutes respectively. Use HTTPS in production. Check that a student cannot open admin records, including copied proof URLs. Sign out after review.
5. Test the complete flow on a phone and in separate browsers. Check that only one concurrent retrieval succeeds, a second receives 409 and no private fields appear in `GET /api/items`. Confirm unprivileged clients cannot read the tables or proof bucket. Test real video playback and uploads. Check that the hosting provider allows signed uploads directly to Storage.
6. [Vercel](vercel.json) builds a Preview on pushes to `codex/phase-two-moderation`. Keep test credentials scoped to this Preview branch. Automatic builds for `codex/phase-one-retrieval` stay disabled. Deploy to production from the intended release branch only when the new project is ready. Check production cron logs after deployment.

### Test verification emails in Preview

1. In the test Supabase project, configure [custom SMTP for Google](https://supabase.com/kb/troubleshooting/using-google-smtp-with-supabase-custom-smtp-ZZzU4Y). Set the sender name to **Back2You**, the host to `smtp.gmail.com` and the port to `587`. Use the same full Google mailbox for sender address and username. Recipients will see this address. Prefer a dedicated project mailbox.
2. Enable two-step verification on the sending account and enter a [Google app password](https://support.google.com/accounts/answer/185833) directly in the Supabase SMTP password field. School accounts may restrict this option. Keep the password out of chat, screenshots, Git and Vercel. Revoke it when retiring the sender.
3. Set both **Confirm signup** and **Magic Link** to the subject **Your Back2You verification code** and paste the source of [verification.html](supabase/templates/verification.html) into both bodies. The template uses `{{ .Token }}`. Editing this file alone does not update Supabase.
4. In Preview, request a code for an authorized test mailbox and complete sign-in. Check the inbox and spam folder. After signing out, test a returning sign-in. After a reload, re-enter the email and select **I already have a code** to use an unexpired code. A successful API request alone does not confirm delivery.

## Privacy and retention

The public board shows name initials, a partial ID and the retrieval time. Only authorized project operators should access the private columns in `b2y_items` and files in `b2y-proof`. Administrators review disputes inside Back2You without a Supabase console account. The proof endpoint checks the active report and the admin session and streams the attachment with private, no-store headers.

Photos under `b2y-photos` are public. Videos use path-specific signed uploads and temporary playback links obtained from an unexpired listing. The proof bucket has no public links. The API checks declared types, sizes and file signatures.

Listings leave the board 30 days after publication. The daily job is scheduled at 18:00 UTC (02:00 Malaysia time). It requires `Authorization: Bearer <CRON_SECRET>`. The database removes expired, undisputed items and queues attached files in one transaction. The worker sweeps up to 500 files per bucket per run, including abandoned reservations after three hours. Failed deletions stay queued for retry. Monitor failures and backlog in `b2y_media`. Physical deletion can lag board expiry.

Disputed rows and their attachments remain restricted for manual review after the listing expires. Check the queue regularly. Resolving releases the hold and queues the report attachment for deletion. Revocation also queues the original retrieval proof. Decisions are deleted with the item. The daily job removes expired conversations even for cases under review, expired sessions and restrictions at their original end dates. It does not delete Supabase Auth user accounts. Test with an expired fixture, a fresh control and a disputed fixture in an isolated project before enabling cleanup against real records.

## Checks

- `npm run lint` checks client and server code.
- `npm test` runs the schema and lifecycle assertions on local PGlite with stand-in Storage tables and roles.
- `npm run build` then `npm run test:api` exercises the compiled application against a local HTTP simulation of Supabase Auth, Storage and PostgREST. It sends no emails and touches no cloud data.
