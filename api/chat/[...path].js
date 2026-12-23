// Vercel needs an explicit nested catch-all for chat routes such as
// /api/chat/:room/messages and /api/chat/messages/:id.
module.exports = require('../../backend/server');
