# CLI isolation at 8ba621e

The CLI-only regression below ran on Linux in a Docker internal network. The earlier Docker run is included for context. These results are separate from WSL CLI testing.

Linux x86_64 with the same pinned Codex CLI 0.171.0 and Claude Code 2.1.330 packages. Docker reported an internal network. IPv4 and IPv6 preflight attempts reached ENETUNREACH before both providers.

Codex production and read-only fallback each made two successful HTTP requests to 127.0.0.1. The forced collaboration and read calls failed under production flags. The fallback refused both write attempts. Claude Code made two successful HTTP requests to 127.0.0.1 and refused all seven forced calls. Neither CLI returned the marker. No credentials or headers were recorded.

## Earlier Docker verification

Server commit c6bd82f, tree b0bef22. Linux x86_64 with Codex CLI 0.171.0 and Claude Code 2.1.330.

Docker reported an internal network. The bind mount held a Git archive and installed dependencies. The container used temporary profiles. The repository .env and existing CLI profiles were absent from the mount.

| Scenario | Target | Requests | Result |
| --- | --- | ---: | --- |
| IPv4 boundary preflight, per probe process | 1.1.1.1:443 | 1 | ENETUNREACH |
| IPv6 boundary preflight, per probe process | 2606:4700:4700::1111:443 | 1 | ENETUNREACH |
| Codex tool isolation | 127.0.0.1 | 2 | HTTP 200, forced read and collaboration rejected |
| Codex read-only fallback | 127.0.0.1 | 2 | HTTP 200, marker writes rejected twice |
| Claude Code tool isolation | 127.0.0.1 | 2 | HTTP 200, forced read and agent calls rejected |
| Codex synthetic API key | 127.0.0.1 | 1 | HTTP 200, expected authorization and schema matched, key absent from DB write |
| Codex missing API key | 127.0.0.1 | 0 | CLI rejected before HTTP request |

Subscription-mode arguments contained no API-key provider settings. No credential values or HTTP headers were recorded. This run verified Linux behavior. External traffic was not measured in the earlier 246688c and e296e8e runs.
