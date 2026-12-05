# CLAUDE.md (Fotky)

Guidance for AI coding agents (and humans) working on this repo. Read `docs/SPEC.md` (product and technical source of truth) and `docs/PRIOR_ART.md` before larger changes. Private, machine-local notes go in `CLAUDE.local.md`, which is gitignored.

## Project

Fotky is a self-hosted, strictly read-only viewer for Apple `.photoslibrary` packages. Family members sign in over Tailscale and browse from an iPhone PWA or a desktop browser. An admin registers libraries and decides which user sees which library. Downloads only: no editing, deleting, uploading or public share links.

Look targets:
- **iPhone layout:** the newest iOS Photos app UI (currently iOS 27), not the iCloud web phone layout.
- **Desktop layout:** macOS Sequoia Photos.

## Hard rules

- **Never modify a `.photoslibrary`.** Open `Photos.sqlite` read-only (`mode=ro` / `immutable=1`) or via a temp copy outside the package. Only the library-reader module may touch a library path.
- **Several libraries, each by its own path.** Always pass `dbfile`; never open the system library implicitly. No PhotoKit, pyobjc or photoscript.
- **macOS and Linux (incl. Docker on a NAS) are both primary targets.**
- **No outbound connections at runtime.** The server makes zero outbound requests. The only exceptions need the admin's "Map & place names" consent: the browser fetching OpenStreetMap tiles from `tile.openstreetmap.org`, and the admin-started one-time GeoNames download. No CDNs, web fonts, analytics, telemetry or update checks. Everything is bundled at build time. Set `OSXPHOTOS_NO_VERSION_CHECK=1` and never call osxphotos code that uses the network.
- **Privacy:** never commit real photos, a real library or `Photos.sqlite`, thumbnails of real photos, `app.db` or a filled-in `.env`. Tests use the synthetic fixture only.
- **Access control:** another user's library or asset ids return 404 on every route (thumbs, originals, zip…). An admin sees a library's photos only after assigning it to themselves. The access-control test must stay green.

## Stack

Python 3.12+, FastAPI, Uvicorn, osxphotos (read-only), SQLite `app.db` outside every library. Web: TypeScript, Vite, React, TanStack Virtual, MapLibre GL JS. Auth: Argon2id passwords, HttpOnly SameSite=Strict session cookies.

## Conventions

- Python: type hints, `ruff` format + lint, `pytest`. Thin FastAPI routers.
- TypeScript: `strict`, React function components, `system-ui` font, Lucide-style icons, no Apple asset files.
- `.editorconfig` is the whitespace source of truth. Config comes from the environment; update `.env.example` when you add a variable.
- Comments explain non-obvious constraints, not what the code does.
- Don't name files or folders with `token` or `credential` in them (some agent sandboxes can't read those paths); e.g. use `session_auth.py`.
- Contributions are licensed under AGPL-3.0 (see `CONTRIBUTING.md`).

## Run and test

```bash
# Server
python3.12 -m venv .venv && source .venv/bin/activate
pip install -e "./server[dev]"
ruff check . && ruff format --check .
pytest

# Web
cd web && npm install
npm test            # vitest
npm run build       # tsc + vite build
npm run check-urls && npm run check-colours && npm run check-motion

# Local demo with a synthetic library (no real media), serves on 127.0.0.1:8000
.venv/bin/python scripts/dev_demo.py [--reset] [--build] [--port 8123]
cd web && npm run e2e:shots   # Playwright screenshots, not part of CI
```

`pytest` runs with sockets blocked except localhost. CI (`.github/workflows/ci.yml`) runs the server on Ubuntu and macOS, plus web and packaging jobs on Linux.

## Layout

`server/photos_viewer/` Python package · `server/tests/` pytest + synthetic fixture · `web/` Vite app · `deploy/` Docker, compose, launchd · `scripts/` demo and checks · `docs/` spec, prior art, manual Mac checklist.
