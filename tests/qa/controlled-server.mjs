import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const dist = resolve(process.cwd(), 'apps/server/dist');
const { loadEnvironment, readPort } = require(resolve(dist, 'config.js'));
const { createApp } = require(resolve(dist, 'app.js'));

loadEnvironment();
const app = await createApp();
await app.listen(readPort('SERVER_PORT', 4310), '127.0.0.1');
process.once('message', async message => {
  if (message !== 'qa-close') return;
  await app.close();
  process.disconnect();
});
