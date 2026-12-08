<div align="center">

# 🏙️ Smart City Command & Control Platform
**A Full-Stack AI, Computer Vision & IoT Powered Urban Governance Ecosystem.**

[![MERN Stack](https://img.shields.io/badge/Stack-MERN-blue?style=for-the-badge&logo=mongodb)](https://mongodb.com)
[![React](https://img.shields.io/badge/Frontend-React_19_+_Vite-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://reactjs.org/)
[![Node.js](https://img.shields.io/badge/Backend-Node.js_+_Express-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Socket.io](https://img.shields.io/badge/Realtime-Socket.io-010101?style=for-the-badge&logo=socketdotio&logoColor=white)](https://socket.io/)
[![Gemini AI](https://img.shields.io/badge/AI-Google_Gemini-8E75B2?style=for-the-badge&logo=google&logoColor=white)](https://ai.google.dev/)
[![YOLOv8](https://img.shields.io/badge/Vision-YOLOv8_+_Flask-FF6F00?style=for-the-badge&logo=python&logoColor=white)](https://ultralytics.com/)

*⭐ If you find this project useful, please consider giving it a star! ⭐*

</div>

---

## 📑 Table of Contents

- [Problem → Solution](#-problem--solution)
- [System Architecture](#️-system-architecture)
- [User Roles & Frontend Routes](#-user-roles--frontend-routes)
- [Core Modules & Features](#-core-modules--features)
- [IoT & ESP32 Integration](#-iot--esp32-integration)
- [Automated Background Jobs (Cron)](#-automated-background-jobs-cron)
- [API & Real-Time Reference](#-api--real-time-reference)
- [Tech Stack](#️-tech-stack)
- [Installation & Setup](#️-installation--setup)
- [Demo Credentials](#-demo-credentials)
- [Project Structure](#-project-structure)
- [Security Architecture](#-security-architecture)
- [License](#-license)

---

## 🧠 Problem → Solution

**The Problem:**
Rapid urbanization outpaces fragmented civic systems, manual complaint workflows, and isolated sensor silos—causing delayed emergency responses, traffic bottlenecks, overflowing waste bins, utility leaks, and low citizen visibility.

**The Solution:**
The **Smart City Command & Control Platform** unifies citizen civic engagement, department operations, live ESP32 IoT telemetry, computer-vision traffic detection, and Gemini AI into one real-time platform:
- **Citizens** report complaints with geolocation & images, chat with a Gemini AI assistant that can directly file tickets, book smart parking with QR passes, track nearby dustbins & traffic congestion, view zone-targeted announcements, and trigger instant Emergency SOS alerts.
- **Department Operators** manage assigned complaints with strict status workflows, dispatch waste collection, monitor water leaks & street lights, and respond to live emergencies.
- **Administrators** govern all 5 city zones (`north`, `south`, `east`, `west`, `central`), monitor an automated **City Health Score (0–100)**, run YOLOv8 traffic simulations, manage parking infrastructure & IoT hardware keys, broadcast zone announcements, and audit system-wide activity logs.

---

## 🏗️ System Architecture

```mermaid
flowchart TB
    Users((Citizens / Operators / Admins))
    ESP32[📡 ESP32 IoT Nodes\nUltrasonic / DHT / MQ135 / LDR / IR]
    Gemini[🧠 Google Gemini API\nCitizen Chat & NLP]
    OpenMeteo[🌦️ Open-Meteo API\nWeather & US AQI]

    subgraph Client ["Client Tier (frontend/)"]
        React[💻 React 19 + Vite\nLeaflet / Recharts / Three.js]
    end

    subgraph Backend ["Services Tier (backend/)"]
        Express[⚙️ Node.js + Express REST API\n20 Route Groups + Joi + JWT]
        Socket[⚡ Socket.io Server\nRoom-Scoped Real-Time Events]
        Cron[⏰ node-cron Scheduler\nSLA / Parking / Health / Weather]
    end

    subgraph Vision ["ML Vision Tier (ml_server/)"]
        Flask[🚦 Flask + YOLOv8 + OpenCV\nVehicle & Plate Detection :5001]
    end

    subgraph Data ["Data Tier"]
        Mongo[(🍃 MongoDB + Mongoose\n21 Collections)]
    end

    Users <-->|HTTP / WebSocket| React
    React <-->|REST /api/*| Express
    React <-->|WS Events| Socket
    Express <-->|Emit / Broadcast| Socket
    Express <-->|Mongoose ODM| Mongo
    Cron <-->|Periodic Updates| Mongo
    Cron -->|Broadcasts| Socket
    Express -->|Multipart Images| Flask
    Express <-->|Prompts & Structured Actions| Gemini
    Express -->|Forecast & AQI Fetch| OpenMeteo
    ESP32 -->|POST /api/iot/esp32/data\nPOST /api/weather/esp| Express

    classDef ui fill:#3b82f6,stroke:#2563eb,stroke-width:2px,color:#fff
    classDef api fill:#10b981,stroke:#059669,stroke-width:2px,color:#fff
    classDef db fill:#f59e0b,stroke:#d97706,stroke-width:2px,color:#fff
    classDef ai fill:#8b5cf6,stroke:#7c3aed,stroke-width:2px,color:#fff
    classDef dev fill:#ef4444,stroke:#dc2626,stroke-width:2px,color:#fff

    class React ui
    class Express,Socket,Cron api
    class Mongo db
    class Gemini,Flask ai
    class ESP32,OpenMeteo dev
```

> For the detailed announcement workflow and zone-filtering architecture, see [SYSTEM_ARCHITECTURE.md](./SYSTEM_ARCHITECTURE.md).

---

## 👥 User Roles & Frontend Routes

Access is enforced on both the backend (`auth.js`, `roleCheck.js`) and frontend (`ProtectedRoute` in [frontend/src/App.jsx](frontend/src/App.jsx)):

| Role | Scope / Departments | Accessible Routes |
| :--- | :--- | :--- |
| **Public** | Unauthenticated | `/` (`Landing`), `/login` (`Login`) |
| **Admin** (`admin`) | City-wide governance & configuration | `/dashboard`, `/traffic`, `/waste`, `/water`, `/lighting`, `/iot`, `/incidents`, `/alerts`, `/map`, `/analytics`, `/emergency`, `/weather`, `/complaints`, `/admin/announcements`, `/admin/panel`, `/admin/parking`, `/logs` |
| **Operator** (`operator`) | `traffic`, `waste`, `water`, `lighting`, `emergency`, `general` | `/dashboard`, `/traffic`, `/waste`, `/operator/waste`, `/water`, `/lighting`, `/iot`, `/incidents`, `/alerts`, `/map`, `/emergency`, `/weather`, `/complaints` |
| **Citizen** (`user`) | Personal civic portal & public services | `/dashboard`, `/complaints`, `/assistant`, `/announcements`, `/parking`, `/dustbins`, `/smart-traffic`, `/emergency`, `/weather` |

---

## ✨ Core Modules & Features

### 1. 📊 Command Dashboard, City Health Score & Citizen Impact
- **City Health Score (0–100)** (`predictionService.js`): Dynamically calculated from 4 weighted penalties (up to -25 points each):
  - **Traffic:** Congestion ratio across active signals.
  - **Waste:** Full bins and bins flagged `needs_collection`.
  - **Water:** Areas reporting `leakDetected`.
  - **Emergency:** Open and critical unresolved incidents.
  - Automatically triggers a `critical` alert if the score drops below `50`.
- **Citizen Dashboard & Contribution Score (0–100)** (`routes/dashboard.js`): Tracks user complaints across 5 weighted components (`volume` 30, `resolution` 30, `timeliness` 20, `diversity` 10, `consistency` 10) and assigns badges (`Rising Contributor`, `Active Citizen`, `City Champion`) with personalized motivation tips.
- **City Health Widget** (`cityHealthService.js`): Fetches live temperature, feels-like temperature, humidity, wind speed, UV index, and US AQI (`pm2_5`, `pm10`, `no2`, `o3`) from Open-Meteo with a 10-minute in-memory cache.

### 2. 🚦 Smart Traffic & YOLOv8 Computer Vision (`ml_server/` + `routes/traffic.js`)
- **Signal Registry & Grouping:** Admins register intersections with coordinates, directions (minimum 2), and signal phase groups (`AdminTraffic.jsx`).
- **Real ML Vehicle Detection (`POST /api/traffic/simulate`):** Uploads per-direction road images to the Python Flask YOLOv8 microservice (`ML_TRAFFIC_URL`, default `http://localhost:5001/detect`).
  - Detects 6 vehicle classes: `car`, `threewheel`, `bus`, `truck`, `motorbike`, `van`.
  - Returns bounding-box-annotated base64 JPEGs and vehicle counts per direction.
  - Calculates density (`low` < 5, `medium` 5–15, `high` > 15 vehicles), assigns green-light duration (`10s`, `25s`, or `40s`), and activates the highest-volume signal group.
  - Strictly enforces real ML detection (returns HTTP `503` if the ML server is offline—no fake simulation fallback).
- **License Plate Detection (`POST /detect-plates`):** Custom YOLOv8 plate detector in `ml_server/scripts/traffic_detection.py` (`number_plate_model.pt`).
- **Manual Override & Citizen View:** Admins can manually switch active signal groups; citizens view high-congestion junctions at `/smart-traffic` (`CitizenTraffic.jsx`).

### 3. 🗑️ Smart Waste Management (`routes/bins.js`)
- **Bin Monitoring:** Tracks GPS coordinates, `fill_level` (0–100%), `status` (`low`, `medium`, `full`), `needs_collection`, and `last_collected_at`.
- **Automated ESP32 Sync:** Ultrasonic distance readings automatically compute bin fill levels and emit `bins:update` over Socket.io.
- **Operator Dispatch Queue (`OperatorWaste.jsx`):** Lists bins exceeding 80% fill level or manually marked by admins (`/api/bins/full`). Operators mark bins collected (`/api/bins/:id/collected`), resetting fill level to `0%` and recording a `CollectionLog`.
- **Citizen Bin Locator (`CitizenBins.jsx`):** Citizens can inspect nearby public dustbins and their fill status at `/dustbins`.

### 4. 🅿️ Smart Parking & QR Entry Validation (`parkingService.js` + `routes/parking.js`)
- **Admin Management (`AdminParking.jsx`):** Create/edit/delete parking locations with allowed vehicle types, slot counts, pricing (`isPaid`, `pricePerHour`), and auto-generated numbered slots (e.g., `C001`, `B001`).
- **Concurrency-Safe Atomic Slot Locking:** `POST /api/parking/:id/lock-slot` uses MongoDB `findOneAndUpdate` to atomically reserve a slot for **2 minutes** (`SLOT_LOCK_DURATION_MS`) before payment/booking confirmation.
- **Booking & Payments (`SmartParking.jsx`):** Citizens book slots (15 min to 24 hours), confirm payment, cancel, or extend duration (`extend`).
- **Signed QR Codes:** Confirmed bookings generate a QR code (`qrcode`) containing an **HMAC-SHA256 signed payload** with a **10-minute expiry** (`QR_EXPIRY_MS`), validated at entry via `POST /api/parking/qr/validate`.

### 5. 💧 Water & 💡 Smart Street Lighting (`routes/water.js`, `routes/lighting.js`)
- **Water Monitoring (`Water.jsx`):** Tracks zone usage, daily/weekly averages, pressure, water quality index, and leak detection (`leakDetected`, `leakSeverity`), triggering critical alerts on severe leaks (`waterService.js`).
- **Street Lighting (`Lighting.jsx`):** Toggle individual street lights, enable `autoMode` (auto ON between 18:00–06:00 via `/api/lighting/auto-toggle`), report/resolve hardware faults, and view per-zone energy usage statistics (`lightingService.js`).

### 6. 🌦️ Weather & Air Quality Monitoring (`routes/weather.js`, `weatherService.js`)
- **Hybrid Data Sources:**
  - **City Forecast:** Fetches 7-day forecast + current weather for Indore (`22.7196, 75.8577`) from Open-Meteo every 10 minutes (`WeatherAPIData`).
  - **Hyper-Local Zone Sensors:** Real-time temperature, humidity, `mq135` → US AQI conversion, and `ldr` light levels ingested from registered ESP32 nodes (`WeatherData`).
- **Historical Charts & Alerts:** 24-hour multi-device time-series history (`/api/weather/zones/history`) and automated weather/AQI alerts (`/api/weather/alerts`).

### 7. 📝 Civic Complaints, 🤖 Gemini AI Assistant & 🚨 Emergency SOS
- **Complaints (`routes/complaints.js`):**
  - Citizens submit complaints across `traffic`, `water`, `waste`, `lighting`, and `emergency` with optional coordinates (via `LocationPickerModal.jsx`) and image upload (`multer` up to 5 MB).
  - Admins assign complaints to operators with SLA deadlines and priority levels; includes load-balanced operator suggestions (`/api/complaints/suggest-operator`).
  - Operators follow strict state transitions (`open` → `in-progress` → `resolved`) with timestamped `statusHistory` and `remarks`.
- **Citizen AI Assistant (`routes/chat.js`, `geminiService.js`, `CitizenAssistant.jsx`):**
  - Multi-turn Gemini chat (`gemini-2.0-flash` / `gemini-2.5-flash` / `gemini-1.5-*` fallback chain) with offline fallback replies if quota/API is unavailable.
  - Structured JSON action output allows the assistant to **directly create a complaint in MongoDB** when the citizen asks to file one and all required fields are present.
- **Emergency SOS & Incidents (`routes/emergency.js`, `routes/incidents.js`):**
  - Any authenticated user can trigger an SOS (`POST /api/emergency/sos`), creating a `critical` alert and broadcasting `emergency_sos` and `zone_emergency` in real time.
  - Operators/Admins respond and resolve active emergencies via `/emergency` (`EmergencyPage.jsx`) and manage field incidents via `/incidents` (`Incidents.jsx`).

### 8. 🗺️ Live Map, 📢 Announcements, 📈 Analytics & 📜 Audit Logs
- **Live Map (`LiveMap.jsx`, `/api/map/data`):** Aggregates geo-located complaints, IoT devices, open incidents, and active emergencies on an interactive Leaflet map with zone and layer filters.
- **Zone-Filtered Announcements (`Announcements.jsx`, `CitizenAnnouncements.jsx`):** Admins create prioritized (`low`, `medium`, `high`, `critical`) announcements targeted to specific zones or `all` with expiry timestamps and view tracking (`POST /api/announcements/:id/view`).
- **Analytics (`Analytics.jsx`):** Admin analytics covering daily complaint trends, category/zone/priority distributions, resolution time buckets, module stats, and operator performance.
- **Audit Trail (`Logs.jsx`, `ActivityLog`):** Records user actions across modules for administrative auditing.

---

## 📡 IoT & ESP32 Integration

### Device Lifecycle Endpoints (`/api/iot`)
- **Admin/Operator Registration (`POST /api/iot/devices/register`):** Supports types `traffic-sensor`, `waste-sensor`, `water-meter`, `lighting-controller`, `air-quality-sensor`, and `custom`. Generates and returns a plaintext `connectionKey` once while storing only its `bcryptjs` hash (`connectionKeyHash`).
- **Device Handshake & Telemetry:** Devices authenticate via the `x-device-key` header (or `connectionKey` / `deviceKey` in body) across:
  - `POST /api/iot/devices/:deviceId/connect`
  - `POST /api/iot/devices/:deviceId/heartbeat`
  - `POST /api/iot/devices/:deviceId/telemetry`
  - `POST /api/iot/devices/:deviceId/disconnect`

### Unified ESP32 Ingestion (`POST /api/iot/esp32/data`)
Authenticated via `x-device-key`, this endpoint stores a `TelemetryLog`, updates the `IoTDevice` online status, emits `iot_device_event` over Socket.io, and automatically routes sensor fields into city modules:

```json
{
  "esp32_id": "ESP32_001",
  "location": "SmartCity_Zone_A",
  "data": {
    "temperature": 30.5,
    "humidity": 60,
    "mq135": 1500,
    "ldr": 200,
    "voltage": 12.4,
    "distance": 3.5,
    "ir1": 0,
    "ir2": 1
  }
}
```

- **`distance` (Ultrasonic Sensor):** Maps `7.5 cm` (empty) to `0 cm` (full) onto `fill_level` (0–100%) on the nearest `Bin` within ~500m (or most recently updated bin) and broadcasts `bins:update`.
- **`temperature` / `humidity` / `mq135` / `ldr`:** Converts raw `mq135` to AQI, creates a `WeatherData` record for the device's zone, and broadcasts `weather:zone-update`.
- **`ir1` / `ir2`:** Captured as traffic vehicle-detection telemetry.

> Note: `POST /api/weather/esp` also accepts direct temperature/humidity/MQ135/LDR payloads for weather sensor nodes.

---

## ⏰ Automated Background Jobs (Cron)

Configured in [backend/utils/cron.js](backend/utils/cron.js) and started once MongoDB connects:

| Schedule | Task |
| :--- | :--- |
| `* * * * *` (Every 1 min) | Release expired 2-minute parking slot locks (`parkingService.releaseExpiredLocks`) |
| `* * * * *` (Every 1 min) | Auto-complete parking bookings past `endTime` (`parkingService.expireEndedBookings`) |
| `* * * * *` (Every 1 min) | Cancel unpaid/unused bookings with expired 10-min QR codes (`parkingService.cancelExpiredQRBookings`) |
| `*/5 * * * *` (Every 5 min) | Check bins with `fill_level > 80%` and broadcast `bins:update` |
| `*/10 * * * *` (Every 10 min) | Mark online IoT devices unseen for > 30 min as `offline` & create an `iot` warning alert |
| `*/10 * * * *` (Every 10 min) | Fetch city weather & 7-day forecast from Open-Meteo and broadcast `weather:city-update` |
| `*/15 * * * *` (Every 15 min) | Mark complaints past SLA `deadline` as `isOverdue: true`, create alert, emit `overdue_complaints` to `role:admin` |
| `0 * * * *` (Every 1 hour) | Purge read & acknowledged alerts older than 30 days |

---

## 🔌 API & Real-Time Reference

### Backend REST Route Groups (`backend/server.js`)
Base URL: `http://localhost:5000/api` (Health check: `GET /api/health`)

| Mount Path | Route File | Purpose |
| :--- | :--- | :--- |
| `/api/auth` | `routes/auth.js` | Register, login, current user (`/me`), admin user & operator management |
| `/api/dashboard` | `routes/dashboard.js` | Role-aware dashboard (Citizen score & stats / City Health + module summaries) & `/predict` |
| `/api/traffic` | `routes/traffic.js` | Register signals, list signals, high congestion feed, manual override, ML `/simulate` |
| `/api/bins` | `routes/bins.js` | List bins, stats, full-bin queue (`>80%`), add bin, mark collection, mark collected |
| `/api/water` | `routes/water.js` | Zone water usage, stats, leak updates, zone analytics & anomaly analysis |
| `/api/lighting` | `routes/lighting.js` | Street light inventory, stats, toggle, auto-mode, fault reporting/resolution |
| `/api/incidents` | `routes/incidents.js` | Incident reporting, stats, assignment, status updates |
| `/api/alerts` | `routes/alerts.js` | System alerts feed, mark read, acknowledge, read-all, delete |
| `/api/logs` | `routes/logs.js` | Admin audit activity logs |
| `/api/complaints` | `routes/complaints.js` | File complaint (with image), assign operator, transition status, SLA overdue check |
| `/api/chat` | `routes/chat.js` | Citizen Gemini AI assistant (`POST /api/chat/assistant`) |
| `/api/iot` | `routes/iot.js` | Device registry, summary, telemetry logs, connect/heartbeat/telemetry/disconnect, `/esp32/data` |
| `/api/announcements` | `routes/announcements.js` | Zone-filtered announcements CRUD & view tracking |
| `/api/city-health` | `routes/cityHealth.js` | Live weather & US AQI city health data |
| `/api/emergency` | `routes/emergency.js` | Raise SOS, live emergency feed, respond, resolve |
| `/api/analytics` | `routes/analytics.js` | Complaint trends, module stats, operator performance, public overview |
| `/api/admin` | `routes/admin.js` | User listing, updates, and deactivation |
| `/api/map` | `routes/map.js` | Geo-filtered map entities (`complaints`, `devices`, `incidents`, `emergencies`) |
| `/api/parking` | `routes/parking.js` | Locations, atomic slot locking, bookings, payments, extend/cancel, QR validation |
| `/api/weather` | `routes/weather.js` | ESP32 weather ingestion (`/esp`), zone readings, 24h history, city forecast, alerts |

### ML Vision Server Endpoints (`ml_server/scripts/traffic_detection.py`)
Base URL: `http://localhost:5001`
- `POST /detect` — Detect 6 vehicle classes (`car`, `threewheel`, `bus`, `truck`, `motorbike`, `van`) + annotated base64 JPEG.
- `POST /detect-plates` — Detect license plates + bounding boxes + annotated base64 JPEG.
- `POST /detect-batch` — Multi-image batch vehicle detection keyed by direction name.
- `GET /health` — Loaded model status and supported classes.

### Socket.io Rooms & Events (`backend/utils/socket.js`)
- **Validated Rooms:** `user:<id>`, `role:<role>`, `zone:<zone>`, `parking:<id>`, `device:<deviceId>`, `iot`, `alerts`, `emergency`, `complaints`, `bins`, `weather`.
- **Real-Time Events:** `notification:new`, `iot_device_event`, `bins:update`, `weather:city-update`, `weather:zone-update`, `parking:slot_update`, `parking:global_update`, `emergency_sos`, `zone_emergency`, `complaint_created`, `complaint_assigned`, `overdue_complaints`.

---

## ⚙️ Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, Tailwind CSS 3.4, React Router DOM 7, Context API (`AuthContext`, `ThemeContext`, `ToastContext`), Recharts, Leaflet + React-Leaflet, Three.js, Framer Motion, Lucide React, Axios, Socket.io-client |
| **Backend** | Node.js, Express 4.21, MongoDB + Mongoose 8.7, Socket.io 4.8, JWT (`jsonwebtoken`), `bcryptjs`, `joi`, `helmet`, `compression`, `express-rate-limit`, `multer`, `node-cron`, `nodemailer`, `qrcode`, `@google/generative-ai`, Open-Meteo REST API |
| **ML / Vision** | Python, Flask, `flask-cors`, Ultralytics YOLOv8 (`ultralytics`), OpenCV (`cv2`), NumPy |

---

## 🛠️ Installation & Setup

### 1. Clone the Repository
```bash
git clone https://github.com/SamarthKapdi/SmartCity_CodeStorm_Hackathon.git
cd SmartCity_CodeStorm_Hackathon
```

### 2. Backend Setup
```bash
cd backend
npm install
```
Create `backend/.env` based on [backend/.env.example](backend/.env.example):

| Variable | Description | Example / Default |
| :--- | :--- | :--- |
| `PORT` | Express API & Socket.io port | `5000` |
| `NODE_ENV` | Runtime mode | `development` |
| `TRUST_PROXY` | Reverse proxy setting for rate limiter | `1` (or `false` locally) |
| `MONGODB_URI` | MongoDB connection string | `mongodb+srv://...` |
| `JWT_SECRET` | Secret for JWT signing & parking QR HMAC | `your_strong_random_secret_here` |
| `JWT_EXPIRES_IN` | Token expiration | `7d` |
| `GEMINI_API_KEY` | Google Gemini API key | `your_gemini_api_key` |
| `GEMINI_MODEL` | Preferred Gemini model | `gemini-2.5-flash` |
| `CORS_ORIGINS` | Comma-separated allowed origins (supports `*.domain`) | `http://localhost:5173,http://localhost:3000` |
| `ML_TRAFFIC_URL` | Optional URL for YOLOv8 ML server | `http://localhost:5001` |
| `UPLOAD_DIR` | Local upload directory | `uploads` |
| `MAX_FILE_SIZE` | Max upload size in bytes | `5242880` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional Nodemailer SMTP settings | — |

Seed sample users, signals, bins, water, lighting, and parking data (optional):
```bash
npm run seed
```

Start the backend server:
```bash
npm run dev
```

### 3. Frontend Setup
```bash
cd ../frontend
npm install
```
Create `frontend/.env` based on [frontend/.env.example](frontend/.env.example):
```env
VITE_BACKEND_URI=http://localhost:5000/api
VITE_SOCKET_URL=http://localhost:5000
VITE_AUTH_DEBUG=true
```
Start the Vite development server:
```bash
npm run dev
```

### 4. ML Traffic Detection Server Setup (Optional — Required for Traffic Simulation)
> **Note:** Model weight files (`*.pt`) are excluded via `ml_server/.gitignore`. Ensure `vehical_model.pt` and `number_plate_model.pt` are placed under `ml_server/models/` before running the Flask server.

```bash
cd ../ml_server
python -m venv venv
# Activate venv (Windows: venv\Scripts\activate | Linux/macOS: source venv/bin/activate)
pip install flask flask-cors ultralytics opencv-python numpy
python scripts/traffic_detection.py
```
By default the ML server listens on port `5001` (override via `TRAFFIC_ML_PORT`).

---

## 🔑 Demo Credentials

Running `npm run seed` in `backend/` creates the following demo accounts (verified in [backend/seed/seed.js](backend/seed/seed.js)):

| Role | Department | Email | Password |
| :--- | :--- | :--- | :--- |
| **Admin** | System-wide | `admin@smartcity.com` | `admin123` |
| **Operator** | Traffic | `traffic@smartcity.com` | `operator123` |
| **Operator** | Waste | `waste@smartcity.com` | `operator123` |
| **Operator** | Water | `water@smartcity.com` | `operator123` |
| **Operator** | Emergency | `emergency@smartcity.com` | `operator123` |
| **Operator** | Lighting | `lighting@smartcity.com` | `operator123` |
| **Citizen** | Public User | `rahul@citizen.com` | `citizen123` |
| **Citizen** | Public User | `priya@citizen.com` | `citizen123` |

---

## 📂 Project Structure

```text
📦 smart-city-main
 ┣ 📂 backend
 ┃ ┣ 📂 config
 ┃ ┃ ┗ 📜 db.js
 ┃ ┣ 📂 controllers          # adminController, analyticsController, emergencyController, mapController
 ┃ ┣ 📂 middleware           # auth, errorHandler, roleCheck, upload, validate
 ┃ ┣ 📂 models               # 21 Mongoose schemas (User, Complaint, IoTDevice, Bin, TrafficSignal, Parking*, Weather*, etc.)
 ┃ ┣ 📂 routes               # 20 Express REST API route modules
 ┃ ┣ 📂 seed                 # Database seed script (seed.js)
 ┃ ┣ 📂 services             # aiService, cityHealthService, geminiService, lightingService, notificationService, parkingService, predictionService, trafficService, waterService, weatherService
 ┃ ┣ 📂 utils                # cron.js, socket.js
 ┃ ┣ 📂 validations          # Joi schemas (authSchemas, complaintSchemas, iotSchemas)
 ┃ ┣ 📜 .env.example
 ┃ ┣ 📜 package.json
 ┃ ┗ 📜 server.js
 ┣ 📂 frontend
 ┃ ┣ 📂 src
 ┃ ┃ ┣ 📂 assets
 ┃ ┃ ┣ 📂 components         # Layout/, AIInsights, AnnouncementCard, CityHealthCard, LocationPickerModal, OurTeam
 ┃ ┃ ┣ 📂 context            # AuthContext, ThemeContext, ToastContext
 ┃ ┃ ┣ 📂 pages              # 26 role-specific pages (Dashboards, Traffic, Waste, Parking, Water, Lighting, Weather, Map, IoT, Assistant, etc.)
 ┃ ┃ ┣ 📂 services           # api.js, socket.js
 ┃ ┃ ┣ 📂 styles             # AnnouncementCard.css
 ┃ ┃ ┗ 📜 App.jsx
 ┃ ┣ 📜 .env.example
 ┃ ┗ 📜 package.json
 ┣ 📂 ml_server
 ┃ ┣ 📂 scripts
 ┃ ┃ ┣ 📜 traffic_detection.py   # Flask YOLOv8 vehicle & plate detection server
 ┃ ┃ ┣ 📜 train_model.py         # YOLOv8 training script
 ┃ ┃ ┣ 📜 test_model.py          # Inference test script
 ┃ ┃ ┗ 📜 xml_conversion.py      # Pascal VOC XML → YOLO label converter
 ┃ ┗ 📜 .gitignore
 ┣ 📜 LICENSE
 ┣ 📜 README.md
 ┗ 📜 SYSTEM_ARCHITECTURE.md
```

---

## 🔐 Security Architecture

- **JWT & Password Hashing:** Stateless JWT authentication (`jsonwebtoken`) paired with `bcryptjs` password hashing (12 salt rounds).
- **Role-Based Access Control (RBAC):** Route-level middleware (`auth` + `roleCheck`) separates `admin`, `operator`, and `user` permissions.
- **Hardened IoT Authentication:** Each IoT device is provisioned with an `x-device-key` whose hash (`connectionKeyHash`) is verified before accepting telemetry or status transitions.
- **HTTP & Input Hardening:** `helmet` security headers, configurable CORS origin/wildcard matching, `compression`, `joi` schema validation, `express-rate-limit` (`300` req/15 min on `/api`, `20` req/15 min on `/api/auth/login` & `/api/auth/register`), and `HMAC-SHA256` QR code signing for parking passes.

---

## 📜 License

This project is open-sourced under the **MIT License**. See [LICENSE](./LICENSE) for details.
