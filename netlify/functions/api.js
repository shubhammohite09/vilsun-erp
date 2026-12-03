const serverless = require('serverless-http');
const app = require('../../backend/server');
const proxy = serverless(app, { basePath: '/.netlify/functions/api' });
exports.handler = async (event, context) => proxy(event, context);
