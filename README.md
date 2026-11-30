# MAFIA

**A real-time, browser-based social deduction game for 5–20 active players and up to 100 total participants.**

MAFIA automates the moderator while players discuss, bluff and vote over Zoom, Discord or in person. The server selects a concealed setup, distributes private role cards, adjudicates night actions, runs an observer prediction competition, and presents cinematic deaths and faction victories. No player accounts, client installation, audio or external database server are required.

**Release:** 0.9.0.

> Operator/developer spoiler warning: the engine and role registry contain hidden mechanics and possible setups. The application does not expose them to players during a live game. Access to the repository does not make a live game's random assignments public, but anyone who reads the source can learn its possible roles and setups.

## 1. Play

1. Open `https://YOUR-DOMAIN/mafia/` on a phone, tablet or computer. Enter a display name; leave the lobby code blank to host a game.
2. Share the six-character lobby code. Participants join as observers until nominated. The host selects an active-player count and confirms timers, then starts the nomination chain.
3. Lock the roster. Players receive a private role briefing; a five-second introduction runs within the existing 60-second briefing.
4. Discuss on your preferred voice platform. The site handles votes, lynches, night actions, private reports, deaths and victory.
5. Use **Play again** after the result, or **Close lobby** to end the session.

The game uses traditional Mafia terminology. The default discussion, voting and night timers are 180, 30 and 60 seconds, with a 10-second warning. A majority can hammer early; no plurality lynch is performed. Three consecutive No Lynches normally trigger Mob Justice. Observer verdicts last 10 seconds. The server can close night as soon as every required player has submitted an action or explicit abstention.

## 2. Gameplay features

- Every morning starts with a four-second server-controlled announcement. Day 1 opens with “The city awakens”; later mornings announce the number of night casualties (including zero). Individual death reveals then retain the three-second suspense and seven-second card presentation. Discussion starts with its full configured timer after the cinematic; a terminal night shows the morning and every casualty before the victory ending.
- Each game start creates an opaque game-instance ID, so rematches keep lobby/session identity without reusing role-art URLs. Private, revealed and winner artwork is scoped to the new game; a stale game-scoped request is rejected.
- Cop description: `Investigate a target and find out their alignment`.
- During play, action controls and public information appear before the private role artwork; private reports remain easy to find near the top. The briefing still showcases the artwork.
- Living players can submit personal night actions and Mafia kill preferences during discussion, voting or voting warning. The server records them privately for the **next** night, not the current day. They count as submitted and may be revised until night resolves. Any target or designated killer eliminated before resolution is invalidated, with a private prompt to choose again. The ordinary timeout rule still applies if no valid replacement is submitted. Queue entries do not carry over into a second night. In-progress taps and selection controls are protected briefly against same-day live refreshes. A late planning submission may cross discussion, voting and voting warning within the same game and day, but may not cross into another game, day or the night.
- Observers can pre-submit their next-night Mafia target prediction during the day too, so a fully pre-locked night does not eliminate the chance to participate. A prediction invalidated by a daytime death is discarded; observer submissions never delay resolution.
- A special, negotiated three-way draw is possible only with precisely one living Town Jailkeep, one living Mafia member and the independent killer. During a day with three living players, each may privately agree to a draw or withdraw agreement. The prompt is generic and is displayed in every three-survivor day; the server checks the exact hidden configuration only when all three agree. The game does not automatically end merely because this configuration exists. Agreement resets when the next day begins or a new discussion starts after Mob Justice. Without unanimous eligible agreement, normal gameplay and Mob Justice still apply. Zero survivors also results in a draw. Both draws use a dedicated 20-second ending; the negotiated version acknowledges that the survivors are alive.
- All faction members win with their faction, whether alive or dead. Every victory ending has seven seconds of narrative, then up to 13 seconds of equally divided winner-card slots, or a draw declaration; the permanent results appear at 20 seconds.
- Opening presentation is resilient to a late arrival during briefing: each tab gets up to five seconds on its first observation, bounded by the original briefing deadline. It does not replay on reload in that tab.
- Content-addressed JavaScript and CSS URLs, non-cached HTML and a visible build footer avoid stale frontend releases. The installer verifies the actual local and public assets and authenticated WebSockets.

## 3. Server prerequisites

The production installer targets **Debian 12 / Ubuntu with systemd**, an administrator account, and an existing or planned HTTPS reverse proxy. Other Linux distributions can run the Node application manually, but the systemd installation script has not been validated on them.

| Requirement | Notes |
| --- | --- |
| Node.js | 22.13 or later; use a supported, patched LTS release installed system-wide. Node 22 includes the required `node:sqlite` module. |
| npm | Installed with Node; access to the npm registry to install the exactly pinned `ws` dependency. |
| Apache HTTP Server | Reverse proxy with SSL, HTTP and WebSocket support. An equivalent correctly configured reverse proxy also works. |
| Linux tools | Bash, `curl`, `sha256sum`, `systemctl`, `runuser`, `getent`, `useradd`, `groupadd`, `realpath`, `install`, `cp`, and standard GNU utilities. |
| HTTPS | A domain pointing to the server and a valid certificate. Browser cookies are Secure in production. |
| Port | TCP 3211 available on **localhost** only. Set `MAFIA_PORT` if another service occupies it. |
| Storage | Space for the application, artwork, node_modules, SQLite/WAL files and backups. A small VPS is appropriate for a private group; capacity should be load-tested before wider use. |

On Debian/Ubuntu, install the base tools (run as root or prefix with `sudo`):

```bash
apt update
apt install -y apache2 curl ca-certificates unzip git
```

Install a supported Node.js LTS distribution using the installation instructions at [nodejs.org](https://nodejs.org/en/download). The distribution's default `apt install nodejs` may be too old, so verify rather than assume. Node must be executable by the `mafia` service user; a Node binary stored under `/root` or a user's home directory is not suitable for this systemd unit.

```bash
node --version
npm --version
node -e 'require("node:sqlite"); console.log("SQLite OK")'
```

Set up the domain's DNS, Apache virtual host and HTTPS certificate (for example with your hosting provider or Let's Encrypt). If Apache is already serving your website, retain its existing configuration and certificate.

## 4. Configure the reverse proxy

Enable the necessary Apache modules:

```bash
sudo a2enmod proxy proxy_http proxy_wstunnel ssl
```

Inside the domain's existing HTTPS `<VirtualHost *:443>` configuration, insert the contents of `deploy/apache-mafia.conf`. The WebSocket rule must precede the broader HTTP rule and any catch-all proxy rule:

```apache
RedirectMatch 302 ^/mafia$ /mafia/
ProxyPass        /mafia/ws ws://127.0.0.1:3211/mafia/ws
ProxyPassReverse /mafia/ws ws://127.0.0.1:3211/mafia/ws
ProxyPass        /mafia/ http://127.0.0.1:3211/mafia/
ProxyPassReverse /mafia/ http://127.0.0.1:3211/mafia/
```

Adjust the port here if you choose a different `MAFIA_PORT`. Preserve other applications' proxy rules. Do **not** use an Apache `Alias` or `DocumentRoot` that points at the MAFIA installation or data directory. Only Node's authorized endpoints serve role artwork. Restrict inbound firewall access to the web server; the Node port is bound to `127.0.0.1` and must not be exposed publicly.

```bash
sudo apache2ctl configtest
sudo systemctl reload apache2
```

The proxy can temporarily return 503 until MAFIA is installed.

## 5. Installation

From a ZIP release, extract the entire `mafia-v09` directory. From a Git clone, use the repository root. Run the following from that directory:

```bash
sudo bash install.sh https://YOUR-DOMAIN
```

Use the exact browser origin, with no trailing slash, `/mafia/` suffix or path. The default port is 3211. For a different port:

```bash
sudo MAFIA_PORT=3212 bash install.sh https://YOUR-DOMAIN
```

The installer:

- Creates or reuses a dedicated unprivileged `mafia` system account/group.
- Stages a **complete** engine, all registry data and artwork, frontend and transport, and installs the pinned dependency in a new application tree.
- Runs engine, UI, HTTP and 100-client WebSocket regressions before replacing the existing service.
- Stops only the `mafia.service`, backs up its unit and SQLite data (including WAL files), and replaces the application at `/opt/mafia/app`.
- Starts the service and verifies the HTML/build marker, cache headers, exact content-addressed JavaScript/CSS bytes, API and authenticated WebSocket locally and through the specified public HTTPS origin.
- Enables the service at boot after successful verification. On failure after replacement, it attempts to restore the previous application, database, unit and service state.

The script intentionally does not edit Apache, firewall rules, DNS, certificates or unrelated services. The application is installed at `/opt/mafia/app` and stores its data in `/var/lib/mafia/lobbies.sqlite`.

If the public proxy is not ready, an explicit staging-only option installs and verifies localhost:

```bash
sudo bash install.sh https://YOUR-DOMAIN --local-only
```

This does **not** certify the public deployment. Once HTTPS is configured, run both public checks:

```bash
sudo bash /opt/mafia/app/deploy/verify.sh https://YOUR-DOMAIN
sudo node /opt/mafia/app/transport/verify-live.mjs https://YOUR-DOMAIN
```

The successful production installer prints `MAFIA v0.9.0 online ... (local and public HTTP/WS verified)` only after those checks pass. Browse to `/mafia/` and check the footer for `MAFIA v0.9.0`.

## 6. Local development (no systemd or Apache)

The standalone app uses the same directory layout and can be run from a checkout. With Node and npm installed:

```bash
cd transport
npm install --omit=dev --ignore-scripts
npm start
```

Open `http://127.0.0.1:3211/mafia/`. The default origin is local HTTP, the default SQLite database is `transport/lobbies.sqlite`, and the server listens only on loopback. Local cookies are deliberately not marked Secure so testing works on HTTP. Never use this HTTP mode for an internet-facing deployment.

Environment variables (production installer supplies the appropriate values):

| Variable | Meaning |
| --- | --- |
| `PORT` | Node's loopback port (default `3211`). |
| `PUBLIC_ORIGIN` | Exact external origin expected by POST and WebSocket requests (default local HTTP origin for the chosen port). |
| `DB_PATH` | SQLite file path (default `lobbies.sqlite` relative to working directory). Parent directory must be writable by the service. |
| `ENGINE_DIR` | Optional override for the server-only engine location. Defaults to `../engine` relative to the transport source. |
| `HTTP_ONLY_TEST` | Test harness only. `1` disables WebSocket support. Never enable in production. |

## 7. Tests and release checks

The normal regression suite uses Node's built-in test runner. The application has no frontend build step.

```bash
npm test --prefix engine
npm test --prefix transport
node transport/smoke.mjs
node transport/release-smoke.mjs
node transport/ws-test.mjs
```

The release smoke test exercises a newly assembled standalone app over real authenticated HTTP, checks the versioned asset bytes and private card authorization, submits day-locked actions and observes the night resolution, and tests the negotiated draw, same-day submission races, and two rematches using the same sessions (three game IDs and private image bytes). The WebSocket test needs the installed `ws` dependency and opens 100 isolated test clients on a local test port. All use temporary databases; no live game is modified. The optional extended engine stress suite can be run with `npm run test:all --prefix engine` (includes 860 simulated games ; it is not a faction balance benchmark).

For a real mobile-sized browser acceptance test, optionally install Python 3, Playwright and Chromium. For example:

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install playwright
python -m playwright install chromium
python tests/browser_test.py
```

Use `CHROMIUM_PATH=/usr/bin/chromium` to select a system browser. The browser test uses a separate local test server and temporary database, including deterministic test fixtures. It requires an environment that permits browser navigation to loopback. It verifies the late-arrival intro, computed header styles, placement of artwork, action submission, morning announcement, draw overlay, final results and game-scoped artwork across two same-page rematches. `HTTP_ONLY_TEST=1` is used by this test only; it does not certify real WebSocket behaviour. The included GitHub Actions workflow runs the normal engine, UI, HTTP and WebSocket tests on Node 22.

See `TEST-RESULTS.md` for the checks actually performed while packaging this release and the remaining acceptance work.

## 8. Architecture and files

```text
mafia-v09/
├── README.md
├── install.sh                    # Linux/systemd installer
├── engine/
│   ├── engine.mjs                # Core game and night resolver
│   ├── cinematic.mjs             # Atomic deaths, staged public presentation
│   ├── recruitment.mjs           # Immediate nominations and rematches
│   ├── pacing.mjs                # Fast night closure and phase guards
│   ├── ending.mjs                # Entry engine; game-over, audit and draw
│   ├── setups.mjs                # Weighted server-side setup pools
│   ├── registry/                 # Private role definitions and setup pools
│   └── private/cards/            # Role artwork, server-authorized access only
├── transport/
│   ├── server.mjs                # HTTP commands, WebSocket state, SQLite
│   ├── package.json              # Pinned ws dependency
│   ├── ui/                       # HTML, CSS and JavaScript; no build step
│   └── *test/smoke*.mjs          # Transport and release verification
├── deploy/                       # Proxy example and asset verifier
├── tests/browser_test.py         # Optional browser regression
├── .github/workflows/ci.yml        # CI
└── .gitignore
```

Production code and artwork are owned by `root:mafia`, readable but not writable by the service. Only `/var/lib/mafia` is writable. The application persists lobby snapshots, deadlines and hashed session tokens in SQLite. A restarted process resumes the current persisted state. Lobby/session lifetime is 24 hours. The service does not store raw session tokens in the database. A host cannot read the engine's live hidden state through the host interface.

Security model: role/setup assignments and private action queues are server-only; state projections and card routes are authorized per session. The moderator adjudicates all actions and phase versions; clients never decide victory or role assignments. The deployment is designed for private, trusted social groups, not unrestricted public internet scale. There is no account recovery or general-purpose per-IP rate limiter in this release. Before advertising a public instance, add rate limiting, abuse monitoring, retention policies and a security review. Root/DB administrators can inspect hidden state; do not grant players administrative access.

## 9. Operations

```bash
sudo systemctl status mafia --no-pager
sudo journalctl -u mafia -n 100 --no-pager
sudo systemctl restart mafia
sudo bash /opt/mafia/app/deploy/verify.sh https://YOUR-DOMAIN
```

For an offline backup, stop only MAFIA, copy `/var/lib/mafia` and its unit/application version, then start it again. Protect backups: they may contain player names, private chat, roles, action history and game secrets. To remove the app from production, stop and disable the service first, remove only its own proxy rules, and decide whether to retain or securely delete its private data. Never delete unrelated `/opt` directories or Apache sites.

## 10. Licensing and commercial deployment

The software (including engine, frontend, transport, scripts, tests and original narrative text) is licensed under the GNU General Public License, version 2 only (`GPL-2.0-only`). See [LICENSE](LICENSE). Traditional Mafia game mechanics are not claimed as proprietary. Third-party dependencies retain their respective licenses; `ws` is MIT-licensed (see its installed LICENSE).

The original role-card artwork in `engine/private/cards/` is separately licensed under Creative Commons Attribution-NonCommercial-NoDerivatives 4.0 International (`CC-BY-NC-ND-4.0`), to the extent protected by applicable copyright law. Copyright © 2026 Bishmer J. Sekaran. See [LICENSE-ASSETS.md](LICENSE-ASSETS.md). The artwork is not GPL-covered software.

Commercial use of the GPL-covered software, including advertising-supported hosting, is permitted subject to GPLv2. To use the bundled artwork commercially, obtain separate permission from its rights holder or replace it with independently licensed artwork. The official rights holder may operate and separately license the original artwork commercially. These restrictions concern protected artwork, not the underlying game rules or the software license. The project includes AI-assisted code and AI-generated illustrations; no copyright is asserted where none subsists.

## 11. Supplying your own role-card artwork

You may use an entirely different visual theme without editing the game logic. Supply one independently created or appropriately licensed image for every role below. Do not distribute edited versions of the original cards under their NoDerivatives license without separate permission.

### Image specification

| Property | Specification |
| --- | --- |
| Format | Genuine PNG files (the server serves `image/png`) |
| Reference dimensions | 600 × 840 pixels, portrait |
| Aspect ratio | 5:7 (recommended for consistent display) |
| Color | RGB/sRGB recommended; existing cards are 8-bit RGB |
| Text | Role name clearly legible at mobile size; no ability descriptions needed, as the UI supplies them |
| Composition | Keep important text and imagery away from edges; optimize for small screens and rapid cinematic loading |
| File names | Exact, lowercase, case-sensitive names below |
| Location | `engine/private/cards/` in the source checkout |

Dimensions and color conventions are design recommendations, not hard-coded image validation requirements. A consistent 5:7 deck at the reference resolution is the simplest replacement. Use modest file sizes to reduce loading delays, particularly in the timed winner montage.

### Required files (14)

| File | Role | True faction | Suggested name banner |
| --- | --- | --- | --- |
| `townie.png` | Townie | Town | Blue |
| `bulletproof_townie.png` | Bulletproof Townie | Town | Blue |
| `doctor.png` | Doctor | Town | Blue |
| `cop.png` | Cop | Town | Blue |
| `town_jailkeep.png` | Town Jailkeep | Town | Blue |
| `town_tracker.png` | Town Tracker | Town | Blue |
| `miller.png` | Miller | Town | Blue (red-toned illustration optional) |
| `vengeful_townie.png` | Vengeful Townie | Town | Blue |
| `dayvig.png` | Dayvig | Town | Blue |
| `mafia_goon.png` | Mafia Goon | Mafia | Red |
| `godfather.png` | Godfather | Mafia | Red (blue-toned illustration optional) |
| `mafia_roleblocker.png` | Mafia Roleblocker | Mafia | Red |
| `serial_killer.png` | Serial Killer | Independent | Purple |
| `observer.png` | Observer | Observer | Silver/grey |

The suggested colors are visual conventions only. The Miller is Town despite a misleading investigation result; the Godfather is Mafia despite a misleading investigation result. Do not use artwork that misstates the actual faction. The UI and registry control the actual rules and investigation results.

### Replacement and deployment

1. Create or acquire all 14 replacement images with rights appropriate for your intended use (including commercial hosting and redistribution where applicable).
2. Replace the files in `engine/private/cards/` using the exact names above. No registry or JavaScript changes are needed for a like-for-like replacement.
3. Update the artwork copyright/attribution notices in your fork to reflect the replacement assets and their licenses. Retain GPL notices for the software and notices for any original assets you still distribute.
4. Check the files before deployment, for example with `file engine/private/cards/*.png`. Verify all 14 are valid PNGs and visually inspect them at phone size.
5. Run the normal test suite and installer from the modified checkout. For an existing production instance, follow the Updates section below.
6. Verify the role briefing, private role panel, death reveals, victory montage and final role gallery using authorized test sessions.

**Security:** Never move the cards into the public frontend directory, publish them through an Apache Alias, or substitute public role-specific image URLs in the client. The server intentionally authorizes card requests by session and reveal state. The same private files are used for briefing, gameplay and cinematic reveals. Including the artwork in the repository does not disclose live player assignments.


## 12. Updates

Obtain the latest complete release or update your repository checkout. If you use replacement artwork, preserve your custom deck and its licensing notices in the source tree before installing.

Close all active lobbies before updating. From the updated source directory, run the same installer used for initial installation:

```bash
sudo bash install.sh https://YOUR-DOMAIN
```

If you use a custom port, supply the same `MAFIA_PORT` setting as during installation. The installer stages and tests the application, backs up the existing service and SQLite data, replaces the application and verifies the local and public HTTP/WebSocket endpoints. It attempts rollback if deployment verification fails. Backups under `/root/mafia-v09-backup-*` are not automatically pruned.

Reload the game page and verify the displayed build version. Content-addressed JavaScript and CSS URLs automatically invalidate outdated frontend assets.
