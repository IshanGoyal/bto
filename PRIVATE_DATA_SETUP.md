# BTO private development

Use this workflow for a **one-way**, versioned copy from an owner Mac to an isolated development session. The development server keeps edits in that session. It has no sync or publish operation. The normal app, demo, test suite and public builds do not look for these snapshots.

## Before using real data

1. Obtain the approved **code-only** revision of `IshanGoyal/bto`. Confirm that it contains this guide and `scripts/private-data/cli.mjs`. Never copy the Mac project folder to GitHub. Only the allowlisted public source export is suitable for code distribution.
2. Use a clean Node 22 environment. Install dependencies, run the demo tests and build the local UI before provisioning secrets. These commands belong in the code-only checkout. The private Mac workspace already has its own catalog.

   ```sh
   npm ci
   npm test
   npm run build
   npm run test:private
   ```

   The private tests generate temporary fictional records, exercise a local mock store and bind to an ephemeral loopback port. They need no cloud credentials. In the Mac source workspace, `npm run test:private` first generates a temporary code-only export. It leaves the shared public checkout alone.

3. Confirm who can access the cloud session, shell, files, logs, backups and port forwarding. Use a private single-user session with encrypted storage and a documented deletion policy. Disable shared previews, public tunnels, shell tracing, HTTP debugging and request URL logging. Never put private files or grants in reusable images, caches, setup scripts, build artifacts, Git, chat or issue reports. Do not capture sessions containing research in snapshots of the development environment.
4. Confirm that the runtime supports **confidential local file delivery** after startup. The decryption key must be available to Node as a raw 32-byte file. An HTTPS proxy that only injects secrets into requests cannot provide this key. If this capability is missing, stop before transfer. Use the demo until a private runtime is available.
5. Get separate owner approval for any new paid resources, the precise destination, data selection, retention, transfer and code push. The command-line flags record the operator's choice. They do not replace owner approval.

## Mac source and freshness

Run in the research workspace. Keep production environment variables, Vercel credentials, cloud build flags and debug options out of this shell.

```sh
umask 077
export BTO_MAC_ROOT="$HOME"
if git -C "$HOME" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  export BTO_MAC_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/bto-owner-XXXXXXXX")"
fi
export BTO_PRIVATE_HOME="$BTO_MAC_ROOT/.bto-private"
export BTO_DATA_KEY_FILE="$BTO_MAC_ROOT/.bto-secrets/research-01.key"
npm run data:status
```

Use absolute paths outside any checkout, sync folder or web root. Private directories need mode 0700 and files need 0600 or stricter. Check the chosen path before provisioning any file. If the home directory is tracked by Git, the example uses an ephemeral owner directory. Use an encrypted non-repository volume for durable archives, keep recovery keys elsewhere and never rely on temporary storage for recovery. The tools create a new home and a separate key directory when needed. Do not put secrets inside the snapshot home.

The SQLite source is `.local/bto.sqlite` with its committed WAL. The file-based catalog, company and program inputs, identity decisions, discovery sources, reviewed ledgers, corrections, profile links and supporting evidence contribute to the current index. Status compares the stored counts with a fresh in-memory rebuild. The input sets overlap. Use the verified manifest for the precise version being shared. A refresh timestamp describes source polling and cannot establish when a note was last edited.

The hosted owner workspace stores its own schema-1 state and backups. The CLI has no production read or write path. If the owner already has a recent trusted gzip backup of that state, place it in an owner-only directory outside the checkout and snapshot home. Use it for local comparison or the explicit reconciliation mode below. The backup itself stays on the Mac.

```sh
export BTO_HOSTED_SNAPSHOT_FILE="$BTO_MAC_ROOT/.bto-secrets/owner-comparison.gz"
npm run data:status
```

Check the backup's acquisition time separately. Comparison reports counts and differing categories without displaying content. A match applies only to the supplied file. If it differs or is unavailable, stop and agree on a source. Resolve personal conflicts privately with the owner before continuing. Both sources remain unchanged. Leave the variable unset if no backup exists.

## Preview a reconciliation

With a recent trusted backup selected, run this in-memory check before choosing a source.

```sh
npm run data:status -- --source reconciled
```

The reconciliation uses the Mac catalog and combines discovery and event IDs from both workspaces. Shared profiles must agree on identity and one set of citations must contain the other. Repeated events must agree on the entire record except the observation time, where the first sighting wins. Unique dismissals survive. Different notes, marks, saved views, edits, read receipts, merges, correction histories or conflicting feed checkpoints stop the operation. The preview reports counts only. Review the inputs again if either source changes.

## Local export

Review the selected notes, saved searches, list names, leads, profile corrections, history, research decisions and other free text privately. Exclude anything sensitive or outside the approved scope. Automated credential checks are incomplete. If a redaction is needed, prepare a reviewed separate source, preserving the original. Pause other catalog edits while exporting.

```sh
npm run data:keygen
```

The key command refuses to overwrite a key. Before export, save a recovery copy using the owner's encrypted password manager file attachment feature and test restoration to an owner-only file without displaying the contents. Use a fresh key filename for each refresh. Keep a private association between each version and its recovery key. Never include a key in a shell argument or the archive.

Choose exactly one export mode after reviewing the source. For an approved combined copy, use the same hosted backup as in the preview.

```sh
npm run data:export -- --source reconciled --reviewed
```

For matching sources use `npm run data:export -- --source mac --reviewed`. Only after an explicit decision to use the Mac alone despite unknown or different hosted state, use the following export command instead.

```sh
npm run data:export -- --source mac --reviewed --mac-only
```

Append `--include-photos` only if the owner approves transferring the credited WebP thumbnails and PNG/JPEG portraits. Images are excluded by default. Assign the printed 32-character lowercase hexadecimal version to `VERSION` in both sessions. This identifier selects a version. Access still requires the separate grant and key.

```sh
export VERSION='<approved-version>'
npm run data:verify -- --version "$VERSION"
```

The online SQLite backup captures committed WAL transactions. Only approved personal keys, events, merge decisions and correction history are selected from the copy. The snapshot also includes the materialized catalog, reviewed research, program accounts, evidence and social links. Indexes and relationships are rebuilt. Sessions, subscriptions, auth settings, poller credentials, unrelated databases, raw backups, model files and output directories are excluded. The owner-only staging directory can briefly contain a complete SQLite backup. Use an encrypted disk. Normal completion and errors remove staging. After a crash, privately inspect any leftover `.stage-*` directory before removing it.

Each `exports/<version>.bto` contains a schema-1 manifest with creation time, counts, SHA-256 checksums over named JSON values and a relationship digest. JSON is compressed with gzip before AES-256-GCM encryption with a random nonce. The importer authenticates before decompression, enforces size and schema limits, accepts fixed logical filenames, checks every checksum and rebuilds a fresh SQLite copy. Verification checks profiles, search, shared evidence and counts. It never executes archive code or accepts a supplied SQLite file as an import.

## Proposed storage, subject to approval

Use a separate **private** Vercel Blob store named `bto-private-dev` in an owner-controlled development scope. Leave it disconnected from production, public deployments and shared environments. Use only the approved store's lower-case DNS prefix as `BTO_DEV_STORE_ID`. The Mac is the only writer. Each approved version uses `snapshots/<version>.bto`, with overwrites disabled and a requested seven-day TTL. Confirm expiry on the store. A TTL does not remove already downloaded files.

Allow outbound HTTPS to `vercel.com` on the Mac for the Blob API and only `<store-id>.private.blob.vercel-storage.com` in the cloud for downloads. Code and dependency installation separately use GitHub and the npm registry before data is present. The private app needs only `127.0.0.1`. It does not fetch external models or poll source websites.

Vercel supports [signed URLs for a specific operation and object](https://vercel.com/docs/vercel-blob/vercel-signed-urls). The code requests a GET-only delegation and writes a ten-minute download grant. Anyone possessing it can retrieve the encrypted object until expiry. The transfer includes no list, write, delete, signing or production capability. Keep the writer and delegation on the Mac. The grant file and key require separate confidential channels. If restricted GETs are unavailable, stop and procure a read-only download service before proceeding.

Check [current pricing and plan allowances](https://vercel.com/docs/vercel-blob/usage-and-pricing) before provisioning. Indicative usage rates are $0.023 per GB-month stored, $0.05 per GB transferred, $0.40 per million simple operations and $5 per million advanced operations. Actual charges depend on usage, region and plan. The local mock uses no paid resources.

### Mac after approval only

Confirm that the store is private and that only the owner controls its read-write credential. If a writer project is needed, use a separate owner-only project without a repository or deployments and connect only the development environment. Keep its credentials out of the reader session. Provision it as an owner-only file through a password manager. Never set the production `BLOB_READ_WRITE_TOKEN` or give a cloud environment any writer token. Test with a synthetic canary in the new store before approving a research version. Confirm the cloud session has no store roles and the grant cannot write, list or delete. Use a disposable canary for any negative authorization checks. Do not attempt mutations against research.

```sh
export BTO_DEV_STORE_ID='<approved-store-dns-prefix>'
export BTO_DEV_BLOB_WRITE_TOKEN_FILE="$BTO_MAC_ROOT/.bto-secrets/dev-writer"
export BTO_PRIVATE_URL_FILE="$BTO_MAC_ROOT/.bto-secrets/$VERSION-01.grant"
npm run data:upload -- --version "$VERSION" --approve "$BTO_DEV_STORE_ID/$VERSION"
npm run data:share -- --version "$VERSION" --approve "$BTO_DEV_STORE_ID/$VERSION"
```

Check the approved version, store ID and size before upload. The CLI verifies the archive before upload and before issuing a grant. It writes the grant only to a new file. If it expires, change the grant filename and run only `data:share` again. Do not paste or print the grant. Deliver it through an approved private file mount. Deliver the key independently through the owner's secure secret manager. The mock alternative uses `--mock` on upload and pull with `BTO_MOCK_STORE` pointing to a separate owner-only directory in an owner-only parent. Reserve mock tests for fictional data.

## Import in the private session

Use the matching, reviewed public code revision. Before delivery, ensure no production, writer, OIDC, debug or mock environment is active. Provision the following files only in this running session. The paths are examples for private, user-owned mounts. The destination must be on private, encrypted storage outside any checkout and excluded from environment capture.

```sh
umask 077
export VERSION='<approved-version>'
export BTO_DEV_STORE_ID='<approved-store-dns-prefix>'
export BTO_PRIVATE_HOME="$HOME/.bto-private"
export BTO_DATA_KEY_FILE="$HOME/.bto-keys/$VERSION.key"
export BTO_PRIVATE_URL_FILE="$HOME/.bto-grants/$VERSION.grant"
npm run data:pull -- --version "$VERSION" --private-session
npm run data:verify -- --version "$VERSION" --imported
npm run data:dev -- --version "$VERSION" --private-session
```

Pull checks for anonymous denial before fetching with the grant. It requires the exact private host, path, signed expiry and successful authenticated download. It rejects redirects and verifies the staged archive and rebuilt database before renaming the new directory. If anonymous access succeeds, stop and have the owner investigate the store's permissions. Confirm the reported counts match the Mac manifest. If verification fails, leave existing versions alone and check the code revision, credentials, version and source.

The server is unauthenticated and binds only to [loopback](http://127.0.0.1:4319). Use a private browser profile without extensions or an existing service worker for that origin. Never forward the port or create a public preview. Refresh, external polling, notification, voice, service worker and public export routes are unavailable. Local notes and corrections go to `imports/<version>/work.sqlite`, which contains **plaintext** and must remain private. Use the server only inside the confirmed private session. Stop it with Ctrl-C and revoke the temporary file mounts when finished.

## Refresh and rollback

Repeat the review, export, approval and transfer for a new version and key. Pull refuses to replace an existing version. Each working copy keeps its own edits. Nothing syncs back to the Mac or hosted notes. For rollback, stop the server, select the earlier matching key mount and run the following commands.

```sh
export VERSION='<earlier-version>'
export BTO_DATA_KEY_FILE="$HOME/.bto-keys/$VERSION.key"
npm run data:verify -- --version "$VERSION" --imported
npm run data:dev -- --version "$VERSION" --private-session
```

No download is needed for rollback. Verification compares the original archive to its manifest and checks the working database separately so later local notes can survive. Agree on retention for Mac archives, session files and keys separately from the store TTL. Do not rely on an ephemeral session to preserve edits after it is destroyed.
