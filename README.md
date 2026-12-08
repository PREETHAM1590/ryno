# Bhejo

Goods delivery in Bengaluru, from a bike to a 14 ft truck. This repository holds two front ends that share one brand,
one set of 3D vehicle models and one fare table:

- **The website** (`/`): a landing page with a 3D fleet you can turn and open up, a fare estimator that measures the
  real road distance between two places, and a simulated delivery run.
- **The app** (`/app/`): an installable web app to book a vehicle, follow the trip on a map and keep receipts. On a
  desktop it opens inside a phone frame; on a phone it fills the screen and can be added to the home screen.

Both are plain HTML, CSS and JavaScript built with [Vite](https://vite.dev), with [Three.js](https://threejs.org) for
3D and [Leaflet](https://leafletjs.com) for maps. There is no framework and no back end.

> **Status: prototype.** Fares, sign-in codes, drivers and trip progress are demo data worked out in the browser.
> See [Before going live](#before-going-live).

## Contents

- [Getting started](#getting-started)
- [Features](#features)
- [Project structure](#project-structure)
- [How it works](#how-it-works)
- [Testing](#testing)
- [Browser support](#browser-support)
- [Before going live](#before-going-live)
- [Credits](#credits)

## Getting started

Requires Node.js `^20.19.0` or `>=22.12.0` (the versions Vite 8 supports).

```bash
npm install
npm run dev        # http://localhost:5173 (website) and http://localhost:5173/app/ (app)
```

| Command | Does |
| --- | --- |
| `npm run dev` | Development server with hot reload. |
| `npm run build` | Production build of both entry points into `dist/`. |
| `npm run preview` | Serves `dist/` to check the production build. |
| `npm test` | Unit tests (Node's built-in test runner, no extra dependencies). |
| `npm run icons` | Regenerates the app's home-screen icons in `public/app/`. |

The service worker that makes the app installable and works offline is registered in production builds only, so use
`npm run build && npm run preview` to test installing it.

## Features

### Website

- **3D fleet.** A bike, a three-wheeler, a mini truck and a 14 ft truck, modelled in code. Scrolling turns the line-up
  into a showroom for one vehicle: drag to turn it, open the load bay, load it box by box, switch the headlights on.
- **Fare estimator.** Search a pickup and a drop, or use the current location. The road route is drawn on an
  OpenStreetMap map and its length sets the fare. A load slider picks the smallest vehicle that carries the weight.
- **Delivery run.** A phone showing the route with the vehicle driving along it, with engine and horn sounds.
- **Night mode.** Follows the system setting on the first visit and remembers the visitor's choice. The 3D scene
  switches to moonlight and the map tiles are dimmed.
- **Open the app.** The page is packed into a carton that the app opens on arrival.

### App

| Area | Screens |
| --- | --- |
| Start | Splash, onboarding, sign in with a mobile number and a one-time code, name. |
| Home | Map of the pickup with nearby vehicles, drop search, the live trip, vehicle cards with turning 3D models, packers and movers, book again. |
| Booking | Pickup, up to two stops and the drop with contact details, place search or a pin on the map, vehicle, goods, loading helper, time, checkout. Payment is cash or UPI at the drop. |
| Trips | Ongoing and earlier trips, live tracking with the driver and the vehicle on the road, cancelling, rating, receipts. |
| Account | Profile, saved addresses, business details for receipts, notifications, help, fares and vehicles, each vehicle in 3D, tell a friend. |

The app has light and dark themes, adapts to screens from 320 px wide, and respects the system's reduced-motion
setting.

## Project structure

```text
index.html              Website
app/index.html          App: every screen's markup
sheet.html              Development only: a contact sheet of one vehicle model
public/app/             App manifest, service worker and icons
public/sounds/          Vehicle sounds (see CREDITS.txt)
scripts/                Icon generation and sound cutting
src/
  brand.js              Name, domain, city, accent colour and font. The 3D liveries read it too.
  data.js               Vehicles, capacities and the tariff (placeholder numbers)
  trip.js               Place search, reverse lookup, road routing and map tiles
  booking.js            Booking reference, phone checks, time slots, the booking message
  main.js               Website behaviour
  styles.css            Website styles; colour and type tokens at the top
  scroll.css            Website scroll-driven motion
  flair.css, carton.css Shared by the website and the app
  scene/                Three.js studio, shared parts (kit.js) and one file per vehicle
  app/
    app.js              App shell: splash, sign-in, home, account screens
    ui.js               Router, store access, shared helpers
    book.js             Booking flow and place search
    track.js            Trips, tracking, receipts, notifications
    dispatch.js         Demo driver and trip progress
    store.js            Everything the app keeps on the phone
    map.js, fleet.js    App maps and the demo vehicles driving near the pickup
    offthread*.js       The 3D worker (see below)
    *-engine.js         3D drawing for the home cards and the showroom
    app.css             App styles
```

## How it works

**Routing.** The app picks a screen from the address hash (`#/home`, `#/trip/<ref>`, `#/vehicle/truck`), so Back and
Forward work and any screen can be linked to. Screens and overlays register themselves in `ui.js`.

**Storage.** The app keeps the session, profile, saved places, trips and notifications in `localStorage` under keys that
start with `bhejo-`. `store.js` reads every entry defensively, so a damaged or old entry is skipped or upgraded rather
than breaking the app.

**3D off the main thread.** Building a vehicle model takes 100 to 250 ms. The app does that work in a Web Worker
(`src/app/offthread.worker.js`) with `OffscreenCanvas`, so taps and scrolling never wait for it. The worker:

- draws the vehicle pictures and map sprites once, on the first launch, and the app keeps them;
- draws the turning vehicles on the home cards, which hand their canvases over;
- draws the 3D showroom, which sends it drags and its size.

`worker-env.js` lets the scene code in `src/scene/` run there unchanged. Where a browser cannot draw 3D in a worker,
the same engines run on the page instead, one model at a time in idle moments.

**Maps and places.** `src/trip.js` uses [Photon](https://photon.komoot.io) for place search,
[OSRM](https://project-osrm.org) for road routes and OpenStreetMap tiles drawn by Leaflet.

**Icons.** [Phosphor](https://phosphoricons.com) icons are inlined at build time by a small plugin in
`vite.config.js`: write `<i data-icon="truck"></i>` (optionally `data-weight="fill"`) in the HTML. In JavaScript,
import the SVG with `?raw`.

**Model sheet.** `/sheet.html?sheet=truck` (or `bike`, `trike`, `mini`, `helper`) renders one model from four sides
for checking it. Options such as `&bay=1`, `&lights=1` and `&night=1` are listed at the top of `sheet.html`.

## Testing

```bash
npm test
```

The tests cover the logic that has no DOM: loading cargo and the delivery run's drive-off (`src/scene/logic.js`),
booking (`src/booking.js`), and in the app the store, sign-in codes, trip progress, the demo fleet and the map
sprites' headings. Screens are checked by hand in the browser.

## Browser support

Current Chrome, Edge, Safari and Firefox on desktop and mobile. The 3D needs WebGL; without it the vehicles show as
still pictures. Drawing 3D in a worker needs `OffscreenCanvas` with WebGL (Chrome 69+, Firefox 105+, Safari 17+);
older browsers draw it on the page.

## Before going live

The following are placeholders and need replacing or confirming:

- **Brand.** The name "Bhejo", its domain and the `hello@` address (`src/brand.js`).
- **Fares** in `src/data.js`. They are sample numbers, not a rate card.
- **Service claims.** Cities covered, tracking, goods cover, GST invoices and payment methods.
- **Sign-in.** No SMS is sent. The app makes the one-time code itself and shows it on screen, marked as a demo.
  Send and check the code on a server instead (`src/app/auth.js`).
- **Bookings and drivers.** A booking is saved on the phone and sent as an email (or a WhatsApp message if a
  number is set in `src/brand.js`). The driver and the trip's progress are a demo worked out from the clock
  (`src/app/dispatch.js`). Connect both to a dispatch system.
- **Payment.** The checkout records cash or UPI at the drop. No payment is taken in the app.
- **Map services.** Photon, OSRM and the OpenStreetMap tile server are free, shared and rate-limited public services,
  not meant for production traffic. Host your own or use a paid provider, and change the three URLs at the top of
  `src/trip.js`. Keep the OpenStreetMap attribution on every map.
- **App store links** in `src/brand.js`. Until they are set, Google Play opens the web app.

## Credits

- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
- Icons: [Phosphor](https://phosphoricons.com) (MIT).
- Typeface: [Archivo](https://fonts.google.com/specimen/Archivo) via Fontsource (SIL Open Font License).
- Vehicle sounds: recordings from Wikimedia Commons, cut and mixed by `scripts/cut-sounds.mjs`. Authors and licences
  are listed in `public/sounds/CREDITS.txt`.
