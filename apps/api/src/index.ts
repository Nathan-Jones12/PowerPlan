/**
 * Vercel entry point (vercel.json → services.api.entrypoint). Vercel runs the Express app as a
 * single function and routes /api/* here with the path unchanged, so routes stay under /api.
 * Local development and other hosts use src/server.ts, which calls app.listen().
 */
import { createApp } from './app.js';

export default createApp();
