// The app's maps: the pickup, any stops and the drop, the road line between them, and the driver moving on it.
// Leaflet is loaded the first time a map is needed. OpenStreetMap tiles, as on the website.
import { TILES, ATTRIBUTION } from '../trip.js';
import truckSvg from '@phosphor-icons/core/assets/fill/truck-fill.svg?raw';

const CITY = [12.9716, 77.5946];
const TRUCK = truckSvg.replace('<svg ', '<svg aria-hidden="true" ');

/**
 * A map in `el`. `draggable` lets one finger move it: on for full-screen maps, off where the page scrolls past it.
 * Returns show(), setDriver(), fit() and resize().
 */
export async function createAppMap(el, accent, { draggable = false } = {}) {
  const [{ default: L }] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]);
  const map = L.map(el, { center: CITY, zoom: 11, zoomControl: false, scrollWheelZoom: draggable, dragging: draggable || !L.Browser.mobile });
  map.attributionControl.setPrefix(false);
  L.tileLayer(TILES, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map);

  const layer = L.layerGroup().addTo(map);
  let driver = null;
  let pulse = null;
  let pulseKey = '';
  let driverPicture = null;
  let bounds = null;

  const pin = (pt, i) => {
    const kind = pt.kind ?? 'stop';
    const html = kind === 'stop' ? `<span>${i}</span>` : '';
    return L.marker([pt.lat, pt.lon], {
      icon: L.divIcon({ className: `pin pin--${kind}`, html, iconSize: kind === 'stop' ? [22, 22] : [18, 18] }),
      title: pt.title ?? '',
      keyboard: false,
      zIndexOffset: kind === 'drop' ? 200 : 100,
    });
  };

  const api = {
    /** points: [{ lat, lon, kind: 'pickup' | 'stop' | 'drop', title }]; line: the trip; approach: the driver's way to the pickup. */
    show({ points = [], line = null, approach = null, fit = true }) {
      layer.clearLayers();
      if (approach?.length > 1) L.polyline(approach, { color: '#7a7e85', weight: 4, dashArray: '2 8', lineCap: 'round', interactive: false }).addTo(layer);
      if (line?.length > 1) {
        L.polyline(line, { color: '#fff', weight: 9, opacity: 0.9, interactive: false }).addTo(layer);
        L.polyline(line, { color: accent, weight: 5, interactive: false }).addTo(layer);
      }
      let stop = 0;
      for (const pt of points) pin(pt, pt.kind === 'stop' ? ++stop : 0).addTo(layer);
      const all = [...(line ?? []), ...(approach ?? []), ...points.map((p) => [p.lat, p.lon])];
      bounds = all.length > 1 ? L.latLngBounds(all) : null;
      if (fit) api.fit(all.length === 1 ? all[0] : null);
    },
    fit(single = null) {
      if (bounds) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
      else if (single) map.setView(single, 14);
    },
    /**
     * Moves the driver's marker to [lat, lon], or removes it with null. With `picture` (the vehicle seen from
     * above, front at the top) the marker is the 3D vehicle turned to `heading` degrees; else a plain truck icon.
     */
    setDriver(at, { picture = null, heading = 0, size = 56 } = {}) {
      if (!at) {
        driver?.remove();
        driver = null;
        driverPicture = null;
        return;
      }
      if (!driver || driverPicture !== picture) {
        driver?.remove();
        driverPicture = picture;
        const icon = picture
          ? L.divIcon({ className: 'drivermark3d', html: `<img src="${picture}" alt="" width="${size}" height="${size}" />`, iconSize: [size, size] })
          : L.divIcon({ className: 'drivermark', html: TRUCK, iconSize: [36, 36] });
        driver = L.marker(at, { icon, keyboard: false, interactive: false, zIndexOffset: 500 }).addTo(map);
      } else driver.setLatLng(at);
      const img = picture && driver.getElement()?.querySelector('img');
      if (img) img.style.transform = `rotate(${heading}deg)`;
    },
    /** A widening ring at a place while a driver is being found, or none with null. */
    setPulse(at) {
      const key = at ? at.join(',') : '';
      if (key === pulseKey) return;
      pulseKey = key;
      pulse?.remove();
      pulse = at ? L.marker(at, { icon: L.divIcon({ className: 'pulse', iconSize: [120, 120] }), keyboard: false, interactive: false }).addTo(map) : null;
    },
    /** Centres the map on [lat, lon] without moving any pins. */
    view(at, zoom = 15) {
      map.setView(at, zoom, { animate: false });
    },
    follow(at) {
      if (at && !map.getBounds().pad(-0.2).contains(at)) map.panTo(at, { animate: true });
    },
    resize: () => map.invalidateSize(),
  };
  return api;
}
