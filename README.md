# Aipocalypse

A public, text-first discussion forum with verified eligibility and anonymous posting. The browser proves membership without putting an X account or private credential in posting requests. Authors can disclose selected context tags and choose thread-specific or reusable posting IDs.

Admission is curated: the operator supplies a private eligibility file of X accounts with current roles at selected AI organizations. [How eligibility is decided](docs/ELIGIBILITY_METHOD.md) describes the sources, rules and checks. The names of the eligible organizations are private; the public tag vocabulary in `protocol/tag-vocabulary-v2.public.json` carries tag IDs, categories and domains, and an employer's name is published when its tag can first be shown. An employer tag can be shown only after at least 20 people from that organization have enrolled in the current period. The open-test enrollment policy, which assigns random employer tags to any X account, remains available for local testing.

The forum uses patched ZKryptium BBS for blind issuance, common 90-day expiry, duplicate prevention, encrypted recovery and publicly verifiable posts. The same profile is available in an [isolated browser fixture](prototype/bbs/README.md). The forum is deployed at [aipocalypse.dev](https://aipocalypse.dev).

## Components

| Directory | Responsibility |
| --- | --- |
| `web/` | Static UI, browser prover worker, local credential storage and encrypted backups |
| `server/` | OAuth enrollment, posting API, SQLite and public-data publication |
| `protocol/` | Active BBS profile, pinned Rust library and WASM bridge; retained legacy circuit regressions |
| `archive/` | Public-data reader, manifest verification and independent restore tools |
| `eligibility/` | Generic classification helpers and prompt |
| `tests/` | Cross-component unit and browser integration tests |
| `deploy/` | Optional Cloudflare static-assets adapter and configuration template |
| `docs/` | Trust model, protocol review map and configuration |

The application does not depend on the private research workspace. Components share one npm workspace, one root lockfile and internal imports. They are not independently versioned packages. The frontend and API deploy independently. Component-specific tests sit beside their code.

## Local development

Use Node with `node:sqlite` (tested on Node 22.14), npm, Rust with the wasm32 target and wasm-pack. The active forum has no Noir compiler or proving-parameter requirement. Old circuit dependencies remain for retained regression tests.

Run all commands from the project root:

```sh
git submodule update --init --recursive
npm ci
npm run build:bbs
npm test
npm run test:browser
```

The WASM build verifies the exact clean library submodule revision. The integration suite prepares an isolated issuer and builds its pinned frontend. Install browsers first with `npx playwright install chromium firefox`.

For a persistent local instance, prepare the issuer and private backups as described in [configuration](docs/CONFIGURATION.md). Build with that `BBS_RELEASE`, then run the API and frontend separately:

```sh
AUTH_MODE=demo DB_PATH=/operator/demo.sqlite BBS_RELEASE=/operator/release.json ISSUANCE_BACKUP_FILE=/operator/demo-backups.json npm run start:api
```

```sh
npm start
```

Open `http://localhost:5173`. Demo authentication is restricted to localhost. The API listens on port 5174. Default database and generated public data are local, ignored outputs.

`npm test` includes current tests and retained legacy regressions. `npm run test:browser` exercises the active forum in both browsers, including a host-loss recovery drill. Synthetic verification shares the real callback completion and issuance code without contacting X.

See [configuration](docs/CONFIGURATION.md) for real authentication, remote publication and recovery, and [the review map](docs/REVIEW.md) for security boundaries. The user-facing FAQ lives in `web/how-it-works.html`.

## License and development records

The [development release notes](DRAFT_RELEASE_NOTES.md) summarize the credential prototype measurements, including measured performance and a labeled cold-start estimate.

Project code is licensed under [MIT](LICENSE). Third-party components retain their own licenses, including the Apache-2.0-licensed [ZKryptium fork](https://github.com/wakamex/zkryptium). Private development history, named eligibility data and live operator configuration are excluded. Retained audit reports and benchmark notes describe the revisions they reviewed, not an independent assurance of the current deployment.
