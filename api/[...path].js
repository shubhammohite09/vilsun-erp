// Vercel Node.js functions accept a standard Node (req, res) handler.
// An Express app is already such a handler; serverless-http expects an
// API Gateway event and is not compatible with Vercel's Node request API.
module.exports = require('../backend/server');
