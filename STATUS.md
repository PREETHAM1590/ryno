# Status

Branch `bhejo-redesign`. Last updated 5 December 2026.

## Completed

- **Landing page redesign** as Bhejo: one typeface, one accent, Phosphor icons, scroll-driven hero that turns into a vehicle showroom. Committed earlier as `2230c70`.
- **Fare estimator**: pickup and drop search, "use my location", road routing and a map, distance and fare breakdown, booking email.
- **Night mode**: sun/moon switch in the nav, follows the system setting on first visit and remembers the choice. The 3D scene switches to moonlight with a street lamp, headlamps come on and throw light on the road, the map tiles are dimmed.
- **Fare card is live 3D** ("Know the fare before you book"): the still picture is replaced by the vehicle itself. Drag or arrow keys turn it. Moving the load slider adds and removes boxes on the vehicle, and crossing a range swaps the vehicle.
- **Loading helper figure**: switching on "Add a loading helper" walks a man carrying a box up to the tailgate.
- **Loading game in the showroom**: the "Loaded" button is replaced by "Load it yourself". The cargo is set out on the ground, each tap on a box puts it aboard, with a count, a progress bar, a timer, "Load the next box" and "Load the rest for me" for keyboard and screen-reader use (Space or Enter also loads the next box).
- **Hairline figures** on the three "How it works" steps (`src/figures.js`, `src/figures/`): line drawings that answer the pointer.
- **Tooling the owner asked for**: `@astryxdesign/core`, `@stylexjs/stylex`, `@astryxdesign/theme-neutral`, `@astryxdesign/cli` installed; `npx astryx init` run (`AGENTS.md`, `GEMINI.md`); Hallmark skill added globally; Hairline skill added to the repo (`.agents/skills`).
- **Model contact sheet** for development: `/sheet.html?sheet=mini` (also `bike`, `trike`, `truck`, `helper`; options are listed in `sheet.html`).

Checked in a desktop browser: slider to box count, vehicle swap, helper figure, the loading game by button and by click, night mode in the showroom. `vite build` passes.

## In progress when this was written

- **More realistic vehicle models** (`src/scene/vehicles/`). The mini truck and 14 ft truck (`parts-four.js`) and the bike and three-wheeler (`parts-light.js`) are being rebuilt with curved, lofted bodies and far more detail. The files in this commit build and render, but the work on them was not finished or reviewed. See the notes at the end of this file for whether a later commit closed this out.

## Remaining

- Review all four vehicles on the contact sheet from every angle, with the load bay open, at each cargo count and in each paint. Check cargo never clips the body.
- Loading game: check the ground layout and camera for the 14 ft truck (most boxes), the bike (box is filled from above) and on a phone-sized screen.
- Night mode: check the hero, services, fares, "How it works" and footer sections for contrast, and the Hairline figures in both themes on the real page.
- Phone layout: fare card 3D view, loading-game panel inside the bottom sheet, theme switch in the nav.
- Performance on a low-end phone: the models are heavier now. Measure, and cut detail if the frame rate drops.
- Astryx and StyleX are installed but not used. The page is vanilla JS and CSS, and Astryx is a React component library, so adopting it means rewriting the page in React. Decide whether that is wanted.
- Hallmark was installed but not run as a design review pass over the page.
- Before launch: the Bhejo name, fares, service claims (tracking, insurance, GST invoices) and coverage are placeholders. Booking goes to an email link. Place search, routing and map tiles use free public services that are rate-limited and not meant for production.
