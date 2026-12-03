# Configuration

Run commands from the project root. Keep real credentials and operator keys outside this tree. The active forum uses BBS credentials. Legacy Noir credentials/databases are incompatible. No existing deployment changes automatically.

## Preparation and build

Install locked npm dependencies, Rust with the wasm32 target and wasm-pack. Run `npm run build:bbs`. Prepare a fresh issuer explicitly with `BBS_DB=/operator/new.sqlite node prototype/bbs/release.mjs prepare /operator/release.json`. Retain that public release configuration independently; never regenerate it on startup or restore.

Build with `BBS_RELEASE=/operator/release.json npm run build`. The release embeds the issuer public key, service ID and fixed tag-schema hash. `API_ORIGIN` selects the write API. `DATA_SOURCES` is a comma-separated list of public base URLs with trailing slashes. `MANIFEST_PUBLIC_KEY` is the base64 DER Ed25519 public key for signed history indexes. `STATIC_OUTPUT_DIR` defaults to `dist`. The bundled WASM engine needs no separate proving-parameter download.

## API and enrollment

Supply `DB_PATH` and the same `BBS_RELEASE` used for the frontend. Startup refuses a missing database or mismatched issuer. `AUTH_MODE=demo` enables synthetic localhost login. `AUTH_MODE=x` requires `X_CLIENT_ID`, optionally `X_CLIENT_SECRET` according to the app registration, and `PUBLIC_ORIGIN`. Register `PUBLIC_ORIGIN/auth/callback`; optional `X_CALLBACK` must match. `FRONTEND_ORIGINS` is the comma-separated frontend allowlist. The API binds to loopback behind an operator-configured reverse proxy.

`ENROLLMENT_POLICY=curated` requires `ELIGIBILITY_FILE` in X mode. Its JSON maps immutable numeric X account IDs to employer keys, or to legacy integer masks that identify exactly one supported employer. Employer names and keys are private: `TAG_VOCABULARY_FILE` supplies the full tag vocabulary, which must hash to the `schema` in `protocol/tag-vocabulary-v2.public.json` and match its tag structure. The public vocabulary carries tag IDs, categories and domains, `/api/config` publishes an employer's label once it appears on an accepted post, and a member's own employer label comes with their verification result. Category/domain tags derive from the fixed vocabulary. `ENROLLMENT_POLICY=open-test` accepts any authenticated account and randomly assigns one employer and its associated tags. Keep the visible test disclaimer.

All credentials expire at common boundaries calculated as `floor(Unix milliseconds / (90 * 86400000))`. One original enrollment request is allowed per account per epoch. Repeating it returns the original result. Account verification plus the browser's recovery secret recovers the original credential; account verification alone cannot recover the holder secret.

## Private issuance backups

`ISSUANCE_BACKUP_FILE` is required before enrollment. Its private JSON contains `keyFile` and `providers`. The key file contains a random 32-byte operator key encoded as 64 hexadecimal characters; retain it independently. Each of two providers supplies `name`, `bucket`, `endpoint`, `region`, `id`, `secret` and a dedicated `prefix` such as `issuance-release-1/`. Use separately credentialed private buckets. The existing AWS CLI transport supports R2/B2.

Both private PUTs must complete before signup success. Each issuance is encrypted and backed up individually. Posts do not trigger private uploads. Local demo providers may instead use `{ "directory": "/temporary/private-a" }` and `{ "directory": "/temporary/private-b" }`. These are isolated test adapters, not actual off-host storage. See [issuance durability](ISSUANCE_DURABILITY.md).

## Public history

`PUBLIC_DATA_DIR` selects generated public objects. `MANIFEST_KEY_FILE` contains the private Ed25519 signing key and is required in X mode. Retain it independently. `PUBLIC_STORES_FILE` is a private JSON array of two public provider objects using the same transport fields. Without it, publication is local only; deployment must configure both providers.

Content-addressed pages contain public presentations and display metadata. The signed version-2 manifest indexes boards and threads. Pages contain at most 20 items plus the opening post. Readers verify hashes, proofs and issuer pins. The API acknowledges after SQLite commit and publishes asynchronously. Disk loss before publication can lose recent accepted posts.

The active API has no access or provider-token logging. Review reverse-proxy and provider logging separately. Browser diagnostics contain operation names, durations and failure flags, excluding identities, proofs and post text.

## Recovery

Fence the old writer. Retain the approved release JSON, backup key/configuration and manifest-signing key independently. Run:

```sh
npm run restore -- old-private-backups.json release.json fresh.sqlite public-site.json --old-writer-fenced
node server/seed-issuance.mjs replacement-private-backups.json fresh.sqlite
```

The public site configuration supplies absolute `dataSources` and the independently retained `manifestPublicKey`. Restore authenticates private issuance first, then verifies and restores the newest complete public archive. Failed public recovery leaves the private database for inspection; do not start it until recovery is complete. Seeding writes every recovered issuance to both replacement providers. Use fresh operational credentials/prefixes. Keep enrollment closed if an acknowledged issuance might be missing. The CLI does not fence servers or provision credentials automatically.

## Verification

`npm run test:browser` builds an isolated pinned frontend, starts the real API with synthetic authentication, and runs Chromium and Firefox. It stops the API, restores private issuance and public posts from directory transports, then posts with an original credential. No live X accounts or provider credentials are used. `npm test` includes current tests and retained legacy regressions; legacy test success is not evidence about the new API.
