import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, thinLine, etaMinutes, minutesText } from './store.js';

const memory = (seed = {}) => {
  const data = { ...seed };
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => (data[k] = String(v)), data };
};
const place = (label, lat = 12.97, lon = 77.59) => ({ label, lat, lon });
const trip = (ref) => ({ ref, vehicle: 'mini', from: place('A'), to: place('B'), km: 8.2, status: 'requested' });

test('a new store has no trips, an empty profile and no recent places', () => {
  const s = createStore(memory());
  assert.deepEqual(s.trips(), []);
  assert.deepEqual(s.profile(), { name: '', phone: '' });
  assert.deepEqual(s.recent(), []);
});

test('trips are added newest first and a repeated reference replaces the old one', () => {
  const s = createStore(memory());
  s.addTrip(trip('BHJ-AAAAA'));
  s.addTrip(trip('BHJ-BBBBB'));
  s.addTrip({ ...trip('BHJ-AAAAA'), km: 3 });
  assert.deepEqual(s.trips().map((t) => [t.ref, t.km]), [['BHJ-AAAAA', 3], ['BHJ-BBBBB', 8.2]]);
});

test('a trip can be updated and removed', () => {
  const s = createStore(memory());
  s.addTrip(trip('BHJ-AAAAA'));
  s.updateTrip('BHJ-AAAAA', { status: 'cancelled' });
  assert.equal(s.trip('BHJ-AAAAA').status, 'cancelled');
  s.removeTrip('BHJ-AAAAA');
  assert.equal(s.trip('BHJ-AAAAA'), null);
});

test('damaged storage is read as empty and broken trips are skipped', () => {
  assert.deepEqual(createStore(memory({ 'bhejo-app-trips': '{not json' })).trips(), []);
  const mixed = JSON.stringify([trip('BHJ-AAAAA'), { ref: 'BHJ-X' }, null, 'text']);
  assert.deepEqual(createStore(memory({ 'bhejo-app-trips': mixed })).trips().map((t) => t.ref), ['BHJ-AAAAA']);
});

test('no storage at all still works, it just forgets', () => {
  const s = createStore(null);
  s.addTrip(trip('BHJ-AAAAA'));
  assert.deepEqual(s.trips(), []);
});

test('recent places keep the last six, newest first, without repeats', () => {
  const s = createStore(memory());
  for (const l of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'C']) s.remember(place(l));
  assert.deepEqual(s.recent().map((p) => p.label), ['C', 'G', 'F', 'E', 'D', 'B']);
  s.remember({ label: 'no coordinates' });
  assert.equal(s.recent().length, 6);
});

test('signing in and out, and the onboarding flag', () => {
  const s = createStore(memory());
  assert.equal(s.session(), null);
  assert.equal(s.onboarded(), false);
  s.signIn('9876543210', 5);
  assert.deepEqual(s.session(), { phone: '9876543210', since: 5 });
  s.signOut();
  assert.equal(s.session(), null);
  s.setOnboarded();
  assert.equal(s.onboarded(), true);
  assert.equal(createStore(memory({ 'bhejo-app-session': '{"phone":"12"}' })).session(), null);
});

test('home and work can be saved and cleared, other kinds are ignored', () => {
  const s = createStore(memory());
  assert.deepEqual(s.saved(), { home: null, work: null });
  s.setSaved('home', place('Koramangala'));
  s.setSaved('gym', place('Somewhere'));
  assert.equal(s.saved().home.label, 'Koramangala');
  assert.equal(s.saved().gym, undefined);
  s.setSaved('home', null);
  assert.equal(s.saved().home, null);
});

test('a long road line is thinned and keeps both ends', () => {
  const line = Array.from({ length: 1000 }, (_, i) => [i, i]);
  const thin = thinLine(line, 300);
  assert.equal(thin.length, 300);
  assert.deepEqual(thin[0], [0, 0]);
  assert.deepEqual(thin.at(-1), [999, 999]);
  assert.equal(thinLine([[1, 1]]).length, 1);
});

test('arrival estimates round to five minutes and read naturally', () => {
  assert.equal(etaMinutes(1, 20), 10);
  assert.equal(etaMinutes(12.4, 20), 35);
  assert.equal(minutesText(35), '35 min');
  assert.equal(minutesText(80), '1 h 20 min');
  assert.equal(minutesText(120), '2 h');
});
