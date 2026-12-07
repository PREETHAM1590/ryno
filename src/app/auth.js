// Signing in with a mobile number and a one-time code, as plain functions. No DOM here.
//
// There is no SMS service behind this build: the app makes the code itself and shows it on the code screen,
// marked as a demo. To go live, send the code from a server (and check it there) instead of createCode/checkCode.
export const CODE_LENGTH = 4;
export const CODE_TTL_MS = 5 * 60 * 1000;
export const RESEND_AFTER_S = 30;
export const MAX_TRIES = 5;

/** A fresh code for a number: four digits, valid for five minutes, five tries. */
export function createCode(phone, random = Math.random, now = Date.now()) {
  const code = Array.from({ length: CODE_LENGTH }, () => Math.floor(random() * 10)).join('');
  return { phone, code, expires: now + CODE_TTL_MS, sent: now, tries: 0 };
}

/**
 * Checks a typed code. Returns 'ok', 'wrong', 'expired' or 'locked' (too many wrong tries), and the pending
 * code with its try counted, to keep for the next attempt.
 */
export function checkCode(pending, typed, now = Date.now()) {
  if (!pending) return { result: 'expired', pending };
  if (pending.tries >= MAX_TRIES) return { result: 'locked', pending };
  if (now > pending.expires) return { result: 'expired', pending };
  if (String(typed).trim() === pending.code) return { result: 'ok', pending: null };
  const next = { ...pending, tries: pending.tries + 1 };
  return { result: next.tries >= MAX_TRIES ? 'locked' : 'wrong', pending: next };
}

/** Seconds until another code may be sent, 0 when it can be sent now. */
export const resendIn = (pending, now = Date.now()) =>
  pending ? Math.max(0, Math.ceil((pending.sent + RESEND_AFTER_S * 1000 - now) / 1000)) : 0;

/** What to tell the visitor after a check, or '' when it worked. */
export function codeMessage(result, triesLeft) {
  if (result === 'wrong') return `That code is not right. ${triesLeft} ${triesLeft === 1 ? 'try' : 'tries'} left.`;
  if (result === 'expired') return 'That code has run out. Send a new one.';
  if (result === 'locked') return 'Too many wrong tries. Send a new code.';
  return '';
}

/** Initials for the avatar: the first letters of the first two words, or the last two digits of the number. */
export function initials(name, phone = '') {
  const words = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length) return words.slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  return phone ? phone.slice(-2) : '?';
}
