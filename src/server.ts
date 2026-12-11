import { createServer } from 'node:http';
import { config } from './config.ts';
import { migrate } from './migrate.ts';
import handler from './app.ts';

// Servidor para uso local. Na Vercel, o mesmo handler roda como função (ver scripts/build-vercel.mjs).
if (process.env.MIGRATE_ON_START !== '0') await migrate(() => {});
const server = createServer((req, res) => void handler(req, res));
server.listen(config.port, config.host, () => {
  const address = server.address();
  console.log('Anima Kids Festa disponível em http://' + config.host + ':' + (typeof address === 'object' ? address?.port : config.port));
});
