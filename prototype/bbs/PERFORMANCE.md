# Dock to ZKryptium performance

ZKryptium cuts the gzip-compressed prover module download from 2,589,404 to 169,894 bytes. Browser WASM memory capacity falls 18.2%, while warm proof generation takes about twice as long. A matched synthetic workload compares the old application protocol at `c0859dd` with its replacement at `d39a44c` on the same development host.

## Cold-start posting estimate

| Modeled path at 10 Mbps | Dock before | ZKryptium after | Change |
| --- | ---: | ---: | ---: |
| Chromium: download through API proof verification | 2.456 s | 0.286 s | -88.4% |
| Firefox: download through API proof verification | 3.044 s | 1.136 s | -62.7% |

The model assumes an existing credential and an empty prover download cache. It sums gzip transfer time, browser module startup, browser proof generation and Node verification. It does not model OAuth/enrollment, network round trips, proof upload, server queuing/storage, frontend UI loading or history rendering. Those rows are a subtotal of the modeled posting path, not a measured first-visit or click-to-accepted latency.

`estimated seconds = gzip bytes * 8 / 10,000,000 + (module startup ms + browser proving ms + Node verification ms) / 1,000`.

| Component | Dock before | ZKryptium after |
| --- | ---: | ---: |
| Gzip transfer at 10 Mbps | 2.0715232 s | 0.1359152 s |
| Chromium module startup | 0.3102 s | 0.0084 s |
| Chromium proof generation | 0.03455 s | 0.06825 s |
| Firefox module startup | 0.512 s | 0.028 s |
| Firefox proof generation | 0.421 s | 0.899 s |
| Node proof verification | 0.03945652 s | 0.0731437815 s |

Startup uses a single cold-context localhost import/initialization observation as a proxy. It includes local transfer overhead; the estimate adds modeled internet transfer on top. First-proof computation uses warm medians, so it does not separately account for first-use compilation or generator setup. These approximations are sufficient for a labeled draft estimate, not a production latency guarantee. Percentage changes are calculated before rounding.

## Download, proof size and memory

| Metric | Dock before | ZKryptium after | Change |
| --- | ---: | ---: | ---: |
| Prover module and dependencies, raw bytes | 8,184,491 | 548,388 | -93.3% |
| Prover module and dependencies, gzip bytes | 2,589,404 | 169,894 | -93.4% |
| Prover module and dependencies, Brotli bytes | 1,692,227 | 132,665 | -92.2% |
| Browser WASM capacity, both engines | 1.375 MiB | 1.125 MiB | -18.2% |
| Isolated Node process peak RSS | 305.3 MiB | 69.3 MiB | -77.3% |
| Node WASM capacity | 1.500 MiB | 1.250 MiB | -16.7% |
| Serialized posting proof bytes | 622 | 464 | -25.4% |

The same Vite builder bundles both protocol modules with their JavaScript dependencies and WASM, excluding the forum UI. Compression is applied locally using identical settings. Transfer savings depend on serving that compression. WASM capacity excludes JavaScript, JIT and browser overhead. Node RSS is the OS-reported peak for an isolated benchmark process, not total browser or deployed API-service memory. KB uses 1,000 bytes; MiB uses 1,048,576 bytes.

## Warm computation

| Operation | Dock before | ZKryptium after | Time change |
| --- | ---: | ---: | ---: |
| Chromium proof generation | 34.6 ms | 68.3 ms | +97.5% |
| Firefox proof generation | 421 ms | 899 ms | +113.5% |
| Node proof generation | 34.7 ms | 80.1 ms | +131.0% |
| Chromium verification | 39.5 ms | 62.7 ms | +58.6% |
| Firefox verification | 461.5 ms | 802 ms | +73.8% |
| Node verification | 39.5 ms | 73.1 ms | +85.4% |
| Node blind request generation | 13.4 ms | 16.1 ms | +20.3% |
| Node issuer signing path | 25.8 ms | 86.9 ms | +237.0% |
| Node credential completion | 27.6 ms | 69.3 ms | +151.2% |

Node 22.14.0 runs three fresh processes per implementation in alternating order, each with three warmups and twelve measured flows. Results use the median of the process medians. Browser runs use Chromium 145 and Firefox 146 with a fresh context per implementation, three warmup proof/verification pairs and twelve measured pairs. Every measured proof is verified. The workload uses the same synthetic employer, one disclosed employer tag and post content, while retaining each implementation's actual signed layout.

The before implementation uses Dock TypeScript 0.67.0 and WASM 0.33.0. The after implementation uses patched ZKryptium `03b1531`. This paired comparison supersedes the earlier unpaired timing comparison; it does not compare either prototype with the deployed Noir forum.
