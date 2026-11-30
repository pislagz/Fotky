# Contributing

Thanks for taking a look. This is a personal and family project, so it moves at the pace of one maintainer and has a fairly narrow scope (a read-only viewer; see the README).

## Before you start

**Open an issue first**, then a pull request. For anything beyond a typo or a small fix, wait for a reply so you don't spend time on something that doesn't fit. Bug reports and ideas are welcome too.

## Hard rules

These are not up for negotiation, and a PR that breaks one will not be merged:

- **Read-only.** The app never writes into, migrates, repairs or opens-for-write a `.photoslibrary`. See "Read-only rules" in the README and `docs/SPEC.md`.
- **Offline.** The server makes no outbound connections. The only external connection allowed is the browser loading OpenStreetMap tiles. No CDNs, fonts, analytics, update checks or telemetry. See `docs/SPEC.md`.
- **No real photos.** Never put a real photo, a real library, a `Photos.sqlite`, `app.db` or a filled-in `.env` in an issue, a PR, a screenshot or a test. Tests and demos use the synthetic fixture.

## Running the checks

```bash
python3.12 -m venv .venv && source .venv/bin/activate
pip install -e "./server[dev]"

# Server (from server/)
pytest
ruff check .
ruff format --check .

# Web (from web/)
npm install
npx vitest run
npx tsc --noEmit
npm run build

# Browser end-to-end and screenshots (optional; needs the demo server running)
.venv/bin/python scripts/dev_demo.py        # in one shell
cd web && npm run e2e:shots                 # in another
```

CI runs the server tests on Linux and macOS and the web checks on Linux. It must be green.

## Pull requests

Keep them small and focused, describe what changed and why, and include screenshots for UI changes (synthetic demo photos only).

## License and sign-off (DCO)

This project is licensed under the [AGPL-3.0](LICENSE). By contributing, you agree that your contribution is licensed under the same terms.

Every commit must be signed off under the [Developer Certificate of Origin 1.1](https://developercertificate.org/). The sign-off certifies that you wrote the change or otherwise have the right to submit it under the project's license. Add it with `git commit -s`, which appends a line like:

```
Signed-off-by: Your Name <you@example.com>
```

Use your real name. Pull requests with unsigned commits cannot be merged.
