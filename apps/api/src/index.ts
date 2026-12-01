/**
 * Vercel entry point. `npm run build:vercel` bundles this file (and the rest of src/) into
 * dist/index.mjs, which vercel.json → services.api.entrypoint points at. Vercel runs the Express
 * app as a single function and routes /api/* here with the path unchanged.
 *
 * Why a bundle: Vercel flattens src/ into the function folder without our package.json, so Node
 * loses "type": "module" and treats compiled .js files as CommonJS ("Cannot use import statement
 * outside a module"). A single .mjs file is always ES-module, and npm packages keep their own
 * package.json in node_modules.
 *
 * Local development and other hosts use src/server.ts, which calls app.listen().
 */
import { createApp } from './app.js';

export default createApp();
