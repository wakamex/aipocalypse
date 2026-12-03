# Issuance durability and host recovery

Enrollment success requires the original issuance record to reach both private backup providers. This preserves one credential per account per global 90-day epoch after losing the API disk. Public posts retain their separate asynchronous replication policy.

`server/issuance-backup.mjs` encrypts each issuance record with AES-256-GCM, a random 96-bit IV and a separately retained 256-bit operator key. Each content-addressed object contains the issuer key/configuration and one account/epoch row: original commitment, encrypted holder vault and issuance response. Retries preserve that row and may upload another encrypted copy. Restoration deduplicates identical rows and refuses conflicting rows. This is incremental per issuance, with no database snapshot per post.

The operator encryption key protects backups from storage-provider disclosure. It does not hide enrollment accounts from the running issuer. The inner holder vault uses the browser's separate recovery secret, which the API never receives. Private issuance objects must never be placed in public history buckets.

## Failure boundary

SQLite commits before the two remote uploads. A failed upload returns no enrollment success. The browser retains its original request and retries it. Partial uploads may reserve an unacknowledged credential, so recovery can be needed if the browser discards its request. Losing both browser secrets and every usable encrypted browser backup remains unrecoverable without issuing a new identity in a later epoch.

Remote PUT completion is the durability boundary. This depends on the providers honoring successful writes and preserving their objects. Encryption authenticates records, not the completeness of a provider listing. Restore requires at least one complete surviving listing, the independent backup key and the approved issuer configuration. The operator must keep enrollment closed if completeness cannot be established.

## Single-writer restoration

Fence the old writer before restoring into a fresh database. Restore private issuance first, then independently verified public posts. Preserve the manifest signing key separately, use fresh operational credentials and a fresh private prefix, and seed both replacement private stores with every recovered issuance before reopening enrollment. A public archive never supplies an issuer secret or enrolls an account.

There is no automatic multi-writer failover. An operator assertion that the old writer is fenced is explicit in the restore API and CLI. An old database must not be restarted as an alternative writer.

## Tests

`server/test/issuance-backup.test.mjs` tests complete disk-state replacement, exact credential recovery, duplicate-registration prevention, partial provider failure and exact retries. Directory adapters model independent providers in isolated local tests and are rejected in production mode. These tests do not claim to simulate provider internals or verify live R2/B2 credentials. The production transport reuses `server/s3.mjs` and AWS CLI.
