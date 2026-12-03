# Browser credential implementation measurements

I replaced the Dock credential prototype with patched ZKryptium. The prover download is 93% smaller with gzip, and measured memory use is lower. Cold-start posting is estimated to improve at 10 Mbps, but cached proof generation takes roughly twice as long.

These notes cover historical local browser prototype measurements in `d39a44c`, compared with `c0859dd`, before the public-history squash. The integrated ZKryptium implementation is now deployed for open testing; the table remains a prototype comparison.

## Performance

| Metric | Before | After | Change |
| --- | ---: | ---: | ---: |
| Cold-start posting estimate, Chromium, 10 Mbps | 2.46 s | 0.29 s | -88.4% |
| Cold-start posting estimate, Firefox, 10 Mbps | 3.04 s | 1.14 s | -62.7% |
| Prover download, gzip, including JavaScript | 2,589 KB | 170 KB | -93.4% |
| Local module load and initialization, Chromium | 310 ms | 8.4 ms | -97.3% |
| Local module load and initialization, Firefox | 512 ms | 28 ms | -94.5% |
| Warm proof generation, Chromium | 34.6 ms | 68.3 ms | +97.5% |
| Warm proof generation, Firefox | 421 ms | 899 ms | +113.5% |
| API proof verification, Node | 39.5 ms | 73.1 ms | +85.4% |
| Browser WASM memory capacity | 1.375 MiB | 1.125 MiB | -18.2% |
| Isolated Node process peak RAM | 305 MiB | 69 MiB | -77.3% |
| Posting proof size | 622 bytes | 464 bytes | -25.4% |

The cold-start rows model compressed download + module startup + browser proving + API proof verification for someone who already has a credential. They exclude OAuth/enrollment, network round trips, storage and history rendering, so they are posting-path subtotals rather than measured end-to-end acceptance times. Browser WASM memory excludes JavaScript and browser overhead; Node peak RAM does not predict total VPS or browser RAM. [Benchmark and estimate methodology](prototype/bbs/PERFORMANCE.md).

## Credential flow

- Posting IDs stay stable through recovery and 90-day renewal when the original identity inputs are retained.
- Authors can still choose thread-specific or reusable IDs and disclose selected employer/domain tags.
- Signup, encrypted recovery, interrupted renewal, exact retries and public archive verification pass in Chromium and Firefox. All 62 repository tests pass.
- The new library uses an integrated credential-bound pseudonym proof. The old Dock dependencies and compatibility decoder are removed.

## Compatibility and release status

Old prototype credentials, recovery packets and databases are incompatible. Start a fresh synthetic fixture. The previous implementation is retained in the private development archive. The patched library is pinned as a submodule of the public ZKryptium fork.

The main forum integrates the BBS flow with X enrollment, boards, replies, posting IDs and signed public mirrors. Two private issuance backups must complete before signup success. The integrated Chromium/Firefox tests include encrypted import, account recovery, lost acceptance responses and restoring credentials/posts after API disk loss. Those tests use synthetic login and directory-backed providers. The deployment also passed real private-provider write and encrypted recovery checks. The performance table above remains the isolated prototype measurement, not a new integrated benchmark. Functional testing does not establish all cryptographic privacy guarantees; see the retained reviews.
