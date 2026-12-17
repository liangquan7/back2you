# Back2You

FCSIT lost and found. Finders can publish and leave. Owners use the location, note, photo and optional surroundings video to find the item. Only mark it retrieved after physically collecting it. No finder approval or meeting is required.

## Try the board locally

Use Node.js 24 and run `npm ci` followed by `npm run dev -- --hostname 127.0.0.1`. Visit the local address printed by Next.js.

With no `SUPABASE_URL` set, local development starts in **Local demo**. Use fictional information, for example `demo@siswa.um.edu.my`. Choose **Get demo code** and enter the code shown in the form. No mail is sent. Demo changes live in the current tab and reset on reload. The demo discards private fields and proof. Production and Vercel builds never fall back to demo mode.

- Drag to pan, use Center to return, or search by name, location, category or note. Select a match and tap the highlighted bubble.
- Report Found Item accepts a photo up to 4 MB and a video up to 20 MB. Both are optional. Avoid posting personal data in public photos, videos and notes.
- Mark as Retrieved asks for physical collection, name, matric or staff number, a private description, optional proof and UM email verification. Email verification establishes mailbox access only. Ownership is self-reported.
- Report Incorrect Claim requires a separate code, a reason and optional proof. The first report marks the item Disputed. Retrieved and disputed items remain searchable during the listing period. The finder has no follow-up tasks.

## Connect a new Supabase project later

1. Use a fresh project. Run [supabase/phase-one.sql](supabase/phase-one.sql) once in the SQL editor. It creates two restricted tables, media buckets, a Storage policy, triggers and the expiry routine. It leaves the old `lost_items` table and `media` bucket untouched. No old records are imported. Separately review legacy public links and permissions before reusing an old project.
2. Enable email sign-in and new user signups. In Supabase Auth, configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) for delivery to campus addresses. Include `{{ .Token }}` in the [Magic Link and Confirm signup templates](https://supabase.com/docs/guides/auth/auth-email-templates). Use a 6–10 digit code and test both first and returning users. Review Auth rate limits and add host rate limits for public uploads and OTP requests before a public rollout.
3. Set these server variables in the ignored local file `.env.local` or the corresponding Vercel environment. Get the URL and [API keys](https://supabase.com/docs/guides/getting-started/api-keys) from the new project. Use a fresh random value for the cron secret. Keep keys out of Git and browser code.

```dotenv
SUPABASE_URL=
SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SECRET_KEY=
CRON_SECRET=
```

4. Restart the local server. Verify that the status is Connected, then use synthetic listings and an authorized UM mailbox. Browsing and publishing are public. Both retrieval and dispute verify a fresh code server-side for an exact `@siswa.um.edu.my` or `@um.edu.my` address. Sessions and raw evidence are never sent back to the board.
5. Test the complete flow on a phone and in separate browsers. Check that only one concurrent retrieval succeeds, a second receives 409 and no private fields appear in `GET /api/items`. Confirm unprivileged clients cannot read the tables or proof bucket. Test real video playback and uploads. Check that the hosting provider allows signed uploads directly to Storage.
6. Git-triggered deployment for `codex/phase-one-retrieval` is disabled in [vercel.json](vercel.json) while setup is pending. Deploy from the intended release branch only when the new project is ready. Check production cron logs after deployment.

## Privacy and retention

The public board shows name initials, a partial ID and the retrieval time. Only authorized project operators should access the private columns in `b2y_items` and files in `b2y-proof`. Review rows with status `Disputed` in the restricted Supabase dashboard. No public report endpoint returns the complaint. Phase one has no messaging or administrator UI.

Photos under `b2y-photos` are public. Videos use path-specific signed uploads and temporary playback links obtained from an unexpired listing. The proof bucket has no public links. The API checks declared types, sizes and file signatures.

Listings leave the board 30 days after publication. The daily job is scheduled at 18:00 UTC (02:00 Malaysia time). It requires `Authorization: Bearer <CRON_SECRET>`. The database removes expired, undisputed items and queues attached files in one transaction. The worker sweeps up to 500 files per bucket per run, including abandoned reservations after three hours. Failed deletions stay queued for retry. Monitor failures and backlog in `b2y_media`. Physical deletion can lag board expiry.

Disputed rows and their attachments remain restricted for manual review after the listing expires. The team should review holds regularly and release them after resolution. The job does not delete Supabase Auth user accounts. Test with an expired fixture, a fresh control and a disputed fixture in an isolated project before enabling cleanup against real records.

## Checks

- `npm run lint` checks client and server code.
- `npm test` runs the schema and lifecycle assertions on local PGlite with stand-in Storage tables and roles.
- `npm run build` then `npm run test:api` exercises the compiled application against a local HTTP simulation of Supabase Auth, Storage and PostgREST. It sends no emails and touches no cloud data.
