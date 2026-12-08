const path = require('path')
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') })
const mongoose = require('mongoose')
const bcrypt = require('bcryptjs')
const User = require('../models/User')
const TrafficSignal = require('../models/TrafficSignal')
const TrafficSimulation = require('../models/TrafficSimulation')
const Bin = require('../models/Bin')
const WaterData = require('../models/WaterData')
const LightingData = require('../models/LightingData')
const IoTDevice = require('../models/IoTDevice')
const Incident = require('../models/Incident')
const Alert = require('../models/Alert')
const ActivityLog = require('../models/ActivityLog')
const Complaint = require('../models/Complaint')
const ParkingLocation = require('../models/ParkingLocation')
const ParkingSlot = require('../models/ParkingSlot')
const Booking = require('../models/Booking')
const Payment = require('../models/Payment')
const TelemetryLog = require('../models/TelemetryLog')
const WeatherData = require('../models/WeatherData')
const parkingService = require('../services/parkingService')

const zones = ['north', 'south', 'east', 'west', 'central']
const BASE_COORDINATES = { lat: 22.7388, lng: 75.8904 }
const zoneCoordinateBias = {
  north: { lat: 0.02, lng: 0 },
  south: { lat: -0.02, lng: 0 },
  east: { lat: 0, lng: 0.02 },
  west: { lat: 0, lng: -0.02 },
  central: { lat: 0, lng: 0 },
}

const toCoordinatePoint = (lat, lng) => ({
  lat: Number(lat.toFixed(6)),
  lng: Number(lng.toFixed(6)),
})

const getNearbyCoordinates = (zone = 'central', seed = 0, spread = 0.012) => {
  const bias = zoneCoordinateBias[zone] || zoneCoordinateBias.central
  const angle = ((seed * 37) % 360) * (Math.PI / 180)
  const radius = spread * (0.35 + (seed % 5) * 0.15)

  const lat =
    BASE_COORDINATES.lat +
    bias.lat +
    Math.cos(angle) * radius +
    (Math.random() - 0.5) * spread * 0.18

  const lng =
    BASE_COORDINATES.lng +
    bias.lng +
    Math.sin(angle) * radius +
    (Math.random() - 0.5) * spread * 0.18

  return toCoordinatePoint(lat, lng)
}

const trafficSignals = [
  { name: 'MG Road Junction', zone: 'central', dirs: ['N', 'S', 'E', 'W'] },
  { name: 'Nehru Nagar Signal', zone: 'north', dirs: ['N', 'S', 'E', 'W', 'NE'] },
  { name: 'Ambedkar Circle', zone: 'south', dirs: ['N', 'S', 'E', 'W', 'SE', 'NW'] },
  { name: 'IT Park Entry', zone: 'east', dirs: ['N', 'S', 'E'] },
  { name: 'Mall Road Intersection', zone: 'west', dirs: ['N', 'S', 'E', 'W', 'NE', 'SW'] },
]

const wasteLocations = [
  { location: 'Vijay Nagar Square', zone: 'central', lat: 22.7533, lng: 75.8937 },
  { location: 'MG Road Junction', zone: 'central', lat: 22.7196, lng: 75.8577 },
  { location: 'Sector 1 Market', zone: 'north', lat: 22.7688, lng: 75.875 },
  { location: 'East IT Park', zone: 'east', lat: 22.732, lng: 75.915 },
  { location: 'South Colony', zone: 'south', lat: 22.705, lng: 75.89 },
  { location: 'West End Road', zone: 'west', lat: 22.738, lng: 75.845 },
]

const waterAreas = [
  { area: 'North Residential', zone: 'north' },
  { area: 'Central Business District', zone: 'central' },
  { area: 'South Colony', zone: 'south' },
  { area: 'East Township', zone: 'east' },
  { area: 'West Suburbs', zone: 'west' },
]

const FORCE_SEED = process.argv.includes('--force')

const seed = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI)
    console.log('✅ Connected to MongoDB for seeding')

    if (FORCE_SEED) {
      // Destructive wipe ONLY when --force is explicitly passed
      await Promise.all([
        User.deleteMany({}),
        TrafficSignal.deleteMany({}),
        TrafficSimulation.deleteMany({}),
        Bin.deleteMany({}),
        WaterData.deleteMany({}),
        LightingData.deleteMany({}),
        IoTDevice.deleteMany({}),
        Incident.deleteMany({}),
        Alert.deleteMany({}),
        ActivityLog.deleteMany({}),
        Complaint.deleteMany({}),
        ParkingLocation.deleteMany({}),
        ParkingSlot.deleteMany({}),
        Booking.deleteMany({}),
        Payment.deleteMany({}),
        TelemetryLog.deleteMany({}),
        WeatherData.deleteMany({}),
      ])
      console.log('🗑️  Cleared existing data (--force)')
    } else {
      console.log('🛡️  Safe idempotent seed mode (existing records preserved; pass --force to reset)')
    }

    // --- USERS (admin + operators + citizens) ---
    const userSeeds = [
      {
        name: 'Admin User',
        email: 'admin@smartcity.com',
        password: 'admin123',
        role: 'admin',
        department: 'general',
      },
      {
        name: 'Traffic Operator',
        email: 'traffic@smartcity.com',
        password: 'operator123',
        role: 'operator',
        department: 'traffic',
      },
      {
        name: 'Waste Operator',
        email: 'waste@smartcity.com',
        password: 'operator123',
        role: 'operator',
        department: 'waste',
      },
      {
        name: 'Water Operator',
        email: 'water@smartcity.com',
        password: 'operator123',
        role: 'operator',
        department: 'water',
      },
      {
        name: 'Emergency Operator',
        email: 'emergency@smartcity.com',
        password: 'operator123',
        role: 'operator',
        department: 'emergency',
      },
      {
        name: 'Lighting Operator',
        email: 'lighting@smartcity.com',
        password: 'operator123',
        role: 'operator',
        department: 'lighting',
      },
      {
        name: 'Rahul Sharma',
        email: 'rahul@citizen.com',
        password: 'citizen123',
        role: 'user',
        department: 'general',
      },
      {
        name: 'Priya Patel',
        email: 'priya@citizen.com',
        password: 'citizen123',
        role: 'user',
        department: 'general',
      },
      {
        name: 'Amit Kumar',
        email: 'amit@citizen.com',
        password: 'citizen123',
        role: 'user',
        department: 'general',
      },
    ]
    const users = []
    let createdUsers = 0
    for (const u of userSeeds) {
      let existing = await User.findOne({ email: u.email })
      if (!existing) {
        existing = await User.create(u)
        createdUsers++
      }
      users.push(existing)
    }
    console.log(`👤 Users ready (${createdUsers} created, ${users.length - createdUsers} existing)`)

    const admin = users.find((u) => u.role === 'admin')
    const operators = users.filter((u) => u.role === 'operator')
    const citizens = users.filter((u) => u.role === 'user')

    // --- SMART TRAFFIC SIGNALS (idempotent by name) ---
    let createdSignals = 0
    for (let i = 0; i < trafficSignals.length; i++) {
      const loc = trafficSignals[i]
      const existingSignal = await TrafficSignal.findOne({ name: loc.name })
      if (existingSignal) continue
      createdSignals++
      const coords = getNearbyCoordinates(loc.zone, i, 0.014)
      const signal = await TrafficSignal.create({
        name: loc.name,
        latitude: coords.lat,
        longitude: coords.lng,
        directions: loc.dirs,
      })
      // Create a seed simulation for each
      const dirCounts = {}
      let totalCount = 0
      for (const d of loc.dirs) {
        const car = Math.floor(Math.random() * 15)
        const bike = Math.floor(Math.random() * 10)
        const bus = Math.floor(Math.random() * 3)
        const truck = Math.floor(Math.random() * 5)
        const total = car + bike + bus + truck
        dirCounts[d] = { car, bike, bus, truck, total }
        totalCount += total
      }
      const groupTotals = signal.groups.map(g => g.reduce((s, d) => s + (dirCounts[d]?.total || 0), 0))
      const maxIdx = groupTotals.indexOf(Math.max(...groupTotals))
      const avg = loc.dirs.length > 0 ? totalCount / loc.dirs.length : 0
      const density = avg > 15 ? 'high' : avg >= 5 ? 'medium' : 'low'
      const signalTime = avg > 15 ? 40 : avg >= 5 ? 25 : 10
      await TrafficSimulation.create({
        signalId: signal._id,
        directionCounts: dirCounts,
        totalCount,
        density,
        activeGroup: maxIdx,
        signalTime,
        groupTotals
      })
      signal.activeGroup = maxIdx
      signal.signalTime = signalTime
      await signal.save()
    }
    console.log(`🚦 Smart traffic signals ready (${createdSignals} created)`)

    // --- WASTE BINS (aligned to area ESP32 coordinates, idempotent by name) ---
    let createdBins = 0
    const binData = wasteLocations.map((loc, i) => {
      const fillLevel = Math.floor(Math.random() * 100)
      return {
        name: `BIN-${String(i + 1).padStart(3, '0')} ${loc.location}`,
        latitude: loc.lat,
        longitude: loc.lng,
        fill_level: fillLevel,
        last_collected_at: new Date(
          Date.now() - Math.random() * 7 * 24 * 60 * 60 * 1000
        ),
      }
    })
    for (const b of binData) {
      const exists = await Bin.findOne({ name: b.name })
      if (!exists) {
        await Bin.create(b)
        createdBins++
      }
    }
    console.log(`🗑️  Waste bins ready (${createdBins} created)`)

    // --- WATER DATA (idempotent by area + zone) ---
    let createdWater = 0
    const waterData = waterAreas.map((area, i) => {
      const threshold = 5000
      const usage = Math.floor(Math.random() * 8000) + 1000
      return {
        ...area,
        coordinates: getNearbyCoordinates(area.zone, i + 200, 0.013),
        usage,
        pressure: Math.floor(Math.random() * 40) + 40,
        threshold,
        dailyAverage: Math.floor(Math.random() * 5000) + 2000,
        weeklyAverage: Math.floor(Math.random() * 35000) + 14000,
        qualityIndex: Math.floor(Math.random() * 20) + 80,
      }
    })
    for (const w of waterData) {
      const exists = await WaterData.findOne({ area: w.area, zone: w.zone })
      if (!exists) {
        await WaterData.create(w)
        createdWater++
      }
    }
    console.log(`💧 Water areas ready (${createdWater} created)`)

    // --- AREA HUBS (each ESP32 manages Weather + Dustbin + 2-slot Parking + Street Lights for its area) ---
    const areaHubs = [
      {
        deviceId: 'DEV-MOL1T6S0',
        name: 'Vijay Nagar Area Hub',
        zone: 'central',
        location: 'Vijay Nagar, Indore',
        parkingName: 'Vijay Nagar Smart Parking',
        parkingAddress: 'Vijay Nagar Square, Indore',
        lightPrefix: 'SL-C',
        lightStart: 1,
        lightLabel: 'Vijay Nagar Street',
        coordinates: { lat: 22.7533, lng: 75.8937 },
        status: 'offline',
        connectionType: 'http',
        connectionKey: '7d748f09546b2a9c',
        firmwareVersion: '1.0.0',
        batteryLevel: 100,
        signalStrength: 100,
        telemetry: {},
      },
      {
        deviceId: 'DEV-MGROAD-001',
        name: 'MG Road Area Hub',
        zone: 'central',
        location: 'MG Road Junction, Indore',
        parkingName: 'MG Road Smart Parking',
        parkingAddress: 'MG Road Junction, Indore',
        lightPrefix: 'SL-C',
        lightStart: 3,
        lightLabel: 'MG Road Street',
        coordinates: { lat: 22.7196, lng: 75.8577 },
        status: 'online',
        connectionType: 'http',
        connectionKey: 'MGROAD-CENTRAL-001',
        firmwareVersion: '2.1.0',
        batteryLevel: 88,
        signalStrength: 92,
        lastSeen: new Date(),
        connectedAt: new Date(),
        telemetry: {
          temperature: 31.2,
          humidity: 52,
          mq135: 620,
          ldr: 520,
          voltage: 12.1,
          ultrasonic: 3.5,
          irSensor1: 1,
          irSensor2: 0,
        },
      },
      {
        deviceId: 'DEV-SECTOR1-001',
        name: 'Sector 1 North Area Hub',
        zone: 'north',
        location: 'Sector 1 Market, Indore',
        parkingName: 'Sector 1 Smart Parking',
        parkingAddress: 'Sector 1 Market, Indore',
        lightPrefix: 'SL-N',
        lightStart: 1,
        lightLabel: 'Sector 1 Street',
        coordinates: { lat: 22.7688, lng: 75.875 },
        status: 'online',
        connectionType: 'http',
        connectionKey: 'SECTOR1-NORTH-001',
        firmwareVersion: '2.0.0',
        batteryLevel: 76,
        signalStrength: 88,
        lastSeen: new Date(),
        connectedAt: new Date(),
        telemetry: {
          temperature: 29.8,
          humidity: 58,
          mq135: 440,
          ldr: 310,
          voltage: 12.4,
          ultrasonic: 1.2,
          irSensor1: 0,
          irSensor2: 1,
        },
      },
      {
        deviceId: 'DEV-ITPARK-001',
        name: 'IT Park East Area Hub',
        zone: 'east',
        location: 'IT Park Square, Indore',
        parkingName: 'IT Park Smart Parking',
        parkingAddress: 'IT Park Square, Indore',
        lightPrefix: 'SL-E',
        lightStart: 1,
        lightLabel: 'IT Park Street',
        coordinates: { lat: 22.732, lng: 75.915 },
        status: 'online',
        connectionType: 'http',
        connectionKey: 'ITPARK-EAST-001',
        firmwareVersion: '2.0.0',
        batteryLevel: 94,
        signalStrength: 96,
        lastSeen: new Date(),
        connectedAt: new Date(),
        telemetry: {
          temperature: 28.4,
          humidity: 61,
          mq135: 380,
          ldr: 180,
          voltage: 11.9,
          ultrasonic: 5.5,
          irSensor1: 1,
          irSensor2: 1,
        },
      },
    ]

    // --- LIGHTING DATA (aligned to area ESP32 coordinates + 1 each in south/west, total 10 lights) ---
    const lightingData = []
    for (const hub of areaHubs) {
      const isDark = typeof hub.telemetry?.ldr === 'number' ? hub.telemetry.ldr <= 400 : false
      for (let i = 0; i < 2; i++) {
        lightingData.push({
          lightId: `${hub.lightPrefix}${String(hub.lightStart + i).padStart(3, '0')}`,
          location: `${hub.lightLabel} ${i + 1}`,
          zone: hub.zone,
          coordinates: {
            lat: Number((hub.coordinates.lat + i * 0.0004).toFixed(6)),
            lng: Number((hub.coordinates.lng + i * 0.0004).toFixed(6)),
          },
          status: hub.status === 'online' ? (isDark ? 'on' : 'off') : 'off',
          autoMode: true,
          faultDetected: false,
          faultType: 'none',
          energyUsage: isDark ? 2.8 : 0.4,
          brightness: hub.status === 'online' && isDark ? 100 : 0,
          lastMaintenanceDate: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000),
        })
      }
    }
    lightingData.push(
      {
        lightId: 'SL-S001',
        location: 'South Colony Street 1',
        zone: 'south',
        coordinates: { lat: 22.705, lng: 75.89 },
        status: 'on',
        autoMode: true,
        faultDetected: false,
        faultType: 'none',
        energyUsage: 2.1,
        brightness: 85,
        lastMaintenanceDate: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000),
      },
      {
        lightId: 'SL-W001',
        location: 'West End Street 1',
        zone: 'west',
        coordinates: { lat: 22.738, lng: 75.845 },
        status: 'off',
        autoMode: true,
        faultDetected: true,
        faultType: 'power-issue',
        energyUsage: 0.2,
        brightness: 0,
        lastMaintenanceDate: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000),
      }
    )

    let createdLights = 0
    for (const l of lightingData) {
      const exists = await LightingData.findOne({ lightId: l.lightId })
      if (!exists) {
        await LightingData.create(l)
        createdLights++
      }
    }
    console.log(`💡 Street lights ready (${createdLights} created)`)

    // --- IOT DEVICES (multi-sensor area hubs) ---
    let createdDevices = 0
    for (const hub of areaHubs) {
      const exists = await IoTDevice.findOne({ deviceId: hub.deviceId })
      if (!exists) {
        await IoTDevice.create({
          deviceId: hub.deviceId,
          name: hub.name,
          type: 'esp32-weather',
          zone: hub.zone,
          location: hub.location,
          coordinates: hub.coordinates,
          status: hub.status,
          connectionType: hub.connectionType,
          connectionKeyHash: hub.connectionKey,
          firmwareVersion: hub.firmwareVersion,
          batteryLevel: hub.batteryLevel,
          signalStrength: hub.signalStrength,
          lastSeen: hub.lastSeen || null,
          connectedAt: hub.connectedAt || null,
          telemetry: hub.telemetry || {},
        })
        createdDevices++
      }
    }
    console.log(`📡 IoT devices ready (${createdDevices} created)`)

    // --- WEATHER DATA (initial snapshot for online demo area hubs) ---
    let createdWeather = 0
    for (const hub of areaHubs) {
      if (hub.status !== 'online' || !hub.telemetry) continue
      const existingWeather = await WeatherData.countDocuments({ esp32_id: hub.deviceId })
      if (existingWeather === 0) {
        const rawMq = Number(hub.telemetry.mq135 || 400)
        const aqi = rawMq <= 500 ? Math.round((rawMq / 500) * 50) : Math.round(50 + ((rawMq - 500) / 1000) * 100)
        await WeatherData.create({
          esp32_id: hub.deviceId,
          zone: hub.zone,
          temperature: hub.telemetry.temperature,
          humidity: hub.telemetry.humidity,
          aqi,
          light_level: hub.telemetry.ldr,
          timestamp: new Date(),
        })
        createdWeather++
      }
    }
    console.log(`🌤️  Weather snapshots ready (${createdWeather} created)`)

    // --- PARKING (1 location with 2 IR-tracked slots per ESP32 area hub) ---
    let createdParking = 0
    let createdParkingSlots = 0
    for (const hub of areaHubs) {
      let parkingLocation = await ParkingLocation.findOne({ name: hub.parkingName })
      if (!parkingLocation) {
        parkingLocation = await ParkingLocation.create({
          name: hub.parkingName,
          address: hub.parkingAddress,
          latitude: hub.coordinates.lat,
          longitude: hub.coordinates.lng,
          allowedVehicles: ['car'],
          totalSlots: { bike: 0, car: 2, truck: 0 },
          isPaid: false,
          pricePerHour: { bike: 0, car: 0, truck: 0 },
          isActive: true,
        })
        createdParking++
      }
      const existingSlotsCount = await ParkingSlot.countDocuments({ parkingId: parkingLocation._id })
      if (existingSlotsCount === 0) {
        createdParkingSlots += await parkingService.autoCreateSlots(
          parkingLocation._id,
          parkingLocation.totalSlots,
          parkingLocation.allowedVehicles
        )
        const createdSlots = await ParkingSlot.find({ parkingId: parkingLocation._id }).sort({ slotNumber: 1 })
        const irVals = [hub.telemetry?.irSensor1, hub.telemetry?.irSensor2]
        for (let idx = 0; idx < createdSlots.length && idx < 2; idx++) {
          if (Number(irVals[idx]) === 1) {
            createdSlots[idx].status = 'occupied'
            await createdSlots[idx].save()
          }
        }
      }
    }
    console.log(`🅿️  Parking ready (${createdParking} locations, ${createdParkingSlots} slots created)`)

    // --- INCIDENTS ---
    const incidentTypes = [
      'fire',
      'accident',
      'crime',
      'flood',
      'gas-leak',
      'power-outage',
    ]
    const priorities = ['low', 'medium', 'high', 'critical']
    const statuses = ['open', 'in-progress', 'resolved']

    const incidents = []
    for (let i = 0; i < 5; i++) {
      const zone = zones[Math.floor(Math.random() * zones.length)]
      const status = statuses[Math.floor(Math.random() * statuses.length)]
      incidents.push({
        title:
          `${incidentTypes[i % incidentTypes.length].replace('-', ' ')} incident #${i + 1}`.replace(
            /^\w/,
            (c) => c.toUpperCase()
          ),
        type: incidentTypes[i % incidentTypes.length],
        location: `${zone.charAt(0).toUpperCase() + zone.slice(1)} Zone Area ${Math.floor(Math.random() * 10) + 1}`,
        coordinates: getNearbyCoordinates(zone, i + 700, 0.016),
        zone,
        priority: priorities[Math.floor(Math.random() * priorities.length)],
        status,
        description: `Emergency ${incidentTypes[i % incidentTypes.length].replace('-', ' ')} reported. Requires immediate attention.`,
        createdBy: admin._id,
        assignedTo:
          status !== 'open'
            ? operators[Math.floor(Math.random() * operators.length)]._id
            : null,
        resolvedAt: status === 'resolved' ? new Date() : null,
        responseTime:
          status === 'resolved' ? Math.floor(Math.random() * 120) + 10 : null,
      })
    }
    let createdIncidents = 0
    for (const inc of incidents) {
      const exists = await Incident.findOne({ title: inc.title })
      if (!exists) {
        await Incident.create(inc)
        createdIncidents++
      }
    }
    console.log(`🚨 Incidents ready (${createdIncidents} created)`)

    // --- COMPLAINTS ---
    const complaintTemplates = [
      {
        title: 'Pothole on MG Road causing accidents',
        category: 'traffic',
        location: 'MG Road, Central Zone',
        zone: 'central',
        description:
          'Large pothole near junction causing vehicle damage and traffic slowdown. Multiple accidents reported.',
      },
      {
        title: 'Garbage not collected for 5 days',
        category: 'waste',
        location: 'Sector 1 Market, North Zone',
        zone: 'north',
        description:
          'Garbage bin overflowing near the market. Bad smell affecting nearby shops and residents.',
      },
      {
        title: 'Water supply disrupted since morning',
        category: 'water',
        location: 'South Colony Block B',
        zone: 'south',
        description:
          'No water supply since 6 AM. Entire block affected. Urgent restoration needed.',
      },
      {
        title: 'Street lights not working',
        category: 'lighting',
        location: 'East Township Lane 3',
        zone: 'east',
        description:
          'All 5 street lights on Lane 3 are off for the past 3 nights. Safety concern for residents.',
      },
      {
        title: 'Fire near Industrial Area',
        category: 'emergency',
        location: 'Industrial Area Gate, East Zone',
        zone: 'east',
        description:
          'Smoke and flames visible near the factory area. Fire brigade needed immediately.',
      },
    ]

    const complaintStatuses = ['open', 'in-progress', 'resolved']
    const complaintPriorities = ['low', 'medium', 'high']

    let createdComplaints = 0
    for (let i = 0; i < complaintTemplates.length; i++) {
      const tmpl = complaintTemplates[i]
      const exists = await Complaint.findOne({ title: tmpl.title })
      if (exists) continue
      const citizen = citizens[i % citizens.length]
      const status = complaintStatuses[i % 3]
      const assignedOp =
        status !== 'open'
          ? operators.find((o) => o.department === tmpl.category) ||
          operators[0]
          : null

      const complaint = new Complaint({
        ...tmpl,
        coordinates: getNearbyCoordinates(tmpl.zone, i + 900, 0.014),
        priority:
          tmpl.category === 'emergency' ? 'high' : complaintPriorities[i % 3],
        status,
        createdBy: citizen._id,
        assignedTo: assignedOp ? assignedOp._id : null,
        remarks:
          status !== 'open'
            ? [
              {
                text:
                  status === 'resolved'
                    ? 'Issue has been fixed and verified.'
                    : 'Team dispatched to site. Working on it.',
                addedBy: assignedOp ? assignedOp._id : admin._id,
                addedByName: assignedOp ? assignedOp.name : admin.name,
                addedAt: new Date(),
              },
            ]
            : [],
        resolvedAt: status === 'resolved' ? new Date() : null,
        resolutionTimeMinutes:
          status === 'resolved' ? Math.floor(Math.random() * 4320) + 60 : null,
      })
      await complaint.save()
      createdComplaints++
    }
    console.log(`📝 Complaints ready (${createdComplaints} created)`)

    // --- ALERTS ---
    const alertMessages = [
      {
        title: 'High Traffic Congestion',
        message: 'MG Road experiencing heavy congestion',
        module: 'traffic',
        type: 'warning',
        priority: 'high',
      },
      {
        title: 'Bin Overflow Alert',
        message: 'Multiple bins in North zone are full',
        module: 'waste',
        type: 'danger',
        priority: 'high',
      },
      {
        title: 'Water Leak Detected',
        message: 'Potential leak in East Township pipeline',
        module: 'water',
        type: 'critical',
        priority: 'critical',
      },
      {
        title: 'Street Light Fault',
        message: '3 lights malfunctioning in Central zone',
        module: 'lighting',
        type: 'warning',
        priority: 'medium',
      },
      {
        title: 'Fire Incident Reported',
        message: 'Fire reported near Industrial Area',
        module: 'emergency',
        type: 'critical',
        priority: 'critical',
      },
      {
        title: 'Traffic Prediction',
        message: 'High congestion expected in evening rush hours',
        module: 'traffic',
        type: 'prediction',
        priority: 'medium',
      },
      {
        title: 'Waste Collection Complete',
        message: 'South zone collection completed',
        module: 'waste',
        type: 'info',
        priority: 'low',
      },
      {
        title: 'Water Quality Alert',
        message: 'Quality index dropped below 85 in West area',
        module: 'water',
        type: 'warning',
        priority: 'medium',
      },
    ]
    let createdAlerts = 0
    for (const a of alertMessages) {
      const exists = await Alert.findOne({ title: a.title, module: a.module })
      if (!exists) {
        await Alert.create(a)
        createdAlerts++
      }
    }
    console.log(`🔔 Alerts ready (${createdAlerts} created)`)

    // --- ACTIVITY LOGS ---
    const logActions = [
      { action: 'User Login', module: 'auth', details: 'Admin logged in' },
      {
        action: 'Updated Traffic Data',
        module: 'traffic',
        details: 'Updated congestion at MG Road',
      },
      {
        action: 'Collected Waste Bin',
        module: 'waste',
        details: 'Bin BIN-001 collected',
      },
      {
        action: 'Created Incident',
        module: 'emergency',
        details: 'Fire incident created',
      },
      {
        action: 'Toggled Light ON',
        module: 'lighting',
        details: 'Light SL-N001 turned on',
      },
      {
        action: 'Acknowledged Alert',
        module: 'system',
        details: 'Water leak alert acknowledged',
      },
      {
        action: 'Filed Complaint',
        module: 'complaints',
        details: 'Citizen filed traffic complaint',
      },
      {
        action: 'Assigned Complaint',
        module: 'complaints',
        details: 'Admin assigned complaint to operator',
      },
    ]
    const logs = logActions.map((log) => ({
      ...log,
      userId: admin._id,
      userName: admin.name,
    }))
    const existingLogsCount = await ActivityLog.countDocuments()
    if (existingLogsCount === 0) {
      await ActivityLog.create(logs)
      console.log(`📋 Created ${logs.length} activity logs`)
    } else {
      console.log(`📋 Activity logs ready (${existingLogsCount} existing)`)
    }

    console.log('\n===================================')
    console.log('✅ SEED COMPLETED SUCCESSFULLY!')
    console.log('===================================')
    console.log('\n🔑 Login Credentials:')
    console.log('  Admin:    admin@smartcity.com / admin123')
    console.log('  Operator: traffic@smartcity.com / operator123')
    console.log('  Operator: waste@smartcity.com / operator123')
    console.log('  Operator: water@smartcity.com / operator123')
    console.log('  Operator: emergency@smartcity.com / operator123')
    console.log('  Operator: lighting@smartcity.com / operator123')
    console.log('  Citizen:  rahul@citizen.com / citizen123')
    console.log('  Citizen:  priya@citizen.com / citizen123')
    console.log('  Citizen:  amit@citizen.com / citizen123')
    console.log('===================================\n')

    process.exit(0)
  } catch (error) {
    console.error('❌ Seed Error:', error)
    process.exit(1)
  }
}

seed()
