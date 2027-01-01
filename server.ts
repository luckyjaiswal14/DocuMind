/**
 * LOCAL DEVELOPMENT ONLY. Production runs on Vercel, where `api/index.ts` is the serverless
 * entry point and this file (with app.listen) is never used.
 */
import { config as loadEnv } from 'dotenv';
import path from 'path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { createApp } from './server/app.js';

// Match Vite's precedence: .env.local overrides .env. (dotenv/config alone only reads .env,
// which made keys placed in .env.local invisible to the API server.)
loadEnv({ path: ['.env.local', '.env'], quiet: true });

async function start() {
  const app = createApp();
  const port = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV === 'production') {
    const dist = path.join(process.cwd(), 'dist');
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  } else {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  }
  app.listen(port, '127.0.0.1', () => console.log(`DocuMind dev server: http://localhost:${port}`));
}

start().catch((e) => {
  console.error(e);
  process.exit(1);
});
