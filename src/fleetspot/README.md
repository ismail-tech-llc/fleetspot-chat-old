# FleetSpot's changes

This repository is a copy of [Telegram Web A](https://github.com/Ajaxy/telegram-tt) that FleetSpot shows inside its own page. It is **not an official Telegram app**. It uses the Telegram API, and it is licensed GPL-3.0-or-later like the original.

Chats and the Telegram login stay in the person's browser. FleetSpot's servers never receive them.

## What is different

- `src/fleetspot/`: asks FleetSpot who is signed in before any Telegram code loads, and erases a login that belongs to another sign-in.
- `erase.html`: opened by FleetSpot at sign-out to erase the login.
- `index.html`, `vite.config.ts`: start through the gate, and build the erase page.
- `src/util/websync.ts`: off. It reports a sign-in to Telegram's own website.
- Icons and logo.
- `server/`, `Dockerfile`, `.github/workflows/image.yml`: serve the app, and let only the site in `FLEETSPOT_ORIGIN` show it.

`public/fleetspot.json` names the FleetSpot address for development. The server replaces it.

## Taking in Telegram's updates

Once a month, and at once for a security fix:

1. `git fetch upstream && git merge upstream/master`
2. `npm ci && npm run check:ts && npm run test:fleetspot`
3. Check by hand that a second FleetSpot sign-in in the same browser gets the Telegram sign-in screen.
