# Server-side role registry

These JSON files, setup pools and related artwork are source code/data for the moderator. At runtime they must stay outside the public web root. The engine emits a restricted, per-session player view; clients cannot enumerate role JSON or card files. Setup variants are selected privately by the engine and are not transmitted to the host or players. A repository reader can of course inspect this directory and learn possible setups, but cannot infer the randomly assigned live setup from the static files.

`server_rules.json` documents shared rules; the executable engine modules are authoritative. See the repository README for operating instructions and the test suite for executable rules.
