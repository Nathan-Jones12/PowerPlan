import { createApp } from './app.js';
import { env } from './env.js';
import { pool } from './db.js';

const app = createApp();
const server = app.listen(env.PORT, () => {
  console.log(`PowerPlan API listening on http://localhost:${env.PORT}`);
});

function shutdown() {
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
