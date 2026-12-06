// Booking a trip and sharing a fare, as plain functions: checking a phone number, a booking reference, pickup time
// slots, the message sent to Bhejo, and a link that opens the fare card set up the same way. No DOM here.
import { VEHICLES } from './data.js';
import { orderKey, parseItems } from './order.js';

/**
 * An Indian mobile number as ten digits, from however it was typed: with +91 or 91 in front, a leading 0, spaces
 * or dashes. Null when it is not a mobile number.
 */
export function normalizePhone(text) {
  let s = String(text ?? '').trim().replace(/[\s().-]/g, '');
  if (s.startsWith('+')) {
    if (!s.startsWith('+91')) return null;
    s = s.slice(3);
  }
  if (!/^\d+$/.test(s)) return null;
  if (s.length === 12 && s.startsWith('91')) s = s.slice(2);
  if (s.length === 11 && s.startsWith('0')) s = s.slice(1);
  return /^[6-9]\d{9}$/.test(s) ? s : null;
}

/** Ten digits written the way they are read out: +91 98765 43210. */
export const showPhone = (digits) => `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;

/** A short reference both sides can quote, like BHJ-7K2QX. No 0, O, 1 or I, which are easy to mix up. */
export function bookingRef(random = Math.random) {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return `BHJ-${Array.from({ length: 5 }, () => letters[Math.floor(random() * letters.length)]).join('')}`;
}

/** Pickup windows, two hours each, by the hour they start. */
export const SLOTS = [7, 9, 11, 13, 15, 17, 19];

const hourText = (h) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;

/** A window in words: 9–11 am, or 11 am–1 pm across noon. */
export function slotText(start) {
  const end = start + 2;
  const sameHalf = (start < 12) === (end < 12) && end !== 12;
  return sameHalf ? `${start % 12 || 12}–${hourText(end)}` : `${hourText(start)}–${hourText(end)}`;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The date of an input's YYYY-MM-DD value, as a local date. */
export function parseDay(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

/** A local date as an input's YYYY-MM-DD value. */
export const dayValue = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * When the pickup is wanted, in words. `when` is { now: true }, or { day: 'YYYY-MM-DD', slot: start hour }.
 * Today and tomorrow are named; other days get their date.
 */
export function whenText(when, now = new Date()) {
  if (when.now) return 'As soon as possible';
  const day = parseDay(when.day);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((day - today) / 86400000);
  const name = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : `${DAYS[day.getDay()]} ${day.getDate()} ${MONTHS[day.getMonth()]}`;
  return `${name}, ${slotText(when.slot)}`;
}

/**
 * Why the pickup time will not do, or null when it is fine: the day is missing or past, or today's window has
 * already begun.
 */
export function whenProblem(when, now = new Date()) {
  if (when.now) return null;
  const day = parseDay(when.day);
  if (!day || !SLOTS.includes(when.slot)) return 'Pick a day and a time for the pickup.';
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (day < today) return 'That day has gone. Pick today or a day ahead.';
  if (+day === +today && when.slot <= now.getHours()) return 'That time has passed today. Pick a later one.';
  return null;
}

/** The booking as a message to Bhejo, one fact a line. Optional facts are left out when empty. */
export function bookingMessage(b) {
  return [
    `Booking request ${b.ref}`,
    '',
    `Pickup: ${b.pickup}`,
    `Drop: ${b.drop}`,
    `When: ${b.when}`,
    `Vehicle: ${b.vehicle}`,
    `Moving: ${b.moving}`,
    `Loading helper: ${b.helper ? 'Yes' : 'No'}`,
    `Distance: ${b.km} km`,
    `Estimated fare: ${b.fare}`,
    '',
    b.name ? `Name: ${b.name}` : null,
    `Phone: ${b.phone}`,
    b.notes ? `Notes: ${b.notes}` : null,
    b.route ? `Route: ${b.route}` : null,
  ].filter((line) => line !== null).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const coords = (place) => `${place.lat.toFixed(5)},${place.lon.toFixed(5)}`;

/**
 * A link to this page that opens the fare card as it is set now: vehicle, distance, helper, pickup and drop, and
 * the items. Item keys and coordinates are left readable; place names are encoded.
 */
export function fareLink(base, s) {
  const q = [`v=${s.vehicle}`, `km=${Math.round(s.km * 10) / 10}`];
  if (s.helper) q.push('helper=1');
  for (const key of ['from', 'to']) {
    const place = s[key];
    if (place) q.push(`${key}=${encodeURIComponent(place.label)}`, `${key}At=${coords(place)}`);
  }
  const items = orderKey(s.items ?? {});
  if (items) q.push(`items=${items}`);
  return `${base}?${q.join('&')}#fares`;
}

/** Reads a fare link back. Anything missing or not sensible is left out, so a broken link still opens the page. */
export function readFareLink(search) {
  const p = new URLSearchParams(search);
  const out = {};
  if (VEHICLES[p.get('v')]) out.vehicle = p.get('v');
  const km = Number(p.get('km'));
  if (p.has('km') && km >= 0.5 && km <= 2500) out.km = km;
  if (p.get('helper') === '1') out.helper = true;
  for (const key of ['from', 'to']) {
    const label = p.get(key)?.trim();
    const [lat, lon] = (p.get(`${key}At`) ?? '').split(',').map(Number);
    if (label && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0)) out[key] = { lat, lon, label: label.slice(0, 200) };
  }
  const items = parseItems(p.get('items') ?? '');
  if (Object.keys(items).length) out.items = items;
  return out;
}
