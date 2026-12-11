import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { db } from './db.ts';

const derive = promisify(scrypt);
const duration = 8 * 60 * 60;
const cookie = 'animakit_session';
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export type User = { id: number; name: string; role: 'admin' | 'attendant' };

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const key = await derive(password, salt, 64) as Buffer;
  return salt + ':' + key.toString('hex');
}

export async function authenticate(email: string, password: string) {
  const row = await db.get('SELECT id,password_hash FROM users WHERE email=? AND active', email);
  const [salt, expected] = String(row?.password_hash || '00000000000000000000000000000000:' + '0'.repeat(128)).split(':');
  const key = await derive(password, salt, 64) as Buffer;
  if (timingSafeEqual(Buffer.from(expected, 'hex'), key) && row) return Number(row.id);
}

/** Limita tentativas de login por IP. Guardado no banco para valer entre instâncias. */
export async function allowLogin(key: string) {
  const now = Date.now();
  const row = await db.get(`INSERT INTO login_attempts (key,count,until) VALUES (?,1,?)
    ON CONFLICT (key) DO UPDATE SET count = CASE WHEN login_attempts.until <= ? THEN 1 ELSE login_attempts.count + 1 END,
    until = CASE WHEN login_attempts.until <= ? THEN excluded.until ELSE login_attempts.until END RETURNING count`, key.slice(0, 100), now + 10 * 60_000, now, now);
  return Number(row?.count) <= 10;
}
export const clearLogin = (key: string) => db.run('DELETE FROM login_attempts WHERE key=? OR until<=?', key.slice(0, 100), Date.now());

function tokenFrom(cookies = '') {
  return cookies.match(/(?:^|;\s*)animakit_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}

export async function currentUser(cookies?: string) {
  const token = tokenFrom(cookies);
  if (!token) return;
  return await db.get('SELECT u.id,u.name,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE token_hash=? AND expires>? AND u.active', hashToken(token), Date.now()) as User | undefined;
}

export async function newSession(id: number, secure: boolean) {
  const token = randomBytes(32).toString('hex');
  await db.run('DELETE FROM sessions WHERE expires<=?', Date.now());
  await db.run('INSERT INTO sessions (token_hash,user_id,expires) VALUES (?,?,?)', hashToken(token), id, Date.now() + duration * 1000);
  return sessionCookie(token, duration, secure);
}

export async function endSession(cookies: string | undefined, secure: boolean) {
  const token = tokenFrom(cookies);
  if (token) await db.run('DELETE FROM sessions WHERE token_hash=?', hashToken(token));
  return sessionCookie('', 0, secure);
}

function sessionCookie(value: string, maxAge: number, secure: boolean) {
  return `${cookie}=${value}; Path=/crm; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
}

export function validAccount(fields: Record<string, string>, requirePassword = true) {
  const name = (fields.name || '').trim();
  const email = (fields.email || '').trim().toLowerCase();
  const password = fields.password || '';
  if (name.length < 2 || name.length > 80) return { error: 'Informe o nome, com 2 a 80 caracteres.', field: 'name' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return { error: 'Informe um e-mail válido.', field: 'email' };
  if ((requirePassword || password) && (password.length < 12 || password.length > 256)) return { error: 'Use uma senha com pelo menos 12 caracteres.', field: 'password' };
  if (!['admin', 'attendant'].includes(fields.role)) return { error: 'Escolha o perfil.', field: 'role' };
  return { name, email, password, role: fields.role as User['role'] };
}

export const validPassword = (password = '') => password.length >= 12 && password.length <= 256;

/** Troca a senha e encerra as sessões abertas da pessoa (exceto a atual, se informada). */
export async function setPassword(userId: number, password: string, keepCookies?: string) {
  await db.run('UPDATE users SET password_hash=? WHERE id=?', await hashPassword(password), userId);
  const keep = tokenFrom(keepCookies);
  await db.run('DELETE FROM sessions WHERE user_id=? AND token_hash<>?', userId, keep ? hashToken(keep) : '');
  await db.run('DELETE FROM password_resets WHERE user_id=?', userId);
}

export async function checkPassword(userId: number, password: string) {
  const row = await db.get('SELECT email FROM users WHERE id=?', userId);
  return Boolean(row && await authenticate(String(row.email), password) === userId);
}

/** Cria um link de redefinição válido por 1 hora. Devolve o token e o e-mail, ou nada se o e-mail não existir. */
export async function createReset(email: string) {
  const row = await db.get('SELECT id,name,email FROM users WHERE email=? AND active', email);
  if (!row) return;
  const token = randomBytes(32).toString('hex');
  await db.run('DELETE FROM password_resets WHERE expires<=? OR user_id=?', Date.now(), row.id);
  await db.run('INSERT INTO password_resets (token_hash,user_id,expires) VALUES (?,?,?)', hashToken(token), row.id, Date.now() + 60 * 60_000);
  return { token, name: String(row.name), email: String(row.email) };
}

export async function resetUser(token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) return;
  const row = await db.get('SELECT user_id FROM password_resets WHERE token_hash=? AND expires>?', hashToken(token), Date.now());
  return row ? Number(row.user_id) : undefined;
}
