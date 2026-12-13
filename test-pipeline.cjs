require('dotenv').config();
const { getAuthenticatedSupabase } = require('./dist/server.cjs'); // Wait, can't require server.cjs easily if it's bundled.
