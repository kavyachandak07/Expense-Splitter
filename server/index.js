import { existsSync } from 'node:fs';
import { createServer as createHTTPServer } from 'node:http';
import { resolve } from 'node:path';
import express from 'express';
import { createApp } from './app.js';
import { openDatabase } from './database.js';
import { createMailer } from './emailCodes.js';
import { googleProvider } from './google.js';

const dev = process.argv.includes('--dev');
const port = Number(process.env.PORT || 4173);
const host = '127.0.0.1';
if (!dev && !existsSync('dist/index.html')) {
  throw new Error('Run npm run build before npm start, or use npm run dev.');
}
const db = await openDatabase({
  filename: process.env.SPLITTAB_SQLITE_FILE,
  mysqlUrl: process.env.SPLITTAB_MYSQL_URL,
});
const app = createApp(db, {
  mailer: createMailer(process.env, dev && process.env.NODE_ENV !== 'production'
    ? resolve('data/dev-mail') : null),
  google: googleProvider(process.env.GOOGLE_CLIENT_ID),
});
const server = createHTTPServer(app);

let vite;
if (dev) {
  const { createServer } = await import('vite');
  vite = await createServer({
    root: 'client',
    server: {
      middlewareMode: true, hmr: { server },
      fs: { allow: [resolve('client'), resolve('shared'), resolve('node_modules')] },
    },
  });
  app.use(vite.middlewares);
} else {
  app.use(express.static('dist'));
}

server.listen(port, host, () => {
  console.log('SplitTab is running at http://' + host + ':' + server.address().port);
});

async function shutdown() {
  await vite?.close();
  server.close(async () => { await db.close(); });
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
