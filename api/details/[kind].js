// Explicit Vercel route for the billed, received, outstanding and other detail reports.
// Reuse the shared Express app so auth, report queries and database access stay consistent.
module.exports = require('../../backend/server');
