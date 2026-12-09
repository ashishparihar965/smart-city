const express = require('express')
const crypto = require('crypto')
const bcrypt = require('bcryptjs')
const auth = require('../middleware/auth')
const roleCheck = require('../middleware/roleCheck')
const validate = require('../middleware/validate')
const { registerDeviceSchema } = require('../validations/iotSchemas')
const IoTDevice = require('../models/IoTDevice')
const TelemetryLog = require('../models/TelemetryLog')
const ActivityLog = require('../models/ActivityLog')
const Alert = require('../models/Alert')
const { getIo } = require('../utils/socket')
const { SENSORS, SENSOR_ORDER, normalizeSensorPayload, evaluateSensorAlerts, updateSensorThresholds } = require('../config/sensors')

// Alert cooldown cache: `${deviceId}:${sensorKey}:${type}` -> lastAlertTimestampMs
const alertCooldowns = new Map()
const ALERT_COOLDOWN_MS = 5 * 60 * 1000

async function processSensorAlerts(device, telemetry) {
  const candidates = evaluateSensorAlerts(device, telemetry)
  const createdAlerts = []
  const now = Date.now()
  const io = getIo()

  for (const item of candidates) {
    // Only persist warning/critical alerts automatically (skip noisy low-priority IR info spam unless desired)
    if (item.priority === 'low') continue

    const key = `${device.deviceId}:${item.sensorKey}:${item.type}`
    const lastSent = alertCooldowns.get(key) || 0
    if (now - lastSent < ALERT_COOLDOWN_MS) continue

    alertCooldowns.set(key, now)
    try {
      const alert = await Alert.create({
        type: item.type,
        module: 'iot',
        title: item.title,
        message: item.message,
        priority: item.priority,
        zone: device.zone || 'central',
        relatedId: device._id,
      })
      createdAlerts.push(alert)
      if (io) {
        io.to('iot').emit('iot_sensor_alert', {
          deviceId: device.deviceId,
          sensorKey: item.sensorKey,
          alert,
          timestamp: new Date().toISOString(),
        })
        io.to('role:admin').to('role:operator').emit('notification:new', { alert })
      }
    } catch (err) {
      console.error('Sensor alert creation error:', err.message)
    }
  }

  return createdAlerts
}

const router = express.Router()

// ── Log every IoT API request ──
router.use((req, res, next) => {
  const timestamp = new Date().toLocaleTimeString('en-IN', { hour12: false })
  const ip = req.ip || req.connection?.remoteAddress || '?'
  const user = req.user ? `${req.user.name}(${req.user.role})` : 'anonymous'
  const providedKey = extractDeviceKey(req.body, req.headers)
  const deviceKey = providedKey ? `key:${providedKey.slice(0, 6)}...` : ''
  const bodySnippet = req.body && Object.keys(req.body).length > 0
    ? ` body:${JSON.stringify(req.body).slice(0, 120)}`
    : ''
  console.log(`📡 [IoT ${timestamp}] ${req.method} ${req.originalUrl} | ip:${ip} | ${deviceKey || user}${bodySnippet}`)
  next()
})

const normalizeDeviceId = (value) =>
  String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')

const clamp = (value, min, max) => {
  const numberValue = Number(value)
  if (!Number.isFinite(numberValue)) return null
  return Math.min(max, Math.max(min, Math.round(numberValue)))
}

const pickTelemetry = (payload = {}) => {
  return normalizeSensorPayload(payload)
}

const serializeDevice = (device) => ({
  id: device._id,
  deviceId: device.deviceId,
  name: device.name,
  type: device.type,
  zone: device.zone || 'central',
  location: device.location,
  coordinates: device.coordinates,
  status: device.status,
  healthStatus: device.healthStatus,
  connectionType: device.connectionType,
  firmwareVersion: device.firmwareVersion,
  batteryLevel: device.batteryLevel,
  signalStrength: device.signalStrength,
  lastSeen: device.lastSeen,
  connectedAt: device.connectedAt,
  disconnectedAt: device.disconnectedAt,
  telemetry: normalizeSensorPayload(device.telemetry || {}),
  metadata: device.metadata,
  createdAt: device.createdAt,
  updatedAt: device.updatedAt,
})

const emitDeviceEvent = (event, device, extra = {}) => {
  const io = getIo()
  if (!io || !device) return

  const serialized = serializeDevice(device)
  const payload = {
    event,
    device: serialized,
    timestamp: new Date().toISOString(),
    ...extra,
  }

  io.to('iot').emit('iot_device_event', payload)
  io.to(`device:${device.deviceId}`).emit('iot_device_event', payload)

  // Public-safe live update for authenticated Citizen / Operator / Admin dashboards & map
  io.to('role:user')
    .to('role:operator')
    .to('role:admin')
    .emit('iot:public-update', {
      event,
      device: {
        deviceId: serialized.deviceId,
        name: serialized.name,
        type: serialized.type,
        zone: serialized.zone,
        location: serialized.location,
        coordinates: serialized.coordinates,
        status: serialized.status,
        healthStatus: serialized.healthStatus,
        lastSeen: serialized.lastSeen,
        telemetry: serialized.telemetry,
      },
      timestamp: payload.timestamp,
    })
}

const extractDeviceKey = (payload = {}, headers = {}) => {
  const authHeader = String(headers.authorization || '').trim()
  const bearerKey = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : authHeader

  return String(
    headers['x-device-key'] ||
      headers['x-api-key'] ||
      bearerKey ||
      payload.connectionKey ||
      payload.deviceKey ||
      payload.securityKey ||
      payload.apiKey ||
      payload.key ||
      ''
  ).trim()
}

const findDeviceByKey = async (providedKey) => {
  if (!providedKey) return null
  const candidates = await IoTDevice.find({ connectionKeyHash: { $ne: '' } }).sort({ updatedAt: -1 })
  for (const candidate of candidates) {
    if (await candidate.compareKey(providedKey)) {
      return candidate
    }
  }
  return null
}

const resolveDeviceByIdOrKey = async (
  rawDeviceId,
  payload = {},
  headers = {},
  { allowKeyOnlyFallback = false } = {}
) => {
  const providedKey = extractDeviceKey(payload, headers)
  const normalizedId = rawDeviceId ? normalizeDeviceId(rawDeviceId) : ''
  const byId = normalizedId ? await IoTDevice.findOne({ deviceId: normalizedId }) : null

  if (byId && providedKey && (await byId.compareKey(providedKey))) {
    return { device: byId }
  }

  if (allowKeyOnlyFallback && providedKey) {
    const matchedByKey = await findDeviceByKey(providedKey)
    if (matchedByKey) {
      return { device: matchedByKey }
    }
  }

  if (!byId && !allowKeyOnlyFallback) {
    return { error: { status: 404, message: 'Device not found.' } }
  }

  return {
    error: {
      status: 403,
      message: providedKey
        ? 'Invalid device key. No registered device matches the provided security key.'
        : 'Invalid or missing device key. Send your API key in the x-device-key header.',
    },
  }
}

const ESP32_META_KEYS = new Set([
  'esp32_id',
  'deviceId',
  'device_id',
  'location',
  'connectionKey',
  'deviceKey',
  'securityKey',
  'apiKey',
  'key',
])

const extractEsp32SensorData = (body = {}) => {
  if (body.data && typeof body.data === 'object' && !Array.isArray(body.data)) {
    return body.data
  }
  if (body.telemetry && typeof body.telemetry === 'object' && !Array.isArray(body.telemetry)) {
    return body.telemetry
  }

  const direct = {}
  for (const [k, v] of Object.entries(body)) {
    if (!ESP32_META_KEYS.has(k) && v !== undefined && v !== null && v !== '') {
      direct[k] = v
    }
  }
  return Object.keys(direct).length > 0 ? direct : null
}

const buildDeviceSummary = async () => {
  const [total, online, offline, maintenance, lowBattery, critical, byType] =
    await Promise.all([
      IoTDevice.countDocuments(),
      IoTDevice.countDocuments({ status: 'online' }),
      IoTDevice.countDocuments({ status: 'offline' }),
      IoTDevice.countDocuments({ status: 'maintenance' }),
      IoTDevice.countDocuments({ batteryLevel: { $lt: 20 } }),
      IoTDevice.countDocuments({ healthStatus: 'critical' }),
      IoTDevice.aggregate([
        {
          $group: {
            _id: '$type',
            total: { $sum: 1 },
            online: { $sum: { $cond: [{ $eq: ['$status', 'online'] }, 1, 0] } },
            offline: { $sum: { $cond: [{ $eq: ['$status', 'offline'] }, 1, 0] } },
          },
        },
        { $sort: { total: -1 } },
      ]),
    ])

  return { total, online, offline, maintenance, lowBattery, critical, byType }
}

// GET /api/iot/sensors/config — Shared 8-sensor metadata & thresholds
router.get('/sensors/config', auth, (_req, res) => {
  res.json({ success: true, data: { sensors: SENSORS, order: SENSOR_ORDER } })
})

// PUT /api/iot/sensors/thresholds — Admin configures alert thresholds for any of the 8 sensors
router.put('/sensors/thresholds', auth, roleCheck('admin'), async (req, res, next) => {
  try {
    const { sensorKey, thresholds } = req.body || {}
    if (!sensorKey || !SENSORS[sensorKey]) {
      return res.status(400).json({ success: false, message: 'Valid sensorKey is required.' })
    }
    const updated = await updateSensorThresholds(sensorKey, thresholds, req.user.id)
    await ActivityLog.create({
      userId: req.user.id,
      userName: req.user.name,
      action: 'Updated Sensor Thresholds',
      module: 'iot',
      details: `Updated ${sensorKey} thresholds: ${JSON.stringify(updated)}`,
    }).catch(() => {})

    const io = getIo()
    if (io) {
      io.to('iot').emit('iot:thresholds-updated', { sensorKey, thresholds: updated })
    }

    res.json({ success: true, data: { sensorKey, thresholds: updated } })
  } catch (error) {
    next(error)
  }
})

// GET /api/iot/public-metrics — Public-safe aggregated 8-sensor city metrics (no keys/secrets)
router.get('/public-metrics', auth, async (req, res, next) => {
  try {
    const zoneFilter = req.query.zone ? { zone: String(req.query.zone).toLowerCase() } : {}
    const devices = await IoTDevice.find(zoneFilter)
      .select('zone status telemetry lastSeen')
      .sort({ lastSeen: -1 })
      .limit(50)
      .lean()

    const byZone = {}
    for (const d of devices) {
      const z = d.zone || 'central'
      const t = normalizeSensorPayload(d.telemetry || {})
      if (!byZone[z]) {
        byZone[z] = { zone: z, onlineBoards: 0, sensors: {} }
      }
      if (d.status === 'online') byZone[z].onlineBoards += 1
      for (const key of SENSOR_ORDER) {
        if (t[key] !== undefined && byZone[z].sensors[key] === undefined) {
          byZone[z].sensors[key] = t[key]
        }
      }
    }

    res.json({ success: true, data: Object.values(byZone) })
  } catch (error) {
    next(error)
  }
})

// GET /api/iot/summary
router.get('/summary', auth, roleCheck('admin', 'operator'), async (_req, res, next) => {
  try {
    const summary = await buildDeviceSummary()
    res.json({ success: true, data: summary })
  } catch (error) {
    next(error)
  }
})

// GET /api/iot/devices
router.get('/devices', auth, roleCheck('admin', 'operator'), async (req, res, next) => {
  try {
    const { zone, type, status, healthStatus } = req.query
    const filter = {}
    if (zone) filter.zone = zone
    if (type) filter.type = type
    if (status) filter.status = status
    if (healthStatus) filter.healthStatus = healthStatus

    const devices = await IoTDevice.find(filter).sort({ updatedAt: -1 })
    res.json({
      success: true,
      data: devices.map(serializeDevice),
      total: devices.length,
    })
  } catch (error) {
    next(error)
  }
})

// GET /api/iot/devices/:deviceId
router.get('/devices/:deviceId', auth, roleCheck('admin', 'operator'), async (req, res, next) => {
  try {
    const device = await IoTDevice.findOne({
      deviceId: normalizeDeviceId(req.params.deviceId),
    })
    if (!device) {
      return res.status(404).json({ success: false, message: 'Device not found.' })
    }
    res.json({ success: true, data: serializeDevice(device) })
  } catch (error) {
    next(error)
  }
})

// GET /api/iot/devices/:deviceId/telemetry — Telemetry history
router.get('/devices/:deviceId/telemetry', auth, roleCheck('admin', 'operator'), async (req, res, next) => {
  try {
    const { hours = 24, limit = 200 } = req.query
    const since = new Date(Date.now() - parseInt(hours) * 60 * 60 * 1000)

    const logs = await TelemetryLog.find({
      deviceId: normalizeDeviceId(req.params.deviceId),
      timestamp: { $gte: since },
    })
      .sort({ timestamp: -1 })
      .limit(parseInt(limit))
      .lean()

    const normalizedLogs = logs.map((log) => ({
      ...log,
      data: normalizeSensorPayload(log.data || {}),
    }))

    res.json({ success: true, data: normalizedLogs, total: normalizedLogs.length })
  } catch (error) {
    next(error)
  }
})

// POST /api/iot/devices/register (Admin only)
router.post('/devices/register', auth, roleCheck('admin'), validate(registerDeviceSchema), async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim()
    const type = String(req.body.type || 'custom').trim().toLowerCase()
    const zone = String(req.body.zone || '').trim().toLowerCase()
    const location = String(req.body.location || '').trim()
    const firmwareVersion = String(req.body.firmwareVersion || '1.0.0').trim()
    const connectionType = String(req.body.connectionType || 'socket').trim().toLowerCase()
    const requestedId = normalizeDeviceId(req.body.deviceId)
    const generatedId = `DEV-${Date.now().toString(36).toUpperCase()}`
    const deviceId = requestedId || generatedId
    const rawKey = String(req.body.connectionKey || crypto.randomBytes(8).toString('hex')).trim()

    const device = await IoTDevice.create({
      deviceId,
      name: name || deviceId,
      type,
      zone,
      location,
      coordinates: req.body.coordinates || {},
      firmwareVersion,
      connectionType,
      connectionKeyHash: rawKey, // Will be hashed by pre-save hook
      status: 'offline',
      telemetry: pickTelemetry(req.body.telemetry),
      batteryLevel: clamp(req.body.batteryLevel, 0, 100) ?? 100,
      signalStrength: clamp(req.body.signalStrength, 0, 100) ?? 100,
      metadata: req.body.metadata || {},
    })

    await ActivityLog.create({
      userId: req.user.id,
      userName: req.user.name,
      action: 'Registered IoT Device',
      module: 'iot',
      details: `Registered ${device.name} (${device.deviceId}) in ${device.zone}`,
    })

    emitDeviceEvent('device_registered', device)

    res.status(201).json({
      success: true,
      data: serializeDevice(device),
      connectionKey: rawKey, // Return plaintext key only once on registration
    })
  } catch (error) {
    next(error)
  }
})

// POST /api/iot/devices/:deviceId/connect
router.post('/devices/:deviceId/connect', async (req, res, next) => {
  try {
    const { device, error } = await resolveDeviceByIdOrKey(req.params.deviceId, req.body, req.headers)
    if (error) {
      return res.status(error.status).json({ success: false, message: error.message })
    }

    device.status = 'online'
    device.connectionType = String(req.body.connectionType || device.connectionType || 'socket').trim().toLowerCase()
    device.connectedAt = device.connectedAt || new Date()
    device.disconnectedAt = null
    device.lastSeen = new Date()
    device.batteryLevel = clamp(req.body.batteryLevel, 0, 100) ?? device.batteryLevel
    device.signalStrength = clamp(req.body.signalStrength, 0, 100) ?? device.signalStrength
    device.telemetry = {
      ...(device.telemetry || {}),
      ...pickTelemetry(req.body.telemetry),
      message: req.body.message || device.telemetry?.message || 'Connected',
    }
    await device.save()

    emitDeviceEvent('device_connected', device)
    res.json({ success: true, data: serializeDevice(device) })
  } catch (error) {
    next(error)
  }
})

// POST /api/iot/devices/:deviceId/heartbeat
router.post('/devices/:deviceId/heartbeat', async (req, res, next) => {
  try {
    const { device, error } = await resolveDeviceByIdOrKey(req.params.deviceId, req.body, req.headers)
    if (error) {
      return res.status(error.status).json({ success: false, message: error.message })
    }

    device.status = 'online'
    device.batteryLevel = clamp(req.body.batteryLevel, 0, 100) ?? device.batteryLevel
    device.signalStrength = clamp(req.body.signalStrength, 0, 100) ?? device.signalStrength
    device.telemetry = {
      ...(device.telemetry || {}),
      ...pickTelemetry(req.body.telemetry),
    }
    device.lastSeen = new Date()
    await device.save()

    emitDeviceEvent('device_heartbeat', device)
    res.json({ success: true, data: serializeDevice(device) })
  } catch (error) {
    next(error)
  }
})

// POST /api/iot/devices/:deviceId/telemetry
router.post('/devices/:deviceId/telemetry', async (req, res, next) => {
  try {
    const { device, error } = await resolveDeviceByIdOrKey(req.params.deviceId, req.body, req.headers)
    if (error) {
      return res.status(error.status).json({ success: false, message: error.message })
    }

    const telemetry = pickTelemetry(req.body.telemetry)
    if (req.body.batteryLevel !== undefined) {
      device.batteryLevel = clamp(req.body.batteryLevel, 0, 100) ?? device.batteryLevel
      telemetry.batteryLevel = device.batteryLevel
    }
    if (req.body.signalStrength !== undefined) {
      device.signalStrength = clamp(req.body.signalStrength, 0, 100) ?? device.signalStrength
      telemetry.signalStrength = device.signalStrength
    }

    device.telemetry = {
      ...(device.telemetry || {}),
      ...telemetry,
      message: req.body.message || device.telemetry?.message || 'Telemetry updated',
    }
    device.status = req.body.status || 'online'
    device.lastSeen = new Date()
    await device.save()

    // Store telemetry in time-series log
    await TelemetryLog.create({
      deviceId: device.deviceId,
      device: device._id,
      data: telemetry,
      batteryLevel: device.batteryLevel,
      signalStrength: device.signalStrength,
    }).catch((err) => console.error('Telemetry log error:', err.message))

    emitDeviceEvent('device_telemetry', device, { telemetry: device.telemetry })
    await processSensorAlerts(device, device.telemetry)
    res.json({ success: true, data: serializeDevice(device) })
  } catch (error) {
    next(error)
  }
})

// POST /api/iot/devices/:deviceId/disconnect
router.post('/devices/:deviceId/disconnect', async (req, res, next) => {
  try {
    const { device, error } = await resolveDeviceByIdOrKey(req.params.deviceId, req.body, req.headers)
    if (error) {
      return res.status(error.status).json({ success: false, message: error.message })
    }

    device.status = 'offline'
    device.lastSeen = new Date()
    device.disconnectedAt = new Date()
    await device.save()

    emitDeviceEvent('device_disconnected', device)
    res.json({ success: true, data: serializeDevice(device) })
  } catch (error) {
    next(error)
  }
})

// ═══════════════════════════════════════════════════════
// POST /api/iot/esp32/data — ESP32 Data Ingestion Endpoint
// ═══════════════════════════════════════════════════════
// Public endpoint for ESP32 boards to send sensor data.
// Authenticates via x-device-key header.
//
// Expected JSON:
// {
//   "esp32_id": "ESP32_001",
//   "location": "SmartCity_Zone_A",
//   "data": {
//     "temperature": 30.5,
//     "humidity": 60,
//     "mq135": 1500,
//     "ldr": 200,
//     "voltage": 12.4,
//     "distance": 25,
//     "ir1": 0,
//     "ir2": 1
//   }
// }
router.post('/esp32/data', async (req, res, next) => {
  try {
    const rawDeviceId = req.body.esp32_id || req.body.deviceId || req.body.device_id
    const location = req.body.location
    const data = extractEsp32SensorData(req.body)

    if (!data) {
      return res.status(400).json({ success: false, message: 'data object is required.' })
    }

    // Match by deviceId + key first, then fall back to matching whichever registered device owns the security key
    const { device, error } = await resolveDeviceByIdOrKey(rawDeviceId, req.body, req.headers, {
      allowKeyOnlyFallback: true,
    })
    if (error) {
      return res.status(error.status).json({ success: false, message: error.message })
    }

    // Build telemetry from ALL data fields (auto-detect sensors + normalize legacy aliases)
    const telemetry = normalizeSensorPayload(data)

    // Update device
    device.status = 'online'
    device.lastSeen = new Date()
    device.connectedAt = device.connectedAt || new Date()
    device.disconnectedAt = null
    device.telemetry = {
      ...normalizeSensorPayload(device.telemetry || {}),
      ...telemetry,
    }
    if (location) {
      const normalizedZone = String(location).trim().toLowerCase()
      if (['north', 'south', 'east', 'west', 'central'].includes(normalizedZone)) {
        device.zone = normalizedZone
        if (!device.location) {
          device.location = location
        }
      } else {
        device.location = String(location).trim()
      }
    }
    await device.save()

    // Store in telemetry log
    await TelemetryLog.create({
      deviceId: device.deviceId,
      device: device._id,
      data: telemetry,
      batteryLevel: device.batteryLevel,
      signalStrength: device.signalStrength,
    }).catch((err) => console.error('Telemetry log error:', err.message))

    // Broadcast normalized live telemetry to dashboard
    emitDeviceEvent('device_telemetry', device, { telemetry: device.telemetry })

    const io = getIo()
    const integrations = []

    // Evaluate 8-sensor threshold/anomaly rules and emit real-time alerts
    const triggeredAlerts = await processSensorAlerts(device, telemetry)
    if (triggeredAlerts.length > 0) {
      integrations.push(`alerts:${triggeredAlerts.length}`)
    }

    // ═══ INTEGRATION 1: Ultrasonic Distance → Bin Fill Level ═══
    // Empty bin = ~7.5 cm (max distance), Full bin = 0 cm
    if (telemetry.ultrasonic !== undefined && telemetry.ultrasonic !== null) {
      try {
        const Bin = require('../models/Bin')
        const BIN_EMPTY_DISTANCE = 7.5 // cm when bin is fully empty
        const rawDistance = Number(telemetry.ultrasonic)
        const clampedDistance = Math.max(0, Math.min(BIN_EMPTY_DISTANCE, rawDistance))
        const fillLevel = Math.round(((BIN_EMPTY_DISTANCE - clampedDistance) / BIN_EMPTY_DISTANCE) * 100)

        // Find the nearest bin to this device's coordinates, or fallback to latest bin
        let bin = null
        if (device.coordinates?.lat && device.coordinates?.lng) {
          const bins = await Bin.find().lean()
          let minDist = Infinity
          for (const b of bins) {
            const dLat = b.latitude - device.coordinates.lat
            const dLng = b.longitude - device.coordinates.lng
            const dist = Math.sqrt(dLat * dLat + dLng * dLng)
            if (dist < minDist) { minDist = dist; bin = b }
          }
          if (minDist > 0.005) bin = null
        }

        if (!bin) {
          bin = await Bin.findOne().sort({ updated_at: -1 }).lean()
        }

        if (bin) {
          const binDoc = await Bin.findById(bin._id)
          binDoc.fill_level = fillLevel
          await binDoc.save()
          integrations.push(`bin:${binDoc.name}→${fillLevel}%`)

          if (io) {
            const allBins = await Bin.find().sort({ fill_level: -1 }).lean()
            io.emit('bins:update', allBins)
          }
          console.log(`🗑️ ESP32 → Bin "${binDoc.name}" fill: ${fillLevel}% (ultrasonic: ${rawDistance}cm)`)
        }
      } catch (binErr) {
        console.error('ESP32→Bin integration error:', binErr.message)
      }
    }

    // ═══ INTEGRATION 2: Temp/Humidity/MQ135/LDR → Weather Zone Data ═══
    if (
      telemetry.temperature !== undefined ||
      telemetry.humidity !== undefined ||
      telemetry.mq135 !== undefined ||
      telemetry.ldr !== undefined
    ) {
      try {
        const WeatherData = require('../models/WeatherData')
        const mq135ToAqi = (raw) => {
          if (raw <= 500) return Math.round((raw / 500) * 50)
          if (raw <= 1500) return Math.round(50 + ((raw - 500) / 1000) * 100)
          return Math.round(150 + ((raw - 1500) / 2500) * 350)
        }

        const ldrRaw = telemetry.ldr !== undefined ? Number(telemetry.ldr) : null
        const weatherReading = {
          esp32_id: device.deviceId,
          zone: device.zone || 'central',
          temperature: telemetry.temperature !== undefined ? Number(telemetry.temperature) : null,
          humidity: telemetry.humidity !== undefined ? Number(telemetry.humidity) : null,
          aqi: telemetry.mq135 !== undefined ? mq135ToAqi(Number(telemetry.mq135)) : null,
          light_level: ldrRaw,
          timestamp: new Date()
        }

        Object.keys(weatherReading).forEach(k => {
          if (weatherReading[k] === null) delete weatherReading[k]
        })

        await WeatherData.create(weatherReading)
        integrations.push(`weather:${weatherReading.zone}`)

        if (io) {
          const registeredDevs = await IoTDevice.find({}, { deviceId: 1 }).lean()
          const registeredIds = registeredDevs.map(d => d.deviceId)

          const devices = await WeatherData.aggregate([
            { $match: { esp32_id: { $in: registeredIds } } },
            { $sort: { timestamp: -1 } },
            { $group: {
              _id: '$esp32_id',
              zone: { $first: '$zone' },
              temperature: { $first: '$temperature' },
              humidity: { $first: '$humidity' },
              aqi: { $first: '$aqi' },
              light_level: { $first: '$light_level' },
              is_daytime: { $first: '$is_daytime' },
              timestamp: { $first: '$timestamp' }
            }},
            { $sort: { _id: 1 } }
          ])
          io.emit('weather:zone-update', devices.map(d => ({
            zone: d.zone, esp32_id: d._id,
            temperature: d.temperature, humidity: d.humidity,
            aqi: d.aqi, light_level: d.light_level,
            is_daytime: d.is_daytime, timestamp: d.timestamp
          })))
        }
      } catch (weatherErr) {
        console.error('ESP32→Weather integration error:', weatherErr.message)
      }
    }

    // ═══ INTEGRATION 3: IR sensors → Smart Parking Slots & Motion telemetry ═══
    if (telemetry.irSensor1 !== undefined || telemetry.irSensor2 !== undefined) {
      integrations.push(`ir:irSensor1=${telemetry.irSensor1 ?? '-'},irSensor2=${telemetry.irSensor2 ?? '-'}`)
      try {
        const ParkingLocation = require('../models/ParkingLocation')
        const ParkingSlot = require('../models/ParkingSlot')

        // Find nearest active parking location to this ESP32, or fallback to latest active parking
        const activeLocations = await ParkingLocation.find({ isActive: true }).sort({ createdAt: -1 }).lean()
        let parking = activeLocations[0] || null
        if (activeLocations.length > 1 && device.coordinates?.lat != null && device.coordinates?.lng != null) {
          let minDist = Infinity
          for (const loc of activeLocations) {
            const dLat = loc.latitude - device.coordinates.lat
            const dLng = loc.longitude - device.coordinates.lng
            const dist = Math.sqrt(dLat * dLat + dLng * dLng)
            if (dist < minDist) {
              minDist = dist
              parking = loc
            }
          }
        }

        if (parking) {
          const slots = await ParkingSlot.find({ parkingId: parking._id }).sort({ slotNumber: 1 })
          const sensorValues = [telemetry.irSensor1, telemetry.irSensor2]
          const now = new Date()

          for (let idx = 0; idx < 2 && idx < slots.length; idx++) {
            const irVal = sensorValues[idx]
            if (irVal === undefined || irVal === null) continue
            const slot = slots[idx]
            const isOccupied = Number(irVal) === 1
            const nextStatus = isOccupied ? 'occupied' : 'available'

            // Preserve active booking or non-expired reservation lock while slot is still empty
            if (!isOccupied && (slot.currentBookingId || (slot.status === 'reserved' && slot.lockedUntil && slot.lockedUntil > now))) {
              continue
            }

            if (slot.status !== nextStatus) {
              slot.status = nextStatus
              if (!isOccupied) {
                slot.lockedBy = null
                slot.lockedUntil = null
              }
              await slot.save()

              const parkingIdStr = parking._id.toString()
              if (io) {
                const eventPayload = {
                  slotId: slot._id,
                  slotNumber: slot.slotNumber,
                  vehicleType: slot.vehicleType,
                  status: slot.status,
                  source: 'esp32',
                }
                io.to(`parking:${parkingIdStr}`).emit('parking:slot_update', eventPayload)
                io.emit('parking:global_update', { parkingId: parkingIdStr, ...eventPayload })
              }
              integrations.push(`parking:${slot.slotNumber}→${slot.status}`)
            }
          }
        }
      } catch (parkingErr) {
        console.error('ESP32→Parking integration error:', parkingErr.message)
      }
    }

    // ═══ INTEGRATION 4: LDR + Voltage → Area Street Lights ═══
    if (telemetry.ldr !== undefined || telemetry.voltage !== undefined) {
      if (telemetry.voltage !== undefined) {
        integrations.push(`voltage:${telemetry.voltage}V`)
      }
      try {
        const LightingData = require('../models/LightingData')
        const allLights = await LightingData.find()
        let areaLights = []

        if (device.coordinates?.lat != null && device.coordinates?.lng != null) {
          areaLights = allLights.filter((l) => {
            if (l.coordinates?.lat == null || l.coordinates?.lng == null) return false
            const dLat = l.coordinates.lat - device.coordinates.lat
            const dLng = l.coordinates.lng - device.coordinates.lng
            return Math.sqrt(dLat * dLat + dLng * dLng) <= 0.012
          })
        }
        if (areaLights.length === 0) {
          areaLights = allLights.filter((l) => l.zone === (device.zone || 'central'))
        }

        let updatedLights = 0
        const darkThreshold = SENSORS.ldr?.thresholds?.darkThreshold ?? 400
        const warnLowV = SENSORS.voltage?.thresholds?.warnLow ?? 3.0
        const warnHighV = SENSORS.voltage?.thresholds?.warnHigh ?? 14.5

        for (const light of areaLights) {
          let changed = false

          if (telemetry.ldr !== undefined && light.autoMode) {
            const nextStatus = Number(telemetry.ldr) <= darkThreshold ? 'on' : 'off'
            const nextBrightness = nextStatus === 'on' ? 100 : 0
            if (light.status !== nextStatus || light.brightness !== nextBrightness) {
              light.status = nextStatus
              light.brightness = nextBrightness
              changed = true
            }
          }

          if (telemetry.voltage !== undefined) {
            const v = Number(telemetry.voltage)
            if (Number.isFinite(v)) {
              if (v < warnLowV || v > warnHighV) {
                if (!light.faultDetected || light.faultType !== 'power-issue') {
                  light.faultDetected = true
                  light.faultType = 'power-issue'
                  changed = true
                }
              } else if (light.faultDetected && light.faultType === 'power-issue') {
                light.faultDetected = false
                light.faultType = 'none'
                changed = true
              }
            }
          }

          if (changed) {
            await light.save()
            updatedLights++
          }
        }

        if (updatedLights > 0) {
          integrations.push(`lighting:${updatedLights}updated`)
          if (io) {
            io.emit('lighting:update', {
              zone: device.zone || 'central',
              esp32_id: device.deviceId,
              updated: updatedLights,
            })
          }
        }
      } catch (lightErr) {
        console.error('ESP32→Lighting integration error:', lightErr.message)
      }
    }

    // Detect connected sensors for response
    const detectedSensors = Object.keys(telemetry).filter(k => k !== 'message')

    res.json({
      success: true,
      message: 'Data received successfully.',
      device: {
        id: device.deviceId,
        name: device.name,
        status: device.status,
        lastSeen: device.lastSeen,
      },
      detectedSensors,
      receivedFields: Object.keys(telemetry).length,
      integrations,
    })
  } catch (error) {
    next(error)
  }
})

// POST /api/iot/devices/:deviceId/rotate-key — Rotate board API key (Admin only)
router.post('/devices/:deviceId/rotate-key', auth, roleCheck('admin'), async (req, res, next) => {
  try {
    const device = await IoTDevice.findOne({ deviceId: normalizeDeviceId(req.params.deviceId) })
    if (!device) {
      return res.status(404).json({ success: false, message: 'Device not found.' })
    }
    const newRawKey = crypto.randomBytes(12).toString('hex')
    device.connectionKeyHash = newRawKey
    await device.save()

    await ActivityLog.create({
      userId: req.user.id,
      userName: req.user.name,
      action: 'Rotated IoT Device Key',
      module: 'iot',
      details: `Rotated API key for ${device.name} (${device.deviceId})`,
    })

    res.json({
      success: true,
      connectionKey: newRawKey,
      message: `API key rotated for ${device.deviceId}. Save it now — it won't be shown again.`,
    })
  } catch (error) {
    next(error)
  }
})

// DELETE /api/iot/devices/:deviceId — Remove a device (Admin only)
router.delete('/devices/:deviceId', auth, roleCheck('admin'), async (req, res, next) => {
  try {
    const device = await IoTDevice.findOne({
      deviceId: normalizeDeviceId(req.params.deviceId),
    })
    if (!device) {
      return res.status(404).json({ success: false, message: 'Device not found.' })
    }

    const deviceName = device.name
    const deviceId = device.deviceId
    await IoTDevice.deleteOne({ _id: device._id })

    // Clean up telemetry logs
    await TelemetryLog.deleteMany({ deviceId }).catch(() => {})

    await ActivityLog.create({
      userId: req.user.id,
      userName: req.user.name,
      action: 'Removed IoT Device',
      module: 'iot',
      details: `Removed ${deviceName} (${deviceId})`,
    })

    emitDeviceEvent('device_removed', { ...device.toObject(), status: 'removed' })

    res.json({ success: true, message: `Device "${deviceName}" removed.` })
  } catch (error) {
    next(error)
  }
})

module.exports = router
