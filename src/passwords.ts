import { randomBytes } from 'node:crypto';

/** A readable temporary password: 4 groups of 4 letters and digits. */
export const tempPassword = () => {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(randomBytes(16), (x) => chars[x % chars.length]).join('').match(/.{4}/g)!.join('-');
};
