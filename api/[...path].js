// Vercel Node.js catch-all function for the existing Express ERP API.
const serverless = require('serverless-http');
const app = require('../backend/server');
module.exports = serverless(app);
