# p99.fyi

A single-user research app for finding people through shared projects, evidence and professional networks. The public code uses eight fictional profiles, two sample companies and intentionally inert example links. It omits the live catalog, private research notes, profile matching decisions and account settings.

For isolated, one-way development imports, see [Private data setup](PRIVATE_DATA_SETUP.md). The public demo runs without any private files or credentials.

## Local demo

Use Node.js 22 and npm on macOS or Linux.

```sh
npm ci
npm run build
npm test
npm start
```

Open [localhost](http://127.0.0.1:4317). The local server binds to loopback without authentication. Keep it private. The demo starts with scheduled network checks switched off. Use `npm run models` before startup for optional local semantic search and speech recognition.

Try searching for “TypeScript”, opening a profile, adding a note or switching to the Brief tab. The sample data illustrates the schemas. Keep real data outside a public repository. The separate editorial pipeline and private data exports are excluded.

## Profile pictures

The owner directory and workspace use a shared profile picture component. Profiles with missing or broken images use a neutral placeholder. The profile drawer links to the source of a matched picture. Competition photos can be historical. Review account images for drawings, logos, group shots and ambiguous subjects before inclusion.

To add a reviewed picture, use the person's public ID from the built directory as the key in `data/profile-pictures.json`. Each entry includes the exact `name`, one matching public `credit` URL, a public HTTPS source page in `src` and a WebP filename in `file`. Use the first 16 lowercase hexadecimal characters of the thumbnail's SHA-256 digest plus `.webp` and store it in `public/pfp/`. Include `creator` and `license` when the source calls for attribution. Confirm the identity against the linked profile before adding the record. The cloud build copies only thumbnails referenced by the private directory. Both the manifest and the images stay outside the public code repository.

## Hosted mode

Visitors can browse and search on the production domain at `/`, `/people`, `/companies` and `/networks`. Keep deployment URLs and previews behind Vercel Authentication. The guest API searches only the approved base and separately sanitized supplement pinned in `server/guest-search.ts`. It selects display fields before indexing and returns at most 35 people per page. Public display fields can be collected by visitors. Never point the guest index at private Blob or workspace data.

The static build contains only the app shell and UI assets. The compressed directory and photos remain in the function bundle under `.cloud/owner`. The full research catalog, founder scores and workspace require an owner session. Sign in at `/workspace`, then visit `/people` on the same domain to see the owner view. Older `/#explore` links retain their search and profile selections.

The cloud build runs `scripts/security-check.mjs` after Vite. It rejects unexpected static assets and anonymous reads of protected routes. For the private archive workflow, run `node scripts/secure-release.mjs INPUT OUTPUT` on the deployment request before submission. Apply the gate before adding a new search supplement. Only submit the checked output. Keep both files in private storage. The production check also verifies the guest edition, scans every profile and checks guest page limits. A successful build logs `Security checks passed`. A separate deployment process must explicitly include the same command.

Production requires the separately stored private archive. A checkout contains synthetic fixtures only. Never deploy the demo over the live service. Use the approved private baseline, owner snapshot and guarded archive from outside Git. Run these commands in a trusted checkout with output paths in private storage.

```sh
node scripts/guest-supplement.mjs "$BASE_JSON" "$APPROVED_GZIP" "$SUPPLEMENT_GZIP"
node scripts/package-search.mjs "$GUARDED_ARCHIVE" "$SUPPLEMENT_GZIP" "$RELEASE_REQUEST"
```

The export checks both input digests, excludes existing identities and selects only professional fields and public citations. The release packages the pinned supplement as a server-only file. Before promotion, verify the archive still matches the current deployment, including the owner catalog digest and build checks. Future owner releases must retain the guest supplement unchanged until another public edition is reviewed. Set `BTO_CATALOG_DIGEST` for an owner catalog in private Blob unless the archive pins its version directly.

After a release, run `node scripts/check-routes.mjs` with Chrome installed. This checks the live p99.fyi domain in isolated desktop and mobile sessions, including the www redirect, legacy links, guest search, profile history, installed app start page and anonymous access restrictions.

Private reviews are stored separately from workspace state. Set `BTO_REVIEW_DIGEST` to the SHA-256 of the approved compressed JSON array at `research/reviews/<digest>.json.gz` in private Blob. The server verifies the exact bytes before returning them. Without a configured review version the base catalog remains available.

The private workspace requires a private Blob store, a random signing secret of at least 40 characters in `BTO_SESSION_SECRET` and a separate random `CRON_SECRET`. Keep preview and production storage separate.

For owner-only Google sign-in, configure `BTO_GOOGLE_CLIENT_ID` and `BTO_OWNER` and register the HTTPS origin with Google. Optional browser notifications use a VAPID keypair in `BTO_PUSH_PUBLIC` and `BTO_PUSH_PRIVATE`. The owner email is the sender contact. Users must enable notifications on their device. The scheduled refresh writes a compressed snapshot and checks it can be read back. Treat backups and subscription endpoints as sensitive.

The hosted schedule polls public research sources. Treat all reported moves as unverified until reviewed against independent evidence. Source polling depends on provider availability. Shared work is evidence of a project connection only. No outreach is automated.

## Founder readiness and technical talks

The owner directory shows a four-point evidence range. Future founders uses the emerging-builder ranking within the selected company and excludes known founders. A primary, unqualified company affiliation with a sourced founding role receives the active label. Past founding credits remain on the profile.

The directory build accepts an optional local `data/presenter-reviews.json` file. Keep this editorial file with the private catalog. Include only public, individually attributed talks verified against the company's channel. A talk supplies half a point for execution. Two distinct talks can supply supporting evidence of repeat work. Speaking alone establishes neither employment nor project ownership.

```json
{
  "reviewed": "2026-01-10",
  "talks": [
    {"company":"Example","video":"abcdef12345","title":"Building a compiler","date":"2025-12-01","speakers":["Example Speaker"]}
  ],
  "founders": [
    {"name":"Example Speaker","anchor":"Example","company":"Previous Company","role":"Co-founder","url":"https://example.org/founders"}
  ]
}
```

Use the YouTube video ID and original publication date. The anchor is the tracked company used to disambiguate an existing profile. The build skips ambiguous matches and companies outside the catalog. Only confirmed identities belong in this file. New speakers receive a presentation credit on the company roster.
