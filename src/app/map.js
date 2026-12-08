// The app's maps: the pickup, any stops and the drop, the road line between them, and the vehicles on it.
// Vehicles are 3D sprites: the model drawn from 16 headings, so each shows the frame for the way it drives and
// turns corners in 3D. A map can also tilt into a 3D drive view that follows the vehicle.
// Leaflet is loaded the first time a map is needed. OpenStreetMap tiles, as on the website.
import { TILES, ATTRIBUTION } from '../trip.js';
import { roamerAt } from './fleet.js';
import { spriteHtml, setSpriteHeading } from './renders.js';
import truckSvg from '@phosphor-icons/core/assets/fill/truck-fill.svg?raw';

const CITY = [12.9716, 77.5946];
const TRUCK = truckSvg.replace('<svg ', '<svg aria-hidden="true" ');

/**
 * A map in `el`. `draggable` lets one finger move it: on for full-screen maps, off where the page scrolls past it.
 */
export async function createAppMap(el, accent, { draggable = false } = {}) {
  const [{ default: L }] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]);
  const map = L.map(el, { center: CITY, zoom: 11, zoomControl: false, scrollWheelZoom: draggable, dragging: draggable || !L.Browser.mobile });
  map.attributionControl.setPrefix(false);
  L.tileLayer(TILES, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map);
  const canDrag = map.dragging.enabled();

  const layer = L.layerGroup().addTo(map);
  let driver = null;
  let driverKey = null;
  let pulse = null;
  let pulseKey = '';
  let bounds = null;
  let tilted = false;

  // Lines that change every second (the trip as it moves), above the route and below the pins.
  const live = {};
  // Their own pane, above the route (400) and below the pins (600), however often the route is redrawn.
  map.createPane('live').style.zIndex = 450;
  function liveLine(key, latlngs, style) {
    if (!latlngs || latlngs.length < 2) {
      live[key]?.remove();
      delete live[key];
      return;
    }
    if (live[key]) live[key].setLatLngs(latlngs);
    else live[key] = L.polyline(latlngs, { ...style, pane: 'live', lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(map);
  }

  /** A vehicle marker: its 3D sprite when there is one, the top view turned by CSS, else a plain icon. */
  // Boxes that hop in (loading) or out (unloading) beside the driver's vehicle; shown by a class (app.css).
  const HOP = '<span class="cargohop" aria-hidden="true"><i></i><i></i><i></i></span>';
  function vehicleIcon({ sprite = null, picture = null, size = 56, hop = false }, cls) {
    if (sprite) return L.divIcon({ className: `${cls} vehicle3d`, html: spriteHtml(sprite, size) + (hop ? HOP : ''), iconSize: [size, size] });
    if (picture) return L.divIcon({ className: cls, html: `<img src="${picture}" alt="" width="${size}" height="${size}" />`, iconSize: [size, size] });
    return L.divIcon({ className: 'drivermark', html: TRUCK, iconSize: [36, 36] });
  }
  function turn(marker, heading) {
    const el2 = marker.getElement();
    if (!el2) return;
    if (el2.classList.contains('vehicle3d')) setSpriteHeading(el2, heading);
    else {
      const img = el2.querySelector('img');
      if (img) img.style.transform = `rotate(${heading.toFixed(1)}deg)`;
    }
  }

  /**
   * Tilted, the vehicle sits low in the window with the road ahead above it: the map element is 2 windows tall
   * from 0.75 above the window's top (app.css), so the vehicle at 0.65 of the window is 0.2 of the element below
   * its middle. Tilting turns the plane about that same point.
   */
  function frameTilted(at, zoom) {
    map.setView(at, zoom, { animate: false });
    map.panBy([0, -Math.round(el.clientHeight * 0.2)], { animate: false });
  }

  let roamers = [];
  let roamFrame = 0;
  let roamLast = 0;
  const roamStart = performance.now();
  // About 20 moves a second: smooth at map scale, and light on a phone.
  function roamStep(now) {
    roamFrame = 0;
    if (!roamers.length) return;
    roamFrame = requestAnimationFrame(roamStep);
    if (now - roamLast < 50 || document.hidden || !el.offsetParent) return;
    roamLast = now;
    const seconds = (now - roamStart) / 1000;
    for (const r of roamers) {
      const { at, heading } = roamerAt(r.line, r.km, r.offset, r.speed, seconds);
      r.marker.setLatLng(at);
      turn(r.marker, heading);
    }
  }

  const pin = (pt, i) => {
    const kind = pt.kind ?? 'stop';
    const html = kind === 'stop' ? `<span>${i}</span>` : kind === 'drop' ? '<span class="needle"><span class="needle__head"></span><span class="needle__stem"></span></span>' : '';
    // The drop stands on its point like the pin on the map screens; the pickup and stops sit centred.
    const size = kind === 'stop' ? [22, 22] : kind === 'drop' ? [30, 44] : [20, 20];
    const anchor = kind === 'drop' ? [15, 44] : [size[0] / 2, size[1] / 2];
    return L.marker([pt.lat, pt.lon], {
      icon: L.divIcon({ className: `pin pin--${kind}`, html, iconSize: size, iconAnchor: anchor }),
      title: pt.title ?? '',
      keyboard: false,
      zIndexOffset: kind === 'drop' ? 200 : 100,
    });
  };

  const api = {
    /** points: [{ lat, lon, kind: 'pickup' | 'stop' | 'drop', title }]; line: the trip; approach: the driver's way to the pickup. */
    show({ points = [], line = null, approach = null, fit = true, extra = null }) {
      layer.clearLayers();
      if (approach?.length > 1) L.polyline(approach, { color: '#7a7e85', weight: 4, dashArray: '2 8', lineCap: 'round', interactive: false }).addTo(layer);
      if (line?.length > 1) {
        L.polyline(line, { color: '#fff', weight: 9, opacity: 0.9, interactive: false }).addTo(layer);
        L.polyline(line, { color: accent, weight: 5, interactive: false }).addTo(layer);
      }
      let stop = 0;
      for (const pt of points) pin(pt, pt.kind === 'stop' ? ++stop : 0).addTo(layer);
      const all = [...(line ?? []), ...(approach ?? []), ...(extra ?? []), ...points.map((p) => [p.lat, p.lon])];
      bounds = all.length > 1 ? L.latLngBounds(all) : null;
      if (fit && !tilted) api.fit(all.length === 1 ? all[0] : null);
    },
    /** Frames these [lat, lon] points, leaving room for the vehicle marker at the edges. */
    fitTo(latlngs) {
      if (tilted) return;
      if (latlngs?.length > 1) map.fitBounds(L.latLngBounds(latlngs), { padding: [56, 56], maxZoom: 16 });
      else if (latlngs?.length === 1) map.setView(latlngs[0], 15);
    },
    fit(single = null) {
      if (bounds) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
      else if (single) map.setView(single, 14);
    },
    /**
     * Moves the driver's vehicle to [lat, lon] facing `heading` degrees, or removes it with null.
     * `sprite` is its 16-heading 3D sheet; `picture` the top view, used when there is no sheet.
     */
    /** busy: 'loading' or 'unloading' shows boxes hopping into or out of the vehicle. */
    setDriver(at, { sprite = null, picture = null, heading = 0, size = 56, busy = null } = {}) {
      if (!at) {
        driver?.remove();
        driver = null;
        driverKey = null;
        return;
      }
      const key = `${sprite ?? picture ?? ''}:${size}`;
      if (!driver || driverKey !== key) {
        driver?.remove();
        driverKey = key;
        driver = L.marker(at, { icon: vehicleIcon({ sprite, picture, size, hop: true }, 'drivermark3d'), keyboard: false, interactive: false, zIndexOffset: 500 }).addTo(map);
      } else driver.setLatLng(at);
      turn(driver, heading);
      const dEl = driver.getElement();
      dEl?.classList.toggle('is-loading', busy === 'loading');
      dEl?.classList.toggle('is-unloading', busy === 'unloading');
      if (tilted) frameTilted(at, map.getZoom());
    },
    /** A widening ring at a place while a driver is being found, or none with null. */
    setPulse(at) {
      const key = at ? at.join(',') : '';
      if (key === pulseKey) return;
      pulseKey = key;
      pulse?.remove();
      pulse = at ? L.marker(at, { icon: L.divIcon({ className: 'pulse', iconSize: [120, 120] }), keyboard: false, interactive: false }).addTo(map) : null;
    },
    /**
     * Vehicles driving round loops of road: [{ line, km, offset, speed, sprite, picture, size }], or null for none.
     * Moves only while the map is on screen.
     */
    roam(list) {
      for (const r of roamers) r.marker.remove();
      roamers = (list ?? []).map((r) => {
        const marker = L.marker(r.line[0], { icon: vehicleIcon(r, 'roamer'), keyboard: false, interactive: false, zIndexOffset: 300 }).addTo(map);
        return { ...r, marker };
      });
      if (roamers.length && !roamFrame) roamFrame = requestAnimationFrame(roamStep);
    },
    /**
     * The route as the trip moves, redrawn every second without touching the pins:
     * `toPickup`, the road still ahead of the driver to the pickup (a dark line that shortens as they come);
     * `driven`, the part of the trip already behind the vehicle (greyed over the route). null clears either.
     */
    progress({ toPickup = null, driven = null } = {}) {
      liveLine('toPickupCase', toPickup, { color: '#fff', weight: 8, opacity: 0.85 });
      liveLine('toPickup', toPickup, { color: '#2b2d31', weight: 4.5 });
      liveLine('driven', driven, { color: '#8a8d93', weight: 5.5, opacity: 0.95 });
    },
    /**
     * The 3D drive view: the map tips back in perspective, close in on `at`, and stays on the vehicle as it
     * moves. Off again with false, back to the flat map. The map does not drag while tilted.
     */
    setTilt(on, at = null) {
      tilted = !!on;
      el.closest('.mapwrap')?.classList.toggle('is-tilted', tilted);
      if (tilted) map.dragging.disable();
      else if (canDrag) map.dragging.enable();
      // Tilted, the map is drawn larger than its window (app.css), so it has more tiles to fetch and the
      // vehicle is framed again on its new size.
      requestAnimationFrame(() => {
        map.invalidateSize({ pan: false });
        if (tilted && at) frameTilted(at, 17);
        else if (!tilted && at) map.setView(at, map.getZoom(), { animate: false });
      });
    },
    isTilted: () => tilted,
    /** Centres the map on [lat, lon] without moving any pins. */
    view(at, zoom = 15) {
      map.setView(at, zoom, { animate: false });
    },
    follow(at) {
      // Only when the vehicle is about to leave the view, so the framed route stays in sight.
      if (tilted) return;
      if (at && !map.getBounds().pad(-0.06).contains(at)) map.panTo(at, { animate: true });
    },
    resize: () => map.invalidateSize(),
    /** Leaflet's own events: dragstart, dragend, zoomstart, moveend … */
    on: (type, fn) => map.on(type, fn),
    zoomIn: () => map.zoomIn(),
    zoomOut: () => map.zoomOut(),
    /** The point at the middle of the map, { lat, lon }. */
    center() {
      const c = map.getCenter();
      return { lat: c.lat, lon: c.lng };
    },
  };
  return api;
}
