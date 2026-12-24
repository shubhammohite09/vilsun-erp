// Explicit Vercel route for the monthly attendance/history range endpoint.
// Reuse the existing Express API and its auth, role checks, and PostgreSQL queries.
// No attendance data is modified by this GET endpoint.
module.exports = require('../../backend/server');
