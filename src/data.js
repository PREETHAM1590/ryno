// Placeholder tariff and vehicle copy. Replace the fares with the real rate card before launch.
export const INCLUDED_KM = 2;

export const VEHICLES = {
  bike: {
    name: 'Bike',
    kind: 'Two-wheeler with a 45 L box',
    line: 'Documents, food orders and small parcels. It gets through the traffic the others sit in.',
    payload: '20 kg',
    maxKg: 20,
    space: '40 × 40 × 40 cm',
    bayOpen: 'Open the box',
    bayClose: 'Close the box',
    base: 45,
    perKm: 9,
    helper: 0,
  },
  trike: {
    name: '3-wheeler',
    kind: 'Three-wheel cargo carrier',
    line: 'Shop restocks, water jars, a dozen cartons. It turns into lanes a truck has to skip.',
    payload: '500 kg',
    maxKg: 500,
    space: '5.5 × 4.5 ft',
    bayOpen: 'Drop the tailgate',
    bayClose: 'Lift the tailgate',
    base: 180,
    perKm: 16,
    helper: 120,
  },
  mini: {
    name: 'Mini truck',
    kind: 'Ace-class pickup, open body',
    line: 'The everyday choice for furniture, appliances and wholesale runs across town.',
    payload: '750 kg',
    maxKg: 750,
    space: '7 × 4.8 ft',
    bayOpen: 'Drop the tailgate',
    bayClose: 'Lift the tailgate',
    base: 280,
    perKm: 20,
    helper: 150,
  },
  truck: {
    name: '14 ft truck',
    kind: 'Closed-body light truck',
    line: 'A full 1 BHK or a pallet run to the warehouse. The closed body keeps it dry in the rain.',
    payload: '3.5 tonnes',
    maxKg: 3500,
    space: '14 × 6 × 6 ft',
    bayOpen: 'Open the rear doors',
    bayClose: 'Close the rear doors',
    base: 950,
    perKm: 38,
    helper: 250,
  },
};

// Body paint, plus the lettering colour that stays legible on it.
export const PAINTS = [
  { name: 'Ivory', paint: '#f1efe8', ink: '#e03a12' },
  { name: 'Vermilion', paint: '#d8370f', ink: '#fff6ea' },
  { name: 'Haldi', paint: '#f0b000', ink: '#17181a' },
  { name: 'Bottle green', paint: '#1f4a3a', ink: '#f1efe8' },
  { name: 'Graphite', paint: '#2b2d31', ink: '#f1efe8' },
];

export function fare(id, km, helper) {
  const v = VEHICLES[id];
  const distance = Math.round(Math.max(0, km - INCLUDED_KM) * v.perKm);
  const help = helper ? v.helper : 0;
  return { base: v.base, distance, help, total: v.base + distance + help };
}

export const ORDER = ['bike', 'trike', 'mini', 'truck'];

/** The smallest vehicle that carries the load. */
export function vehicleForLoad(kg) {
  return ORDER.find((id) => kg <= VEHICLES[id].maxKg) ?? 'truck';
}

// The load slider gives every vehicle an equal quarter of its travel,
// so a 20 kg parcel and a 3.5 tonne house move both get room on the track.
const BAND = 100 / ORDER.length;
const STEP = [1, 10, 10, 50];

/** Kilograms at a slider position from 0 to 100. */
export function loadAt(pos) {
  const i = Math.min(ORDER.length - 1, Math.floor(pos / BAND));
  const lo = i ? VEHICLES[ORDER[i - 1]].maxKg : 1;
  const hi = VEHICLES[ORDER[i]].maxKg;
  const kg = lo + ((hi - lo) * (pos - i * BAND)) / BAND;
  return Math.max(1, Math.round(kg / STEP[i]) * STEP[i]);
}

/** How full a vehicle is at a given load, from just above 0 to 1. */
export function fillFor(id, kg) {
  const i = ORDER.indexOf(id);
  const lo = i ? VEHICLES[ORDER[i - 1]].maxKg : 0;
  return Math.min(1, Math.max(0.04, (kg - lo) / (VEHICLES[id].maxKg - lo)));
}

/** The middle of a vehicle's stretch of the slider. */
export function posForVehicle(id) {
  return Math.round((ORDER.indexOf(id) + 0.5) * BAND);
}
