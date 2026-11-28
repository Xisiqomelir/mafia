# MAFIA v0.9.0 — release candidate verification

Environment: Linux, Node.js 22.16.0, native SQLite. All test databases were temporary. Based on the previously supplied complete v0.8 GitHub release archive. No production service or GitHub branch was modified.

## Executed checks

| Check | Result |
| --- | --- |
| Unmodified v0.8 focused engine and UI baseline | 55 + 6 passed |
| v0.8 authenticated HTTP pre-lock and general smoke baseline | Both passed; reported playtest failure not reproduced |
| v0.9 focused engine suite | 60 passed, 0 failed |
| v0.9 full engine suite (includes focused suite) | 91 passed, 0 failed |
| v0.9 legacy stress simulation within full engine suite | 860 completed games; maximum 118 phases; not a faction balance benchmark |
| v0.9 UI tests (controlled DOM/VM and source checks) | 9 passed, 0 failed |
| v0.9 general authenticated HTTP smoke | Passed; authorization, origin, SQLite restart, destruction |
| v0.9 release authenticated HTTP smoke | Passed; content-hashed assets, private cards, pre-lock, phase race, peaceful morning, negotiated draw, two rematches with same sessions, image bytes matched to each assigned role, stale game URLs rejected |
| Shell and JavaScript syntax; browser test Python syntax | Passed |
| Real Chromium acceptance | Blocked by `ERR_BLOCKED_BY_ADMINISTRATOR` on loopback navigation; not passed |
| Real 50-client WebSocket test | Blocked by npm registry DNS error `EAI_AGAIN` installing pinned ws 8.23.0; not passed |
| Actual systemd/Apache upgrade | Not performed |

Total distinct executed Node test cases: 100 (91 engine + 9 UI), plus two authenticated HTTP integration scripts. Focused and full engine results overlap and are not double-counted.

## Changes and coverage

- Opaque game-instance IDs are generated at every game start, are persisted, and are included in private state. Card URLs for private role, death reveals, winner preload and final gallery are scoped to the game instance; stale scoped requests return HTTP 409. Existing unscoped routes remain available to older clients. The HTTP regression starts three games with unchanged authenticated sessions and checks the actual PNG bytes for all participants during the two rematches. Engine tests verify three unique IDs even with an identical clock. The browser regression additionally checks a retained page across two rematches, but was blocked in this environment.
- Every morning, including Day 1, enters a four-second server-controlled presentation phase. Subsequent mornings announce zero, one or multiple casualties. Hidden casualty identities and roles remain withheld until the established sequential reveal. The full discussion timer starts after presentation. A terminal night runs the morning and all casualty reveals before the ending. Snapshot restore is covered.
- Existing day-lock engine logic was retained, not rewritten: the v0.8 HTTP regression already passed. UI renders are briefly deferred during interaction; same-day planning submissions may tolerate stale phase versions across discussion/vote/warning only, with matching game ID and day. Cross-game and cross-night requests are rejected. The HTTP race regression demonstrates accepted same-day transition, cross-game rejection, pre-lock resolution, and stale request rejection after dawn. The exact reported live/mobile pre-lock failure remains unconfirmed.
- Restored the archive's CI workflow and ignore rules in the candidate package. The installer runs the focused v0.9 suite and both HTTP and real WebSocket checks before replacement. No npm lockfile was fabricated.

## Remaining acceptance

Run `python tests/browser_test.py` in a permitted browser environment and `node transport/ws-test.mjs` with the pinned dependency installed. Then test several real multiplayer rematches and day-lock submissions on the phones used during the playtest. This is a release candidate, not a claim that the deployed game or GitHub main has been updated.
