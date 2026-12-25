// Explicit Vercel route for document detail endpoints.
// Keep the shared Express API as the single source of route logic,
// authentication, authorization, and database access.
module.exports = require('../../backend/server');
