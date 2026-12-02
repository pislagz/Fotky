<h1><img src="web/public/icons/android-chrome-512x512.png" alt="Fotky icon" width="64" height="64" align="absmiddle">&nbsp;&nbsp;&nbsp;Fotky</h1>

Fotky is a private, self-hosted, read-only alternative to iCloud Photos for your Apple Photos libraries. It runs on your own machine and looks like Apple's Photos app. It never sends your data to the internet. The only optional web request is the map view loading OpenStreetMap tiles, and only if you tick that option.

![The app on a Mac and an iPhone](docs/images/hero.png)

## What it does

- Runs on your own computer, next to your normal Apple Photos libraries. It gives all your other devices access to them, Apple or not, through a PWA or straight in the browser. Accounts are password-protected, so your family can have their own.
- Looks like Apple Photos, on desktop and on mobile.
- Shows your existing `.photoslibrary` packages (several at once) in a Photos-style grid, with years, months and days.
- Lets you pick who in the family can see which library.
- Opens photos and videos full size, including Live Photos. Downloads originals, one file at a time or a selection.
- Albums, People, places on a map, and search, using what Photos already knows about your pictures.
- Installs on an iPhone's Home Screen like a normal app.
- Reads your libraries strictly read-only. Nothing in them is ever written, moved or deleted.
- No cloud, no account with us, no tracking.

## How it works

![Your computer hosts the app, your own network connects it, and your devices browse the photos](docs/images/how-it-works.png)

## Installation

**[Installation guide: how to set it up and run it →](docs/INSTALL.md)**

---


## Contributing

This is a personal and family project. Please open an issue before a pull request; see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Copyright (C) 2026 Paweł Pisulski.

Licensed under the GNU Affero General Public License v3.0 (AGPL-3.0). See [LICENSE](LICENSE).

Device frames: [devices.css](https://github.com/picturepan2/devices.css) (MIT).
