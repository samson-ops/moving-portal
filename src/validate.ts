// Input checks shared by the screens. Each returns a clean value or throws a message for the person.

export class InputError extends Error {}

const fail = (msg: string): never => {
  throw new InputError(msg);
};

export const str = (v: unknown, max = 200) => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s.slice(0, max);
};
export const optStr = (v: unknown, max = 200) => str(v, max) || null;

export function required(v: unknown, label: string, max = 200) {
  return str(v, max) || fail(`${label} is required.`);
}

export function email(v: unknown, req = false) {
  const s = str(v, 200).toLowerCase();
  if (!s) return req ? fail('Email is required.') : null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) fail('That email address is not valid.');
  return s;
}

/** A positive whole number, or null when left empty. */
export function optInt(v: unknown, label: string) {
  const s = str(v, 12);
  if (!s) return null;
  const n = Number(s);
  return Number.isInteger(n) && n > 0 ? n : fail(`${label} must be a whole number.`);
}

/** The quote widget key of a CRM lead source: letters and digits only (it goes into the widget's address). */
export function widgetKey(v: unknown) {
  const s = str(v, 100);
  if (!s) return null;
  return /^[A-Za-z0-9_-]{6,100}$/.test(s) ? s : fail('The widget key should be letters and digits only, as in the widget address after api_key=.');
}

export function website(v: unknown) {
  const s = str(v, 255);
  if (!s) return null;
  const u = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const url = new URL(u);
    if (!url.hostname.includes('.')) throw new Error();
    return url.toString();
  } catch {
    return fail('That website address is not valid.');
  }
}
