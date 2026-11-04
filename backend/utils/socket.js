const socketIo = require('socket.io')
const jwt = require('jsonwebtoken')
const User = require('../models/User')

let io

const PRIVILEGED_ROLES = new Set(['admin', 'operator'])

module.exports = {
  init: (httpServer) => {
    const origins = process.env.CORS_ORIGINS
      ? process.env.CORS_ORIGINS.split(',').map((s) => s.trim())
      : ['http://localhost:5173', 'http://localhost:3000']

    io = socketIo(httpServer, {
      cors: {
        origin: origins,
        methods: ['GET', 'POST', 'PUT'],
        credentials: true,
      },
    })

    // Authenticate socket connections with JWT and load authoritative role/zone
    io.use(async (socket, next) => {
      const token = socket.handshake.auth?.token || socket.handshake.query?.token
      if (!token) {
        socket.user = null
        return next()
      }
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET)
        const user = await User.findById(decoded.id).select('role department zone isActive').lean()
        if (!user || !user.isActive) {
          socket.user = null
          return next()
        }
        socket.user = {
          id: String(user._id),
          role: String(user.role || 'user').trim().toLowerCase(),
          department: String(user.department || 'general').trim().toLowerCase(),
          zone: String(user.zone || 'central').trim().toLowerCase(),
        }
        next()
      } catch (err) {
        socket.user = null
        next()
      }
    })

    io.on('connection', (socket) => {
      const userRole = socket.user?.role || null
      console.log(`🔗 Client connected: ${socket.id} (user: ${socket.user?.id || 'anonymous'}, role: ${userRole || 'none'})`)

      // Auto-join user-specific, role-specific, and zone-specific rooms
      if (socket.user?.id) {
        socket.join(`user:${socket.user.id}`)
        socket.join(`role:${userRole}`)
        socket.join(`zone:${socket.user.zone}`)
      }

      // Role-checked room subscriptions
      socket.on('join_room', (room) => {
        if (!room || typeof room !== 'string') return

        // Reject privileged rooms for unauthenticated sockets
        if (!socket.user) {
          console.warn(`⚠️ Rejected unauthenticated room join: ${room}`)
          return
        }

        if (room === 'iot' || room === 'alerts' || room === 'emergency' || room.startsWith('device:')) {
          if (PRIVILEGED_ROLES.has(userRole)) {
            socket.join(room)
          } else {
            console.warn(`⚠️ Rejected ${userRole} joining privileged room: ${room}`)
          }
          return
        }

        if (room.startsWith('role:')) {
          const targetRole = room.slice(5)
          if (targetRole === userRole || (userRole === 'admin' && targetRole === 'operator')) {
            socket.join(room)
          } else {
            console.warn(`⚠️ Rejected ${userRole} joining role room: ${room}`)
          }
          return
        }

        if (room.startsWith('user:')) {
          const targetUserId = room.slice(5)
          if (targetUserId === socket.user.id || userRole === 'admin') {
            socket.join(room)
          }
          return
        }

        const publicPrefixes = ['complaints', 'bins', 'weather', 'parking:', 'zone:']
        if (publicPrefixes.some((prefix) => room === prefix || room.startsWith(prefix))) {
          socket.join(room)
        } else {
          console.warn(`⚠️ Rejected unknown room join attempt: ${room}`)
        }
      })

      socket.on('leave_room', (room) => {
        socket.leave(room)
      })

      socket.on('disconnect', () => {})
    })

    return io
  },

  getIo: () => {
    if (!io) {
      console.warn('⚠️ Socket.io called before initialization')
    }
    return io
  },

  emitToUser: (userId, event, data) => {
    if (io) io.to(`user:${userId}`).emit(event, data)
  },

  emitToRole: (role, event, data) => {
    if (io) io.to(`role:${role}`).emit(event, data)
  },

  emitToZone: (zone, event, data) => {
    if (io) io.to(`zone:${zone}`).emit(event, data)
  },

  broadcast: (event, data) => {
    if (io) io.emit(event, data)
  },
}
