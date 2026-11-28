# MAFIA v0.8.0 — release verification

Packaging environment: Node.js 22.16.0 (native SQLite), Linux. Test databases were temporary and separate from any live application. The release was assembled from the full v0.3–v0.7 source archives; it does not import or depend on installed earlier releases.

| Check | Actual result |
| --- | --- |
| Focused engine regression suite (existing 46 + 9 new) | 55 passed, 0 failed |
| UI tests, including execution of rendering function against a controlled DOM stub and intro timing | 6 passed, 0 failed |
| Additional legacy base-engine edge tests | 31 passed, 0 failed |
| Legacy stress run (within the 31 edge tests) | 860 completed simulated games; maximum 118 phases; Mafia 655, Town 110, independent 95; not a balance benchmark |
| Existing authenticated HTTP smoke test, updated for immediate nominations | Passed: lobby, cards, origin, authorization, stale phase, SQLite restart, destruction |
| New standalone release HTTP smoke test | Passed: fresh assembled release, content-addressed JS/CSS bytes, cache headers, HEAD, authorization, actual day action queue → night resolution, unanimous draw and ending data |
| Shell syntax validation | Passed for install.sh and deploy/verify.sh |
| JavaScript syntax checks | Passed for application entrypoints and verification script |
| Actual real-browser Playwright/Chromium acceptance | **Blocked**: Chromium policy returned `ERR_BLOCKED_BY_ADMINISTRATOR` on localhost navigation. The executable acceptance test is included, not claimed passed. |
| npm install / WebSocket runtime tests in packaging environment | **Blocked**: registry.npmjs.org DNS resolution returned `EAI_AGAIN`; exact ws 8.23.0 pin retained from prior deployment. No fabricated npm lockfile or WebSocket result. Installer runs the real 50-client test before replacement, then live local and public WS probes. |
| Actual fresh systemd/Apache install or upgrade on a production host | **Not performed here**. Installer and proxy instructions are supplied; use the installer checks and live browser acceptance before considering the deployment accepted. |

Total executed Node test cases: 92 (61 focused/UI + 31 edge, including the 860-game simulation as one test). Both separate HTTP integration scripts passed. The installer runs the 61 focused/UI tests and HTTP/WS smoke tests as preflight; the longer legacy simulation is optional and is not required on every installation.

## Important acceptance cases

- Day queue: private, survives snapshot restore, editable before resolution, explicit abstention, invalidated target/actor discarded, no action executed before night, no carry-over to the following night.
- Observer daytime prediction: private, scored on the intended Mafia target even when protected, hidden until endgame, no delay to night closure.
- Draw: double night kill on the same victim from TTMS leaves precisely Jailkeep/Mafia/independent; arrival is not terminal; all three must independently agree. Withdrawal works, other configurations continue, ordinary third No Lynch still invokes Mob Justice, and killing the Jailkeep lets the independent win as normal.
- Presentation: exact Cop wording, action controls before role artwork, separate private reports, faction-neutral status classes, content-addressed assets and visible build marker, 20-second server-timed ending, bounded late-joining intro.

This is a release candidate for live acceptance, not a claim that a particular public server is already running it.
