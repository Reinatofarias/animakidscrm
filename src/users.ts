import { db, pool } from './db.ts';
import { hashPassword } from './auth.ts';

// Cria um acesso pela linha de comando: ADMIN_NAME, ADMIN_EMAIL e ADMIN_PASSWORD no ambiente.
const role = process.argv[2] || 'admin';
const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
const email = ADMIN_EMAIL?.trim().toLowerCase();
if (!['admin', 'attendant'].includes(role) || !ADMIN_NAME?.trim() || !email?.includes('@')
  || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12 || ADMIN_PASSWORD.length > 256) {
  console.error('Informe ADMIN_NAME, ADMIN_EMAIL e ADMIN_PASSWORD (12 a 256 caracteres) e use o perfil admin ou attendant.');
  process.exit(1);
}
await db.run('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)', ADMIN_NAME.trim(), email, await hashPassword(ADMIN_PASSWORD), role);
console.log('Acesso criado para ' + email);
await pool.end();
