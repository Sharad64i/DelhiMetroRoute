# MetroRoute Delhi NCR

MetroRoute is an installable, offline-first web app for comparing metro routes across Delhi NCR. Pick an origin and destination, and it shows three options side by side:

- **Cheapest** — lowest total fare first (then time, then changes)
- **Fastest** — shortest estimated time first (then fare, then changes)
- **Fewest changes** — fewest line changes / ticket transfers first (then fare, then time)

It is designed for the real Delhi NCR situation where a trip can cross different operators and fare systems.

## What it covers

- **Delhi Metro (DMRC)** — all operational lines in the bundled dataset (Red, Yellow, Blue, Green, Violet, Pink, Magenta, Magenta extension, Grey)
- **Airport Express Line**
- **Rapid Metro Gurugram**
- **Noida Metro Aqua Line (NMRC)**
- **Namo Bharat RRTS** (operational corridor in the bundled dataset)

## Key features

- **Works offline.** The route engine, fare tables and station index are bundled into the app. After the first load, route searches run on-device with no network calls.
- **Installable PWA.** Can be installed to the home screen / desktop.
- **Separate-ticket aware.** DMRC, Airport Express, Rapid Metro, Aqua Line and Namo Bharat are treated as separate tickets. The planner shows each ticket, where to exit/buy a new ticket, and the total fare.
- **Interchange realism.** Same-station transfers are modelled; walk interchanges (including the Dhaula Kuan Airport Express FOB and the Sector 52 ↔ Aqua Sector 51 walkway, plus RRTS interchanges) are included with stated walk times.
- **Sunday/holiday fares.** DMRC and Aqua Line fares can differ on Sundays/national holidays. The app auto-selects based on the device date and lets you switch manually.
- **Bilingual station search.** Search by English name, Hindi name, older/common aliases, or station code.
- **No backend, no tracking, no map tiles.**

## Fare / time assumptions

- **Standard adult single-journey fares only.** No smart-card discounts, tourist cards, passes, concessions, or premium RRTS fares.
- **No live trains.** Times are estimates: official in-train run times + a 5-minute average wait per boarding/line change + interchange walk times.
- **Not included in time:** station entry/exit, security checks, ticket queues, crowding, platform walking inside a station, or real-time service disruptions.
- **Walks:** the Dhaula Kuan FOB is modelled as 15 minutes (officially communicated). Other interchange walks are short planner estimates.
- **DMRC fare data note:** a small number of DMRC API fare anomalies for New Delhi / Dwarka Sector 21 / Mayur Vihar Pocket 1 were repaired using adjacent official fares; the build script records the audit in `src/data/network.json`.

Always confirm fares and service status with the operator before travelling.

## Data sources

The bundled dataset was built from official/public operator sources (see `src/data/network.json` metadata for the exact list and effective date):

- Delhi Metro Rail Corporation (DMRC) — fares, station/route information, Airport Express fares, route run times.
- Noida Metro Rail Corporation (NMRC) — Aqua Line fares/timings.
- NCRTC / Namo Bharat — station list, standard fares and journey times.

Dataset effective date is stored in the app and shown in the UI footer.

## Development

Prerequisites: Node.js 22+ and npm.

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
npm run preview
```

The production build is configured for GitHub Pages project hosting at:

```text
https://sharad64i.github.io/DelhiMetroRoute/
```

The Vite base path defaults to `/DelhiMetroRoute/`. To build for a root domain instead:

```bash
# PowerShell
$env:APP_BASE='/'; npm run build

# bash
APP_BASE=/ npm run build
```

## Tests

```bash
npm test
```

The test suite covers fare-table decoding, DMRC/Airport/Rapid/Aqua/RRTS fare rules, routing invariants, same-station and walkway transfers, objective tie-breaks, and station search.

## Regenerate the dataset

The raw source snapshots live in `scripts/sources/`. To rebuild the runtime dataset:

```bash
npm run data:build
```

This runs `python scripts/build_dataset.py` and writes `src/data/network.json`.

## Offline verification

After building, you can run the Playwright-based offline check (uses a local Chrome/Chromium install):

```bash
npm run build
npm run verify:offline
```

Set `CHROME_PATH` if Chrome is not installed in the default Windows location.

## Project structure

```text
scripts/
  build_dataset.py        # Builds src/data/network.json from source snapshots
  generate_icons.mjs      # Generates PWA icons
  verify-offline.mjs      # Preview + Playwright offline smoke test
  sources/                # Source snapshots used by the dataset builder
src/
  data/network.json       # Bundled offline network/fare dataset
  lib/                    # Routing engine, fare tables, search, formatting
  components/             # UI components
  App.tsx                 # Main app UI
  styles.css              # Styles
  main.tsx                # App entry + service worker registration
```

## License

MIT (code). Station/fare data belongs to the respective operators and is used here for route planning.
