// Vercel catch-all serverless entry point for the Express ERP API.
const serverless = require('serverless-http');
const app = require('../backend/server');

module.exports = serverless(app);
