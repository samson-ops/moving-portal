// Field and file encryption: AES-256-GCM with a random 12-byte IV per value.
// Text values are stored as "v1.<keyId>.<base64(iv|tag|ciphertext)>"; files as bytes "v1" + keyId(8) + iv + tag + ciphertext.
// The "context" (for example "carrier.account_number") is bound in as associated data, so a value
// copied into a different column won't decrypt.
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from './config.js';

interface Key {
  id: string;
  bytes: Buffer;
}

function parseKey(b64: string, name: string): Key {
  const bytes = Buffer.from(b64.trim(), 'base64');
  if (bytes.length !== 32) throw new Error(`${name} must be 32 random bytes in base64 (run: npm run new-key).`);
  return { id: createHash('sha256').update(bytes).digest('hex').slice(0, 8), bytes };
}

function keys(): { current: Key; all: Map<string, Key> } {
  const cur = config.encryptionKey();
  if (!cur) throw new Error('ENCRYPTION_KEY is not set (run: npm run new-key).');
  const current = parseKey(cur, 'ENCRYPTION_KEY');
  const all = new Map([[current.id, current]]);
  const old = config.encryptionKeyOld();
  if (old) {
    const k = parseKey(old, 'ENCRYPTION_KEY_OLD');
    all.set(k.id, k);
  }
  return { current, all };
}

/** Fails fast at start-up if the key is missing or malformed. */
export function checkKey() {
  keys();
}

export function currentKeyId() {
  return keys().current.id;
}

function seal(key: Key, plain: Buffer, context: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key.bytes, iv);
  c.setAAD(Buffer.from(context));
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]);
}

function open(key: Key, box: Buffer, context: string) {
  const d = createDecipheriv('aes-256-gcm', key.bytes, box.subarray(0, 12));
  d.setAAD(Buffer.from(context));
  d.setAuthTag(box.subarray(12, 28));
  return Buffer.concat([d.update(box.subarray(28)), d.final()]);
}

export function encrypt(plain: string, context: string): string {
  const { current } = keys();
  return `v1.${current.id}.${seal(current, Buffer.from(plain, 'utf8'), context).toString('base64')}`;
}

export function decrypt(value: string, context: string): string {
  const [v, id, b64] = value.split('.');
  if (v !== 'v1' || !id || !b64) throw new Error('Unrecognised encrypted value.');
  const key = keys().all.get(id);
  if (!key) throw new Error(`Encrypted with key ${id}, which isn't configured.`);
  return open(key, Buffer.from(b64, 'base64'), context).toString('utf8');
}

export const encryptOpt = (plain: string | null | undefined, context: string) => (plain ? encrypt(plain, context) : null);
export const decryptOpt = (value: string | null | undefined, context: string) => (value ? decrypt(value, context) : null);

export function encryptFile(data: Buffer, context: string): Buffer {
  const { current } = keys();
  return Buffer.concat([Buffer.from('v1'), Buffer.from(current.id, 'ascii'), seal(current, data, context)]);
}

export function decryptFile(data: Buffer, context: string): Buffer {
  if (data.subarray(0, 2).toString() !== 'v1') throw new Error('Unrecognised encrypted file.');
  const id = data.subarray(2, 10).toString('ascii');
  const key = keys().all.get(id);
  if (!key) throw new Error(`File encrypted with key ${id}, which isn't configured.`);
  return open(key, data.subarray(10), context);
}

export const fileKeyId = (data: Buffer) => data.subarray(2, 10).toString('ascii');
export const valueKeyId = (value: string) => value.split('.')[1];

export const sha256 = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
export const randomToken = () => randomBytes(32).toString('hex');

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
