# BTO · Boil the Ocean

A single-user research app for finding people through shared projects, evidence and professional networks. The public code uses eight fictional profiles, two sample companies and intentionally inert example links. It omits the live catalog, private research notes, profile matching decisions and account settings.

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

The public directory and signed-in workspace use a shared profile picture component. The People view has a shareable **Photos only** filter. Profiles with missing or broken images use a neutral placeholder. The profile drawer links to the source of a matched picture. Competition photos can be historical. Review account images for drawings, logos, group shots and ambiguous subjects before inclusion.

To add a reviewed picture, use the person's public ID from the built directory as the key in `data/profile-pictures.json`. Each entry includes the exact `name`, one matching public `credit` URL, a public HTTPS source page in `src` and a WebP filename in `file`. Use the first 16 lowercase hexadecimal characters of the thumbnail's SHA-256 digest plus `.webp` and store it in `public/pfp/`. Include `creator` and `license` when the source calls for attribution. Confirm the identity against the linked profile before adding the record. The cloud build copies only thumbnails referenced by the public directory. Both the manifest and the images stay outside the public code repository.

## Hosted mode

The hosted app opens directly to a read-only directory. Its static `directory.json` is public and downloadable. Only use source data suitable for publication. `scripts/directory.ts` generates this file from the bundled catalog and OpenAlex snapshot before each cloud build. Private workspace data is excluded.

The private workspace requires a private Blob store, a random signing secret of at least 40 characters in `BTO_SESSION_SECRET` and a separate random `CRON_SECRET`. Keep preview and production storage separate.

For owner-only Google sign-in, configure `BTO_GOOGLE_CLIENT_ID` and `BTO_OWNER` and register the HTTPS origin with Google. Optional browser notifications use a VAPID keypair in `BTO_PUSH_PUBLIC` and `BTO_PUSH_PRIVATE`. The owner email is the sender contact. Users must enable notifications on their device. The scheduled refresh writes a compressed snapshot and checks it can be read back. Treat backups and subscription endpoints as sensitive.

The hosted schedule polls public research sources. Treat all reported moves as unverified until reviewed against independent evidence. Source polling depends on provider availability. Shared work is evidence of a project connection only. No outreach is automated.
