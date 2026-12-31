import { createApp } from '../server/app.js';

// Vercel invokes this Express app as a serverless function. vercel.json rewrites /api/* here.
export default createApp();
