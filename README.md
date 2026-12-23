# BTO · Boil the Ocean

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

The full directory and workspace use a shared profile picture component. Profiles with missing or broken images use a neutral placeholder. The profile drawer links to the source of a matched picture. Competition photos can be historical. Review account images for drawings, logos, group shots and ambiguous subjects before inclusion.

To add a reviewed picture, use the person's public ID from the built directory as the key in `data/profile-pictures.json`. Each entry includes the exact `name`, one matching public `credit` URL, a public HTTPS source page in `src` and a WebP filename in `file`. Use the first 16 lowercase hexadecimal characters of the thumbnail's SHA-256 digest plus `.webp` and store it in `public/pfp/`. Include `creator` and `license` when the source calls for attribution. Confirm the identity against the linked profile before adding the record. The cloud build packages only reviewed thumbnails in the owner function. Both the manifest and the images stay outside the public code repository.

## Hosted mode

The cloud build publishes only the examples in `data/showcase.json` as `/showcase.json`. Visitors can copy every preview field. The preview is independent of the catalog and capped at 24 people across 12 works. The full index lives in the server function under `.cloud/owner/`. The directory, photos, rankings and recent-work feed require a signed owner session and use private, no-store responses. Deploy only with `npm run build:cloud` and the supplied Vercel configuration. Keep build inputs and access to older deployments private.

The private workspace requires a private Blob store, a random signing secret of at least 40 characters in `BTO_SESSION_SECRET` and a separate random `CRON_SECRET`. Keep preview and production storage separate.

For owner-only Google sign-in, configure `BTO_GOOGLE_CLIENT_ID` and `BTO_OWNER` and register the HTTPS origin with Google. Optional browser notifications use a VAPID keypair in `BTO_PUSH_PUBLIC` and `BTO_PUSH_PRIVATE`. The owner email is the sender contact. Users must enable notifications on their device. The scheduled refresh writes a compressed snapshot and checks it can be read back. Treat backups and subscription endpoints as sensitive.

The hosted schedule polls public research sources. Treat all reported moves as unverified until reviewed against independent evidence. Source polling depends on provider availability. Shared work is evidence of a project connection only. No outreach is automated.
