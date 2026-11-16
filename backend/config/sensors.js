/**
 * Single Source of Truth for the 8 Canonical ESP32 Sensors.
 * Defines canonical keys, accepted firmware aliases, display metadata, and default alert thresholds.
 */

const SENSORS = {
  temperature: {
    key: 'temperature',
    label: 'Temperature',
    unit: '°C',
    icon: '🌡️',
    type: 'number',
    aliases: ['temperature', 'temp'],
    thresholds: { warnHigh: 38, criticalHigh: 42, warnLow: 5 },
  },
  humidity: {
    key: 'humidity',
    label: 'Humidity',
    unit: '%',
    icon: '💧',
    type: 'number',
    aliases: ['humidity', 'hum'],
    thresholds: { warnHigh: 85, warnLow: 15 },
  },
  mq135: {
    key: 'mq135',
    label: 'MQ135 Air Quality',
    unit: 'ppm',
    icon: '🌫️',
    type: 'number',
    aliases: ['mq135', 'airQuality', 'air_quality'],
    thresholds: { warnHigh: 1000, criticalHigh: 2000 },
  },
  ldr: {
    key: 'ldr',
    label: 'LDR Light',
    unit: 'lux',
    icon: '☀️',
    type: 'number',
    aliases: ['ldr', 'light', 'light_level'],
    thresholds: { warnLow: 20, darkThreshold: 400 },
  },
  voltage: {
    key: 'voltage',
    label: 'Voltage',
    unit: 'V',
    icon: '⚡',
    type: 'number',
    aliases: ['voltage', 'volt'],
    thresholds: { criticalLow: 0.5, warnLow: 3.0, warnHigh: 14.5 },
  },
  ultrasonic: {
    key: 'ultrasonic',
    label: 'Ultrasonic',
    unit: 'cm',
    icon: '📏',
    type: 'number',
    aliases: ['ultrasonic', 'distance', 'dist'],
    thresholds: { criticalLow: 2, warnLow: 5, maxEmptyCm: 7.5 },
  },
  irSensor1: {
    key: 'irSensor1',
    label: 'IR Sensor 1',
    unit: '',
    icon: '🔴',
    type: 'binary',
    statusLabels: { 1: 'Detected', 0: 'Clear' },
    aliases: ['irSensor1', 'ir1', 'ir_1'],
    thresholds: { triggerValue: 1 },
  },
  irSensor2: {
    key: 'irSensor2',
    label: 'IR Sensor 2',
    unit: '',
    icon: '🔴',
    type: 'binary',
    statusLabels: { 1: 'Detected', 0: 'Clear' },
    aliases: ['irSensor2', 'ir2', 'ir_2'],
    thresholds: { triggerValue: 1 },
  },
}

const SENSOR_ORDER = [
  'temperature',
  'humidity',
  'mq135',
  'ldr',
  'voltage',
  'ultrasonic',
  'irSensor1',
  'irSensor2',
]

// Build fast alias -> canonical lookup
const ALIAS_TO_CANONICAL = {}
for (const key of SENSOR_ORDER) {
  for (const alias of SENSORS[key].aliases) {
    ALIAS_TO_CANONICAL[alias] = key
  }
}

/**
 * Normalize raw ESP32 or legacy telemetry object into canonical keys,
 * preserving any extra custom fields while removing redundant aliases.
 */
function normalizeSensorPayload(raw = {}) {
  if (!raw || typeof raw !== 'object') return {}
  const result = {}

  for (const [k, v] of Object.entries(raw)) {
    if (v === undefined || v === null || v === '') continue
    const canonical = ALIAS_TO_CANONICAL[k] || k

    if (SENSORS[canonical]) {
      if (SENSORS[canonical].type === 'binary') {
        const num = Number(v)
        result[canonical] = num ? 1 : 0
      } else {
        const num = Number(v)
        result[canonical] = Number.isFinite(num) ? num : v
      }
    } else {
      result[canonical] = v
    }
  }

  return result
}

/**
 * Evaluate threshold/anomaly rules for all 8 sensors.
 * Returns an array of alert descriptors { sensorKey, type, priority, title, message }.
 */
function evaluateSensorAlerts(device, telemetry = {}) {
  const alerts = []
  const devLabel = `${device.name} (${device.deviceId})`

  if (typeof telemetry.temperature === 'number') {
    const t = telemetry.temperature
    if (t >= SENSORS.temperature.thresholds.criticalHigh) {
      alerts.push({
        sensorKey: 'temperature',
        type: 'critical',
        priority: 'critical',
        title: `🔥 Extreme Heat: ${device.name}`,
        message: `${devLabel} reported ${t}°C (threshold ≥ ${SENSORS.temperature.thresholds.criticalHigh}°C).`,
      })
    } else if (t >= SENSORS.temperature.thresholds.warnHigh) {
      alerts.push({
        sensorKey: 'temperature',
        type: 'warning',
        priority: 'high',
        title: `🌡️ High Temperature: ${device.name}`,
        message: `${devLabel} reported ${t}°C (threshold ≥ ${SENSORS.temperature.thresholds.warnHigh}°C).`,
      })
    } else if (t <= SENSORS.temperature.thresholds.warnLow) {
      alerts.push({
        sensorKey: 'temperature',
        type: 'warning',
        priority: 'medium',
        title: `❄️ Low Temperature: ${device.name}`,
        message: `${devLabel} dropped to ${t}°C.`,
      })
    }
  }

  if (typeof telemetry.humidity === 'number') {
    const h = telemetry.humidity
    if (h >= SENSORS.humidity.thresholds.warnHigh) {
      alerts.push({
        sensorKey: 'humidity',
        type: 'warning',
        priority: 'medium',
        title: `💧 High Humidity: ${device.name}`,
        message: `${devLabel} humidity reached ${h}%.`,
      })
    }
  }

  if (typeof telemetry.mq135 === 'number') {
    const ppm = telemetry.mq135
    if (ppm >= SENSORS.mq135.thresholds.criticalHigh) {
      alerts.push({
        sensorKey: 'mq135',
        type: 'critical',
        priority: 'critical',
        title: `☣️ Hazardous Air Quality: ${device.name}`,
        message: `${devLabel} MQ135 reading is ${ppm} ppm (critical ≥ ${SENSORS.mq135.thresholds.criticalHigh} ppm).`,
      })
    } else if (ppm >= SENSORS.mq135.thresholds.warnHigh) {
      alerts.push({
        sensorKey: 'mq135',
        type: 'warning',
        priority: 'high',
        title: `🌫️ Poor Air Quality: ${device.name}`,
        message: `${devLabel} MQ135 reading is ${ppm} ppm (warning ≥ ${SENSORS.mq135.thresholds.warnHigh} ppm).`,
      })
    }
  }

  if (typeof telemetry.ldr === 'number') {
    const lux = telemetry.ldr
    if (lux <= SENSORS.ldr.thresholds.warnLow) {
      alerts.push({
        sensorKey: 'ldr',
        type: 'warning',
        priority: 'medium',
        title: `🌙 Low Light / Darkness: ${device.name}`,
        message: `${devLabel} LDR reading is ${lux} lux (≤ ${SENSORS.ldr.thresholds.warnLow} lux). Check street lighting.`,
      })
    }
  }

  if (typeof telemetry.voltage === 'number') {
    const v = telemetry.voltage
    if (v <= SENSORS.voltage.thresholds.criticalLow) {
      alerts.push({
        sensorKey: 'voltage',
        type: 'critical',
        priority: 'critical',
        title: `⚡ Power Outage (0V): ${device.name}`,
        message: `${devLabel} voltage dropped to ${v}V — possible power failure.`,
      })
    } else if (v < SENSORS.voltage.thresholds.warnLow) {
      alerts.push({
        sensorKey: 'voltage',
        type: 'warning',
        priority: 'high',
        title: `🔋 Low Voltage: ${device.name}`,
        message: `${devLabel} voltage is low at ${v}V (< ${SENSORS.voltage.thresholds.warnLow}V).`,
      })
    } else if (v > SENSORS.voltage.thresholds.warnHigh) {
      alerts.push({
        sensorKey: 'voltage',
        type: 'warning',
        priority: 'high',
        title: `⚡ Over-Voltage Spike: ${device.name}`,
        message: `${devLabel} voltage spiked to ${v}V (> ${SENSORS.voltage.thresholds.warnHigh}V).`,
      })
    }
  }

  if (typeof telemetry.ultrasonic === 'number') {
    const cm = telemetry.ultrasonic
    if (cm <= SENSORS.ultrasonic.thresholds.criticalLow) {
      alerts.push({
        sensorKey: 'ultrasonic',
        type: 'critical',
        priority: 'critical',
        title: `📏 Bin Overflow / Proximity Critical: ${device.name}`,
        message: `${devLabel} ultrasonic distance is ${cm} cm (≤ ${SENSORS.ultrasonic.thresholds.criticalLow} cm).`,
      })
    } else if (cm <= SENSORS.ultrasonic.thresholds.warnLow) {
      alerts.push({
        sensorKey: 'ultrasonic',
        type: 'warning',
        priority: 'medium',
        title: `📏 Bin Near Full / Proximity Alert: ${device.name}`,
        message: `${devLabel} ultrasonic distance is ${cm} cm.`,
      })
    }
  }

  if (telemetry.irSensor1 === 1) {
    alerts.push({
      sensorKey: 'irSensor1',
      type: 'info',
      priority: 'low',
      title: `🔴 IR Sensor 1 Triggered: ${device.name}`,
      message: `${devLabel} IR Sensor 1 detected object/motion (1).`,
    })
  }

  if (telemetry.irSensor2 === 1) {
    alerts.push({
      sensorKey: 'irSensor2',
      type: 'info',
      priority: 'low',
      title: `🔴 IR Sensor 2 Triggered: ${device.name}`,
      message: `${devLabel} IR Sensor 2 detected object/motion (1).`,
    })
  }

  return alerts
}

/**
 * Format a compact text summary of a device's 8 sensors for AI context.
 */
function formatSensorSummary(telemetry = {}) {
  const norm = normalizeSensorPayload(telemetry)
  const parts = []
  for (const key of SENSOR_ORDER) {
    if (norm[key] === undefined) continue
    const meta = SENSORS[key]
    if (meta.type === 'binary') {
      const label = meta.statusLabels[norm[key]] || String(norm[key])
      parts.push(`${meta.label}: ${label} (${norm[key]})`)
    } else {
      parts.push(`${meta.label}: ${norm[key]}${meta.unit ? ' ' + meta.unit : ''}`)
    }
  }
  return parts.join(', ')
}

const SensorConfig = require('../models/SensorConfig')

/**
 * Load persisted sensor thresholds from MongoDB into memory on startup.
 */
async function loadSensorThresholdsFromDB() {
  try {
    const configs = await SensorConfig.find().lean()
    for (const cfg of configs) {
      const sensor = SENSORS[cfg.sensorKey]
      if (!sensor || !cfg.thresholds || typeof cfg.thresholds !== 'object') continue
      for (const [k, v] of Object.entries(cfg.thresholds)) {
        if (k in sensor.thresholds) {
          const num = Number(v)
          if (Number.isFinite(num)) sensor.thresholds[k] = num
        }
      }
    }
    if (configs.length > 0) {
      console.log(`⚙️ Loaded ${configs.length} persisted sensor threshold config(s) from MongoDB`)
    }
  } catch (err) {
    console.error('Failed to load sensor thresholds from MongoDB:', err.message)
  }
}

/**
 * Update thresholds for a canonical sensor and persist to MongoDB (admin only).
 */
async function updateSensorThresholds(sensorKey, newThresholds = {}, userId = null) {
  const sensor = SENSORS[sensorKey]
  if (!sensor || typeof newThresholds !== 'object') return null
  for (const [k, v] of Object.entries(newThresholds)) {
    if (k in sensor.thresholds) {
      const num = Number(v)
      if (Number.isFinite(num)) {
        sensor.thresholds[k] = num
      }
    }
  }
  await SensorConfig.findOneAndUpdate(
    { sensorKey },
    { $set: { thresholds: { ...sensor.thresholds }, updatedBy: userId || null } },
    { upsert: true, new: true }
  )
  return sensor.thresholds
}

module.exports = {
  SENSORS,
  SENSOR_ORDER,
  normalizeSensorPayload,
  evaluateSensorAlerts,
  formatSensorSummary,
  loadSensorThresholdsFromDB,
  updateSensorThresholds,
}
