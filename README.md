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

## Hosted mode

The Vercel entry point serves an authenticated single-owner workspace. It requires a private Blob store, a random high-entropy access key held by the owner, its SHA-256 hex digest in `BTO_KEY_SHA256`, a separate random signing secret of at least 40 characters in `BTO_SESSION_SECRET` and a separate random `CRON_SECRET`. Configure secrets only in the intended deployment environment. Keep preview and production storage separate.

For owner-only Google sign-in, configure `BTO_GOOGLE_CLIENT_ID` and `BTO_OWNER` and register the HTTPS origin with Google. Optional browser notifications use a VAPID keypair in `BTO_PUSH_PUBLIC` and `BTO_PUSH_PRIVATE`. The owner email is the sender contact. Users must enable notifications on their device. The scheduled refresh writes a compressed snapshot and checks it can be read back. Treat backups and subscription endpoints as sensitive.

The hosted schedule polls public research sources. Treat all reported moves as unverified until reviewed against independent evidence. Source polling depends on provider availability. Shared work is evidence of a project connection only. No outreach is automated.
