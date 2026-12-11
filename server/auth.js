import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const secret = process.env.JWT_SECRET;

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(password, salt, 64);
  return `${salt}:${key.toString('hex')}`;
}

export async function checkPassword(password, storedHash) {
  const [salt, savedKey] = String(storedHash || '').split(':');
  if (!salt || !savedKey) return false;
  const key = await scrypt(password, salt, 64);
  const saved = Buffer.from(savedKey, 'hex');
  return saved.length === key.length && timingSafeEqual(saved, key);
}

export function createToken(user) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: String(user._id), role: user.role, exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7 })).toString('base64url');
  const content = `${header}.${payload}`;
  const signature = createHmac('sha256', secret).update(content).digest('base64url');
  return `${content}.${signature}`;
}

export function readToken(token) {
  const [header, payload, signature] = String(token || '').split('.');
  if (!header || !payload || !signature) return null;
  const expected = createHmac('sha256', secret).update(`${header}.${payload}`).digest();
  const received = Buffer.from(signature, 'base64url');
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.exp > Math.floor(Date.now() / 1000) ? data : null;
  } catch { return null; }
}

export function requireUser(request, response, next) {
  const token = request.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  const claims = readToken(token);
  if (!claims) return response.status(401).json({ message: 'Please sign in to continue.' });
  request.auth = claims;
  next();
}

export function requireAdmin(request, response, next) {
  if (request.auth?.role !== 'admin') return response.status(403).json({ message: 'Administrator access is required.' });
  next();
}

export const publicUser = user => ({ id: String(user._id), name: user.name, email: user.email, role: user.role, mustChangePassword: Boolean(user.mustChangePassword) });
