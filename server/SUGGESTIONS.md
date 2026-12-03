# Open-test account suggestions

POST /api/eligibility-suggestions accepts {"account":"@handle"} from an allowed frontend origin during open-test enrollment. No verification is required; cookies and Authorization are rejected. Profile links on x.com and twitter.com normalize to lowercase handles. This records a suggested handle, not proof that an X account exists or an immutable account ID. Renamed handles need operator review.

The private eligibility_suggestions SQLite table stores one row per handle and normalized IP, plus first/last submission times and a repeat count. Operator counts are unique IPs per account, not unique people: shared networks can undercount, and changing IPs can overcount. No arbitrary per-account suggestion cap is imposed. Requests are bounded to 512 bytes. No public endpoint exposes suggestions or counts. These rows are excluded from public post exports and private credential-vault backups; they currently survive API restarts on its local disk, not complete host loss.

Use node server/suggestion-report.mjs PATH_TO_DATABASE for counts sorted by unique IPs, or add --with-ips for private source details. Access requires server filesystem permissions. Do not copy that output into the public repository or public storage.

Direct deployments use the socket IP and ignore forwarded headers. Behind a loopback reverse proxy, set SUGGESTION_PROXY_IP=1 and configure an exact location for /api/eligibility-suggestions that overwrites X-Real-IP with the transport peer address. Missing or invalid IP headers fail closed. Never forward client-controlled X-Forwarded-For or trust arbitrary Cloudflare headers. Continue stripping IP headers on enrollment and posting routes. The browser calls the API directly rather than through the frontend Worker, so the frontend does not relay client IPs.

The form explicitly discloses IP collection before submission. This is an exception for account suggestions, not a change to anonymous posting. When enrollment leaves open-test, the API closes the endpoint and the frontend hides the form; retained rows remain available privately for review.
