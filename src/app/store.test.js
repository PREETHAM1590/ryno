import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, thinLine, etaMinutes, minutesText, isGstin } from './store.js';

const memory = (seed = {}) => {
  const data = { ...seed };
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => (data[k] = String(v)), data };
};
const place = (label, lat = 12.97, lon = 77.59) => ({ label, lat, lon });
const fare = { base: 280, distance: 120, help: 0, total: 400 };
const trip = (ref) => ({ ref, vehicle: 'mini', points: [{ place: place('A') }, { place: place('B') }], km: 8.2, fare, status: 'active' });

test('a new store is empty', () => {
  const s = createStore(memory());
  assert.deepEqual(s.trips(), []);
  assert.deepEqual(s.profile(), { name: '', phone: '', email: '' });
  assert.deepEqual(s.business(), { company: '', gstin: '', address: '' });
  assert.deepEqual(s.addresses(), []);
  assert.deepEqual(s.inbox(), []);
  assert.equal(s.session(), null);
});

test('trips are added newest first, replaced by reference, updated and removed', () => {
  const s = createStore(memory());
  s.addTrip(trip('BHJ-AAAAA'));
  s.addTrip(trip('BHJ-BBBBB'));
  s.addTrip({ ...trip('BHJ-AAAAA'), km: 3 });
  assert.deepEqual(s.trips().map((t) => [t.ref, t.km]), [['BHJ-AAAAA', 3], ['BHJ-BBBBB', 8.2]]);
  s.updateTrip('BHJ-AAAAA', { status: 'cancelled' });
  assert.equal(s.trip('BHJ-AAAAA').status, 'cancelled');
  s.removeTrip('BHJ-AAAAA');
  assert.equal(s.trip('BHJ-AAAAA'), null);
});

test('an older two-place trip is upgraded to points and a fare breakdown', () => {
  const old = { ref: 'BHJ-OLD12', vehicle: 'mini', from: place('A'), to: place('B'), km: 5, fare: 340, status: 'requested' };
  const s = createStore(memory({ 'bhejo-app-trips': JSON.stringify([old]) }));
  const t = s.trip('BHJ-OLD12');
  assert.equal(t.points.length, 2);
  assert.equal(t.points[1].place.label, 'B');
  assert.equal(t.fare.total, 340);
});

test('damaged storage reads as empty and broken trips are skipped', () => {
  assert.deepEqual(createStore(memory({ 'bhejo-app-trips': '{not json' })).trips(), []);
  const mixed = JSON.stringify([trip('BHJ-AAAAA'), { ref: 'BHJ-X' }, null, 'text']);
  assert.deepEqual(createStore(memory({ 'bhejo-app-trips': mixed })).trips().map((t) => t.ref), ['BHJ-AAAAA']);
  assert.deepEqual(createStore(null).trips(), []);
});

test('signing in and out, and the onboarding flag', () => {
  const s = createStore(memory(), () => 5);
  s.signIn('9876543210');
  assert.deepEqual(s.session(), { phone: '9876543210', since: 5 });
  s.signOut();
  assert.equal(s.session(), null);
  s.setOnboarded();
  assert.equal(s.onboarded(), true);
});

test('addresses keep one Home and one Work', () => {
  const s = createStore(memory());
  const home = s.saveAddress({ label: 'Home', place: place('Koramangala') });
  s.saveAddress({ label: 'Work', place: place('Whitefield') });
  s.saveAddress({ label: 'Home', place: place('Jayanagar') });
  const all = s.addresses();
  assert.equal(all.length, 3);
  assert.equal(all.filter((a) => a.label === 'Home').length, 1);
  assert.equal(all.find((a) => a.label === 'Home').place.label, 'Jayanagar');
  assert.equal(all.find((a) => a.id === home.id).label, 'Other');
  s.saveAddress({ ...home, house: 'Flat 4B' });
  assert.equal(s.addresses().find((a) => a.id === home.id).house, 'Flat 4B');
  s.removeAddress(home.id);
  assert.equal(s.addresses().length, 2);
});

test('notifications are added once and can be read', () => {
  const s = createStore(memory(), () => 9);
  assert.equal(s.notify({ id: 'BHJ-A:enroute', title: 'Driver on the way' }), true);
  assert.equal(s.notify({ id: 'BHJ-A:enroute', title: 'Driver on the way' }), false);
  s.notify({ id: 'BHJ-A:delivered', title: 'Delivered' });
  assert.equal(s.unread(), 2);
  assert.equal(s.inbox()[0].title, 'Delivered');
  s.markAllRead();
  assert.equal(s.unread(), 0);
});

test('recent places keep the last six without repeats', () => {
  const s = createStore(memory());
  for (const l of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'C']) s.remember(place(l));
  assert.deepEqual(s.recent().map((p) => p.label), ['C', 'G', 'F', 'E', 'D', 'B']);
});

test('GSTINs are checked for shape', () => {
  assert.equal(isGstin('29ABCDE1234F1Z5'), true);
  assert.equal(isGstin('29abcde1234f1z5'), true);
  assert.equal(isGstin('29ABCDE1234F1X5'), false);
  assert.equal(isGstin('123'), false);
});

test('business details save with the GSTIN in capitals', () => {
  const s = createStore(memory());
  s.saveBusiness({ company: 'Rao Traders', gstin: '29abcde1234f1z5', address: 'Jayanagar' });
  assert.equal(s.business().gstin, '29ABCDE1234F1Z5');
});

test('a long road line is thinned and keeps both ends', () => {
  const line = Array.from({ length: 1000 }, (_, i) => [i, i]);
  const thin = thinLine(line, 300);
  assert.equal(thin.length, 300);
  assert.deepEqual(thin.at(-1), [999, 999]);
});

test('arrival estimates round to five minutes and read naturally', () => {
  assert.equal(etaMinutes(12.4, 20), 35);
  assert.equal(minutesText(80), '1 h 20 min');
  assert.equal(minutesText(120), '2 h');
});
