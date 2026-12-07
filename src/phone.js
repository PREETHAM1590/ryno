// The receiver's phone during a delivery run: a map with the route and the truck moving along it.
// The map can be zoomed with the buttons, the wheel or a pinch. Zoomed in, it keeps the truck in view
// unless the map was just dragged.
import motorcycle from '@phosphor-icons/core/assets/fill/motorcycle-fill.svg?raw';
import moped from '@phosphor-icons/core/assets/fill/moped-fill.svg?raw';
import van from '@phosphor-icons/core/assets/fill/van-fill.svg?raw';
import truckIcon from '@phosphor-icons/core/assets/fill/truck-fill.svg?raw';
import { pointAlong } from './scene/logic.js';
import { TILES, ATTRIBUTION } from './trip.js';

// The marker on the map is the vehicle itself, not a dot.
const ICON = { bike: motorcycle, trike: moped, mini: van, truck: truckIcon };
// Marker size in px for the 3D picture, so a bike reads smaller than a 14 ft truck.
const SIZE = { bike: 40, trike: 50, mini: 56, truck: 72 };

// Used until a pickup and drop have been routed in the fare card: Koramangala to Indiranagar.
export const SAMPLE = [
  [12.9352, 77.6245],
  [12.9416, 77.6253],
  [12.9479, 77.6301],
  [12.9512, 77.6339],
  [12.9591, 77.6406],
  [12.9664, 77.6412],
  [12.9719, 77.6412],
];

export async function createPhoneMap(el, accent, { onTap } = {}) {
  const [{ default: L }] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]);
  const map = L.map(el, { zoomControl: true, scrollWheelZoom: true, attributionControl: true });
  map.attributionControl.setPrefix(false).setPosition('topright');
  L.tileLayer(TILES, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map);

  const layer = L.layerGroup().addTo(map);
  // The 3D vehicle from above when the scene could draw it, sized to the vehicle; the flat icon otherwise.
  const marker = (id, picture) => {
    if (!picture) return L.divIcon({ className: 'phone__truck', html: `<span>${ICON[id] ?? ICON.mini}</span>`, iconSize: [32, 32] });
    const size = SIZE[id] ?? SIZE.mini;
    return L.divIcon({ className: 'phone__vehicle3d', html: `<img src="${picture}" alt="" width="${size}" height="${size}" />`, iconSize: [size, size] });
  };
  const truck = L.marker(SAMPLE[0], { icon: marker('mini'), keyboard: false, interactive: false, zIndexOffset: 1000 });
  // Turns the vehicle to face along the route at this point. The picture has its front at the top.
  const face = (progress) => {
    const img = truck.getElement()?.querySelector('img');
    if (!img) return;
    const a = pointAlong(line, Math.max(0, progress - 0.01));
    const b = pointAlong(line, Math.min(1, progress + 0.01));
    const east = (b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180);
    const north = b[0] - a[0];
    if (east || north) img.style.transform = `rotate(${(Math.atan2(east, north) * 180) / Math.PI}deg)`;
  };
  const pin = (at, kind) => L.marker(at, { icon: L.divIcon({ className: `pin pin--${kind}`, iconSize: [18, 18] }), keyboard: false, interactive: false });

  let line = SAMPLE;
  let fitZoom = 13;
  let heldUntil = 0;
  map.on('dragstart', () => { heldUntil = Date.now() + 4000; });
  // Leaflet sends click only for a tap, not at the end of a drag.
  map.on('click', () => onTap?.());

  return {
    /** Draws the route, or the sample one when none was given, with this vehicle on it. Returns true for the sample. */
    show(routed, vehicle, picture) {
      truck.setIcon(marker(vehicle, picture));
      line = routed && routed.length > 1 ? routed : SAMPLE;
      layer.clearLayers();
      L.polyline(line, { color: '#fff', weight: 7, opacity: 0.9, interactive: false }).addTo(layer);
      L.polyline(line, { color: accent, weight: 4, interactive: false }).addTo(layer);
      pin(line[0], 'from').addTo(layer);
      pin(line[line.length - 1], 'to').addTo(layer);
      truck.setLatLng(line[0]).addTo(layer);
      map.invalidateSize();
      map.fitBounds(L.latLngBounds(line), { padding: [28, 28], maxZoom: 16, animate: false });
      fitZoom = map.getZoom();
      return line === SAMPLE;
    },
    /** Puts the truck a share of the way along the route. */
    move(progress) {
      const at = pointAlong(line, progress);
      truck.setLatLng(at);
      face(progress);
      if (map.getZoom() > fitZoom && Date.now() > heldUntil) map.panTo(at, { animate: false });
    },
    resize: () => map.invalidateSize(),
  };
}
