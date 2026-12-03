// Socket.io rooms:
//  - "staff"          : owner + kitchen dashboards (JWT se authenticated)
//  - "owner"/"kitchen": role-wise rooms
//  - "table:<qrToken>": customer ka live order tracking
const jwt = require('jsonwebtoken');
const User = require('../models/User');

let io = null;

function init(server) {
  const { Server } = require('socket.io');
  io = new Server(server, {
    cors: { origin: process.env.CLIENT_URL || '*', credentials: true },
  });

  io.on('connection', async (socket) => {
    const { token, tableToken } = socket.handshake.auth || {};

    if (tableToken) socket.join(`table:${tableToken}`);

    if (token) {
      try {
        const payload = jwt.verify(token, process.env.JWT_SECRET);
        const user = await User.findById(payload.id);
        if (user && user.active) {
          socket.join('staff');
          socket.join(user.role);
        }
      } catch {
        /* invalid token: staff rooms join nahi hoga */
      }
    }
  });
  return io;
}

function emit(room, event, payload) {
  if (io) io.to(room).emit(event, payload);
}

module.exports = { init, emit };
