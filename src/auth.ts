import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { config } from './config.ts';
import { db } from './db.ts';

const derive = promisify(scrypt);
const duration = 8 * 60 * 60;
const secure = config.publicUrl?.protocol === 'https:' ? '; Secure' : '';
const cookie = 'animakit_session';
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export type User = { id: number; name: string; role: 'admin' | 'attendant' };

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const key = await derive(password, salt, 64) as Buffer;
  return salt + ':' + key.toString('hex');
}

export async function authenticate(email: string, password: string) {
  const row = db.prepare('SELECT id,password_hash FROM users WHERE email = ?').get(email);
  const [salt, expected] = String(row?.password_hash || '00000000000000000000000000000000:' + '0'.repeat(128)).split(':');
  const key = await derive(password, salt, 64) as Buffer;
  if (timingSafeEqual(Buffer.from(expected, 'hex'), key) && row) return Number(row.id);
}

function tokenFrom(cookies = '') {
  return cookies.match(/(?:^|;\s*)animakit_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}

export function currentUser(cookies?: string) {
  const token = tokenFrom(cookies);
  if (!token) return;
  return db.prepare('SELECT u.id,u.name,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE token_hash=? AND expires>?')
    .get(hashToken(token), Date.now()) as User | undefined;
}

export function newSession(id: number) {
  const token = randomBytes(32).toString('hex');
  db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hashToken(token), id, Date.now() + duration * 1000);
  return sessionCookie(token, duration);
}

export function endSession(cookies?: string) {
  const token = tokenFrom(cookies);
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hashToken(token));
  return sessionCookie('', 0);
}

function sessionCookie(value: string, maxAge: number) {
  return `${cookie}=${value}; Path=/crm; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure}`;
}
