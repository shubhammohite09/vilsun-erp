// Explicit Vercel function entry point for /api/gst/:gstin.
// Reuse the same Express application and its existing authentication/IRIS handlers.
module.exports = require('../../backend/server');
