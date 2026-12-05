# Haulway

A 3D logistics landing page. A convoy of four procedurally modelled electric vehicles
(scooter, three-wheeler, cargo van and box truck) drives through a dusk cityscape behind
the page, and the camera cuts to a new shot for each section as you scroll.

## Sections

- **Hero** introduces the service.
- **Services** lists what the network moves.
- **Fleet** lets you pick a vehicle; the camera flies to it and the specs update.
- **Performance** shows the KPIs: deliveries completed, on-time delivery rate, average
  delivery time and fleet utilisation, switchable between 7 days, 30 days and 12 months.
- **How it works** and an **instant fare** estimator close the page.

All figures and fares are sample data in `src/data.js`.

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # static output in dist/
```

## Stack

Vite, three.js and plain HTML/CSS/JS. No model files are downloaded: the vehicles, road
and skyline are built in code under `src/scene/`.

| File | What it holds |
| --- | --- |
| `src/scene/vehicles.js` | The four vehicle models |
| `src/scene/environment.js` | Sky, road, street lamps, container yards, skyline |
| `src/scene/index.js` | Renderer, lighting, convoy animation, per-section camera shots |
| `src/scene/kit.js` | Shared materials, geometry helpers and livery textures |
| `src/main.js` | Page behaviour: fleet tabs, KPI dashboard, fare estimator |
