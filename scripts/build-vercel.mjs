// Gera a saída da Vercel (Build Output API v3):
// - public/ vira arquivos estáticos servidos pela CDN;
// - src/app.ts vira uma única função Node.js que atende todas as outras rotas.
import { build } from 'esbuild';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';

const out = new URL('../.vercel/output/', import.meta.url);
const fn = new URL('functions/index.func/', out);
await rm(out, { recursive: true, force: true });
await mkdir(fn, { recursive: true });
await cp(new URL('../public/', import.meta.url), new URL('static/', out), { recursive: true });

await build({
  entryPoints: [new URL('../src/app.ts', import.meta.url).pathname],
  outfile: new URL('index.mjs', fn).pathname,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['pg-native'],
  banner: { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" },
  logLevel: 'info'
});

await writeFile(new URL('.vc-config.json', fn), JSON.stringify({
  runtime: 'nodejs24.x',
  handler: 'index.mjs',
  launcherType: 'Nodejs',
  shouldAddHelpers: false,
  maxDuration: 30
}, null, 2));

await writeFile(new URL('config.json', out), JSON.stringify({
  version: 3,
  routes: [
    { src: '/(fonts|media)/(.*)', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' }, continue: true },
    { src: '/styles\\.css', headers: { 'Cache-Control': 'public, max-age=3600' }, continue: true },
    { handle: 'filesystem' },
    { src: '/(.*)', dest: '/index' }
  ]
}, null, 2));
console.log('Saída da Vercel gerada em .vercel/output');
