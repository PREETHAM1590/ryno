import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePhone, showPhone, bookingRef, slotText, whenText, whenProblem, dayValue, bookingMessage, fareLink, readFareLink,
} from './booking.js';

test('a mobile number is read however it was typed', () => {
  for (const typed of ['9876543210', '+91 98765 43210', '+91-98765-43210', '91 9876543210', '098765 43210', ' (98765) 43210 ']) {
    assert.equal(normalizePhone(typed), '9876543210', typed);
  }
  assert.equal(showPhone('9876543210'), '+91 98765 43210');
});

test('numbers that are not Indian mobiles are refused', () => {
  for (const typed of ['', '12345', '5876543210', '+1 415 555 0100', '98765432101', '98765abc10', null]) {
    assert.equal(normalizePhone(typed), null, String(typed));
  }
});

test('booking references are short, readable and avoid look-alike letters', () => {
  let i = 0;
  const steps = [0, 0.1, 0.5, 0.9, 0.99];
  assert.match(bookingRef(() => steps[i++ % steps.length]), /^BHJ-[A-HJ-NP-Z2-9]{5}$/);
  for (let k = 0; k < 200; k++) assert.doesNotMatch(bookingRef(), /[01OI]/);
});

test('pickup windows read like a clock', () => {
  assert.equal(slotText(9), '9–11 am');
  assert.equal(slotText(11), '11 am–1 pm');
  assert.equal(slotText(13), '1–3 pm');
  assert.equal(slotText(19), '7–9 pm');
});

test('the pickup time names today and tomorrow, and catches times already gone', () => {
  const now = new Date(2026, 11, 12, 10, 30); // Saturday 12 Dec, 10:30
  const day = (d) => dayValue(new Date(2026, 11, d));
  assert.equal(whenText({ now: true }, now), 'As soon as possible');
  assert.equal(whenText({ day: day(12), slot: 15 }, now), 'Today, 3–5 pm');
  assert.equal(whenText({ day: day(13), slot: 9 }, now), 'Tomorrow, 9–11 am');
  assert.equal(whenText({ day: day(16), slot: 11 }, now), 'Wed 16 Dec, 11 am–1 pm');
  assert.equal(whenProblem({ day: day(12), slot: 15 }, now), null);
  assert.match(whenProblem({ day: day(12), slot: 9 }, now), /passed/);
  assert.match(whenProblem({ day: day(11), slot: 15 }, now), /gone/);
  assert.match(whenProblem({ day: '', slot: 15 }, now), /Pick a day/);
});

test('the booking message has every fact on its own line, and skips what was left blank', () => {
  const text = bookingMessage({
    ref: 'BHJ-7K2QX', pickup: 'Koramangala', drop: 'Indiranagar', when: 'As soon as possible', vehicle: 'Mini truck',
    moving: '1 fridge and 15 cartons (about 295 kg)', helper: true, km: '6.2', fare: '₹480', name: '', phone: '+91 98765 43210', notes: '',
  });
  assert.match(text, /^Booking request BHJ-7K2QX\n\nPickup: Koramangala\n/);
  assert.match(text, /Moving: 1 fridge and 15 cartons \(about 295 kg\)/);
  assert.match(text, /Loading helper: Yes/);
  assert.match(text, /Estimated fare: ₹480\n\nPhone: \+91 98765 43210$/);
  assert.doesNotMatch(text, /Name:|Notes:|Route:|\n\n\n/);
});

test('a fare link opens the fare card set up the same way', () => {
  const s = {
    vehicle: 'mini', km: 12.345, helper: true,
    from: { lat: 12.93521, lon: 77.62449, label: 'Koramangala 5th Block, Bengaluru & more' },
    to: { lat: 12.97842, lon: 77.64083, label: 'इंदिरानगर, 100 Feet Road' },
    items: { fridge: 1, carton: 15 },
  };
  const link = fareLink('https://bhejo.in/', s);
  assert.match(link, /^https:\/\/bhejo\.in\/\?v=mini&km=12\.3&helper=1&from=/);
  assert.match(link, /items=carton:15,fridge:1#fares$/);
  const back = readFareLink(new URL(link).search);
  assert.equal(back.vehicle, 'mini');
  assert.equal(back.km, 12.3);
  assert.equal(back.helper, true);
  assert.equal(back.from.label, s.from.label);
  assert.equal(back.to.label, s.to.label);
  assert.ok(Math.abs(back.from.lat - s.from.lat) < 1e-5 && Math.abs(back.to.lon - s.to.lon) < 1e-5);
  assert.deepEqual(back.items, { carton: 15, fridge: 1 });
});

test('a broken or tampered link still opens the page, with only what makes sense', () => {
  assert.deepEqual(readFareLink('?v=rocket&km=-4&helper=yes&from=Home&fromAt=999,1&items=gold:3'), {});
  assert.deepEqual(readFareLink(''), {});
  assert.deepEqual(readFareLink('?v=truck&km=80'), { vehicle: 'truck', km: 80 });
});
