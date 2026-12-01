// Vercel entry point (vercel.json → services.api.entrypoint).
// Vercel checks this file exists before building, so it is committed; the build step
// (`npm run build:vercel`) creates dist/index.mjs, a single-file ES-module bundle of src/.
// See src/index.ts for why the API is bundled.
export { default } from './dist/index.mjs';
