// Sobe um banco temporário e o servidor para um teste. Usado pelos testes de ponta a ponta.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import pg from 'pg';

export async function startApp(t) {
  // Cria um banco Postgres temporário. TEST_DATABASE_URL aponta para um servidor onde o usuário pode criar bancos.
  const adminUrl = process.env.TEST_DATABASE_URL || 'postgres://animakit:animakit@127.0.0.1:5432/animakit';
  const name = 'animakids_test_' + randomBytes(4).toString('hex');
  const server0 = new pg.Client({ connectionString: adminUrl });
  await server0.connect();
  await server0.query('CREATE DATABASE ' + name);
  const databaseUrl = Object.assign(new URL(adminUrl), { pathname: '/' + name }).href;
  const env = { ...process.env, DATABASE_URL: databaseUrl, HOST: '127.0.0.1', PORT: '0', PUBLIC_URL: '', SETUP_TOKEN: '' };
  const migration = spawn(process.execPath, ['src/migrate.ts'], { env, stdio: 'inherit' });
  assert.equal((await once(migration, 'exit'))[0], 0);
  const password = 'senha-exclusiva-dos-testes';
  for (const [role, name] of [['admin', 'Admin Teste'], ['attendant', 'Atendente Teste']]) {
    const command = spawn(process.execPath, ['src/users.ts', role], {
      env: { ...env, ADMIN_NAME: name, ADMIN_EMAIL: role + '@example.test', ADMIN_PASSWORD: password },
      stdio: 'inherit'
    });
    assert.equal((await once(command, 'exit'))[0], 0);
  }
  const server = spawn(process.execPath, ['src/server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  let db;
  t.after(async () => {
    await db?.end();
    if (server.exitCode === null && !server.signalCode) {
      const exited = once(server, 'exit');
      server.kill();
      await exited;
    }
    await server0.query('DROP DATABASE IF EXISTS ' + name + ' WITH (FORCE)');
    await server0.end();
  });
  const [started] = await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(([code]) => { throw new Error('Servidor saiu com código ' + code); })
  ]);
  const base = String(started).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert.ok(base);
  db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  const one = async (text, values) => (await db.query(text, values)).rows[0];

  const request = (path, options) => fetch(base + path, { redirect: 'manual', ...options });
  const post = (path, values, cookie, headers) => request(path, {
    method: 'POST',
    headers: { ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: new URLSearchParams(values)
  });
  const text = async (path, cookie) => {
    const response = await request(path, { headers: cookie ? { Cookie: cookie } : {} });
    assert.equal(response.status, 200);
    return response.text();
  };
  const hidden = body => Object.fromEntries([...body.matchAll(/type="hidden" name="([^"]+)" value="([^"]*)"/g)]
    .map(([, key, value]) => [key, value.replaceAll('&amp;', '&')]));
  const signIn = async role => {
    const response = await post('/crm/entrar', { email: role + '@example.test', password });
    assert.equal(response.status, 303);
    const cookie = response.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly; SameSite=Strict/);
    return cookie.split(';')[0];
  };

  return { base, db, one, request, post, text, hidden, signIn, password };
}
