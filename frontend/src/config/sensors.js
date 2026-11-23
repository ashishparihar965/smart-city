/**
 * Shared 8-Sensor Metadata, Alias Normalizer, Thresholds & Formatters
 * Mirrors backend/config/sensors.js
 */

export const SENSORS = {
  temperature: {
    key: 'temperature',
    name: 'Temperature',
    unit: '°C',
    icon: '🌡️',
    type: 'number',
    color: '#ef4444',
    aliases: ['temperature', 'temp'],
    thresholds: { warnHigh: 38, criticalHigh: 42, warnLow: 5 },
    thresholdText: 'Warn ≥ 38°C, Critical ≥ 42°C, Low ≤ 5°C',
  },
  humidity: {
    key: 'humidity',
    name: 'Humidity',
    unit: '%',
    icon: '💧',
    type: 'number',
    color: '#3b82f6',
    aliases: ['humidity', 'hum'],
    thresholds: { warnHigh: 85, warnLow: 15 },
    thresholdText: 'High ≥ 85%, Low ≤ 15%',
  },
  mq135: {
    key: 'mq135',
    name: 'MQ135 Air Quality',
    unit: 'ppm',
    icon: '🌫️',
    type: 'number',
    color: '#a855f7',
    aliases: ['mq135', 'airQuality', 'air_quality'],
    thresholds: { warnHigh: 1000, criticalHigh: 2000 },
    thresholdText: 'Warn ≥ 1000 ppm, Critical ≥ 2000 ppm',
  },
  ldr: {
    key: 'ldr',
    name: 'LDR Light',
    unit: 'lux',
    icon: '☀️',
    type: 'number',
    color: '#f59e0b',
    aliases: ['ldr', 'light', 'light_level'],
    thresholds: { warnLow: 20, darkThreshold: 400 },
    thresholdText: 'Low Light ≤ 20 lux',
  },
  voltage: {
    key: 'voltage',
    name: 'Voltage',
    unit: 'V',
    icon: '⚡',
    type: 'number',
    color: '#10b981',
    aliases: ['voltage', 'volt'],
    thresholds: { criticalLow: 0.5, warnLow: 3.0, warnHigh: 14.5 },
    thresholdText: 'Critical ≤ 0.5V, Low < 3.0V, High > 14.5V',
  },
  ultrasonic: {
    key: 'ultrasonic',
    name: 'Ultrasonic',
    unit: 'cm',
    icon: '📏',
    type: 'number',
    color: '#06b6d4',
    aliases: ['ultrasonic', 'distance', 'dist'],
    thresholds: { criticalLow: 2, warnLow: 5, maxEmptyCm: 7.5 },
    thresholdText: 'Critical ≤ 2 cm, Warn ≤ 5 cm',
  },
  irSensor1: {
    key: 'irSensor1',
    name: 'IR Sensor 1',
    unit: '',
    icon: '🔴',
    type: 'binary',
    color: '#ec4899',
    statusLabels: { 1: 'Detected', 0: 'Clear' },
    aliases: ['irSensor1', 'ir1', 'ir_1'],
    thresholds: { triggerValue: 1 },
    thresholdText: 'Binary: 1 = Detected, 0 = Clear',
  },
  irSensor2: {
    key: 'irSensor2',
    name: 'IR Sensor 2',
    unit: '',
    icon: '🔴',
    type: 'binary',
    color: '#f97316',
    statusLabels: { 1: 'Detected', 0: 'Clear' },
    aliases: ['irSensor2', 'ir2', 'ir_2'],
    thresholds: { triggerValue: 1 },
    thresholdText: 'Binary: 1 = Detected, 0 = Clear',
  },
}

export const SENSOR_ORDER = [
  'temperature',
  'humidity',
  'mq135',
  'ldr',
  'voltage',
  'ultrasonic',
  'irSensor1',
  'irSensor2',
]

const EXTRA_SENSORS = {
  pressure: { name: 'Pressure', icon: '🔵', unit: 'hPa' },
  soil_moisture: { name: 'Soil Moisture', icon: '🌱', unit: '%' },
  gas: { name: 'Gas Sensor', icon: '💨', unit: 'ppm' },
  sound: { name: 'Sound', icon: '🔊', unit: 'dB' },
  rain: { name: 'Rain', icon: '🌧️', unit: '' },
  motion: { name: 'PIR Motion', icon: '🚶', unit: '' },
  aqi: { name: 'AQI', icon: '🌬️', unit: '' },
}

const ALIAS_TO_CANONICAL = {}
for (const key of SENSOR_ORDER) {
  for (const alias of SENSORS[key].aliases) {
    ALIAS_TO_CANONICAL[alias] = key
  }
}

export const normalizeTelemetry = (telemetry = {}) => {
  if (!telemetry || typeof telemetry !== 'object') return {}
  const out = {}
  for (const [k, v] of Object.entries(telemetry)) {
    if (v === undefined || v === null || v === '') continue
    const canonical = ALIAS_TO_CANONICAL[k] || k
    if (SENSORS[canonical]) {
      const num = Number(v)
      if (SENSORS[canonical].type === 'binary') {
        out[canonical] = num ? 1 : 0
      } else {
        out[canonical] = Number.isFinite(num) ? num : v
      }
    } else {
      out[canonical] = v
    }
  }
  return out
}

export const getSensorAlertLevel = (key, value) => {
  const meta = SENSORS[key]
  if (!meta || value === undefined || value === null) return null
  const t = meta.thresholds
  const num = Number(value)
  if (!Number.isFinite(num)) return null

  if (key === 'temperature') {
    if (num >= t.criticalHigh) return 'critical'
    if (num >= t.warnHigh || num <= t.warnLow) return 'warning'
  } else if (key === 'humidity') {
    if (num >= t.warnHigh || num <= t.warnLow) return 'warning'
  } else if (key === 'mq135') {
    if (num >= t.criticalHigh) return 'critical'
    if (num >= t.warnHigh) return 'warning'
  } else if (key === 'ldr') {
    if (num <= t.warnLow) return 'warning'
  } else if (key === 'voltage') {
    if (num <= t.criticalLow) return 'critical'
    if (num < t.warnLow || num > t.warnHigh) return 'warning'
  } else if (key === 'ultrasonic') {
    if (num <= t.criticalLow) return 'critical'
    if (num <= t.warnLow) return 'warning'
  }
  return null
}

export const formatSensorValue = (key, value) => {
  const meta = SENSORS[key]
  if (meta?.type === 'binary') {
    const bit = Number(value) ? 1 : 0
    return `${meta.statusLabels[bit]} (${bit})`
  }
  return typeof value === 'number' ? String(value) : String(value ?? '')
}

export const detectSensors = (telemetry) => {
  const norm = normalizeTelemetry(telemetry)
  const ordered = []
  const seen = new Set()

  for (const key of SENSOR_ORDER) {
    if (norm[key] !== undefined) {
      seen.add(key)
      ordered.push({
        ...SENSORS[key],
        key,
        value: norm[key],
        formatted: formatSensorValue(key, norm[key]),
        alertLevel: getSensorAlertLevel(key, norm[key]),
      })
    }
  }

  for (const [key, val] of Object.entries(norm)) {
    if (key === 'message' || seen.has(key)) continue
    const extra = EXTRA_SENSORS[key] || { name: key, icon: '📡', unit: '' }
    ordered.push({
      ...extra,
      key,
      type: 'number',
      value: val,
      formatted: String(val),
      alertLevel: null,
    })
  }

  return ordered
}
