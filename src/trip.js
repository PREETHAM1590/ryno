// Pickup and drop search, the road route between them and the map, all on OpenStreetMap data:
// Photon for place search, OSRM for routing, OSM raster tiles drawn by Leaflet.
// These are shared public instances meant for light use. Point them at your own before launch.
const PHOTON = 'https://photon.komoot.io';
const OSRM = 'https://router.project-osrm.org';
export const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';

const CITY = { lat: 12.9716, lon: 77.5946 };
const INDIA = '68.1,6.5,97.4,35.7';

// A public service that stops answering must not leave the app waiting: every call gives up after `ms`.
async function getJson(url, signal, ms = 8000) {
  const limit = AbortSignal.timeout(ms);
  const res = await fetch(url, { signal: signal ? AbortSignal.any([signal, limit]) : limit });
  if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
  return res.json();
}

/** Routing gets a second try, so one dropped request does not leave a straight line on the map. */
async function getRoute(url, signal) {
  try {
    return await getJson(url, signal, 8000);
  } catch (err) {
    if (signal?.aborted) throw err;
    return getJson(url, signal, 10000);
  }
}

function toPlace(feature) {
  const p = feature.properties;
  const [lon, lat] = feature.geometry.coordinates;
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const name = p.name || street || p.district || p.city || 'Unnamed place';
  const unique = (parts) => parts.filter((part, i) => part && part !== name && parts.indexOf(part) === i);
  const area = unique([p.district || p.locality, p.city]);
  return {
    lat,
    lon,
    name,
    detail: unique([p.name ? street : '', ...area, p.state]).join(', '),
    label: [name, ...(area.length ? area : unique([p.state]))].join(', '),
  };
}

/** Place suggestions for a typed query, nearest to the city first. */
export async function searchPlaces(query, signal) {
  const url = `${PHOTON}/api/?q=${encodeURIComponent(query)}&lat=${CITY.lat}&lon=${CITY.lon}&bbox=${INDIA}&limit=8&lang=en`;
  const data = await getJson(url, signal, 5000);
  // The same place is often mapped several times, as a point, an area and a boundary.
  const seen = new Set();
  return data.features.map(toPlace).filter((p) => !seen.has(p.label) && seen.add(p.label));
}

/** The address at a coordinate, or null when nothing is mapped there. */
export async function reversePlace(lat, lon, signal) {
  try {
    const data = await getJson(`${PHOTON}/reverse?lat=${lat}&lon=${lon}&lang=en`, signal, 3000);
    if (data.features.length) return toPlace(data.features[0]);
  } catch (err) {
    if (signal?.aborted) throw err;
  }
  // Photon busy or empty: OpenStreetMap's own lookup, one request for one tap.
  const n = await getJson(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=jsonv2&accept-language=en`, signal, 4000);
  if (!n?.address) return null;
  const a = n.address;
  const name = n.name || [a.house_number, a.road].filter(Boolean).join(' ') || a.suburb || a.neighbourhood || 'Current location';
  const area = [a.suburb || a.neighbourhood, a.city || a.town].filter((x) => x && x !== name);
  return { lat, lon, name, detail: area.join(', '), label: [name, ...area].join(', ') };
}

/** Driving route between two places: kilometres by road and the line to draw. */
export async function roadRoute(from, to, signal) {
  const url = `${OSRM}/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson`;
  const data = await getRoute(url, signal);
  if (data.code !== 'Ok' || !data.routes.length) throw new Error('No road route between these places');
  const route = data.routes[0];
  return {
    km: Math.max(0.1, Math.round(route.distance / 100) / 10),
    line: route.geometry.coordinates.map(([lon, lat]) => [lat, lon]),
  };
}

/** Driving route through several places in order (pickup, stops, drop): total kilometres by road and the line. */
export async function roadRouteThrough(places, signal) {
  const coords = places.map((p) => `${p.lon},${p.lat}`).join(';');
  const data = await getRoute(`${OSRM}/route/v1/driving/${coords}?overview=full&geometries=geojson`, signal);
  if (data.code !== 'Ok' || !data.routes.length) throw new Error('No road route through these places');
  const route = data.routes[0];
  return {
    km: Math.max(0.1, Math.round(route.distance / 100) / 10),
    line: route.geometry.coordinates.map(([lon, lat]) => [lat, lon]),
  };
}

export function directionsUrl(from, to) {
  const route = `${from.lat.toFixed(5)},${from.lon.toFixed(5)};${to.lat.toFixed(5)},${to.lon.toFixed(5)}`;
  return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${encodeURIComponent(route)}`;
}

/** Leaflet is loaded only when the map is about to be seen. */
export async function createMap(el, accent) {
  const [{ default: L }] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]);
  const map = L.map(el, {
    center: [CITY.lat, CITY.lon],
    zoom: 11,
    // The page owns scrolling: no wheel zoom, and one-finger drags scroll the page on touch screens.
    scrollWheelZoom: false,
    dragging: !L.Browser.mobile,
  });
  map.attributionControl.setPrefix(false);
  L.tileLayer(TILES, {
    maxZoom: 19,
    attribution: ATTRIBUTION,
  }).addTo(map);

  const layer = L.layerGroup().addTo(map);
  const pin = (place, kind, title) =>
    L.marker([place.lat, place.lon], {
      icon: L.divIcon({ className: `pin pin--${kind}`, iconSize: [18, 18] }),
      title,
      keyboard: false,
    });

  return {
    show({ from, to, line }) {
      layer.clearLayers();
      if (line) {
        L.polyline(line, { color: '#fff', weight: 9, opacity: 0.9, interactive: false }).addTo(layer);
        L.polyline(line, { color: accent, weight: 5, interactive: false }).addTo(layer);
      }
      if (from) pin(from, 'from', `Pickup: ${from.label}`).addTo(layer);
      if (to) pin(to, 'to', `Drop: ${to.label}`).addTo(layer);

      const points = line ?? [from, to].filter(Boolean).map((p) => [p.lat, p.lon]);
      if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 16 });
      else if (points.length === 1) map.setView(points[0], 14);
    },
    resize: () => map.invalidateSize(),
  };
}
