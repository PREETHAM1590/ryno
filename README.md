# Bhejo

A landing page for a goods-delivery service in Bengaluru: a 3D fleet you can turn around and open up, a list of services, and a fare estimator that measures the real road distance between a pickup and a drop.

Built with Vite, vanilla JavaScript and Three.js. No framework.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

## What is on the page

- **Fleet.** A bike, a three-wheeler, a mini truck and a 14 ft truck, modelled in code (`src/scene/vehicles/`). Scrolling turns the line-up into a showroom for one vehicle: drag to turn it, open the load bay, unload it, switch the headlights on, repaint it.
- **Fare estimator.** Type a pickup and a drop, or use the location button to capture where you are. The route is drawn on an OpenStreetMap map and its length sets the fare. A load slider picks the smallest vehicle that carries the weight, and the picture of the vehicle changes with it.
- **Services, how it works, footer.** Static content.

`?sheet=truck` (or `bike`, `trike`, `mini`) shows a four-view contact sheet of one vehicle, for checking the models.

## Where things live

| File | Holds |
| --- | --- |
| `src/brand.js` | Name, domain, city and accent colour. The 3D liveries read it too. |
| `src/data.js` | Vehicle copy, capacities, paints and the tariff. |
| `src/trip.js` | Place search, reverse lookup, routing and the map. |
| `src/main.js` | Page behaviour: controls, fare, scroll transitions. |
| `src/scene/` | The Three.js stage, shared parts (`kit.js`) and one file per vehicle. |
| `src/styles.css` | All styles. Colour and type tokens are at the top. |

Icons are [Phosphor](https://phosphoricons.com), inlined at build time by a small plugin in `vite.config.js`: write `<i data-icon="truck"></i>` in `index.html`.

## Before this goes live

The following is placeholder content and needs replacing or confirming:

- **The name "Bhejo"**, its domain and the `hello@bhejo.in` address.
- **Fares** in `src/data.js`. They are sample numbers, not a rate card.
- **Service claims**: cities covered, live tracking, goods cover, GST invoices, payment methods.
- **Booking.** "Book this trip" opens an email with the trip filled in. It is not connected to a booking system.
- **Map services.** `src/trip.js` calls the public demo servers of [Photon](https://photon.komoot.io) (search), [OSRM](https://project-osrm.org) (routing) and the OpenStreetMap tile server. They are free, shared and rate-limited, and not meant for production traffic. Host your own or use a paid provider, and change the three URLs at the top of the file. Keep the OpenStreetMap attribution on the map.
