# RERDMS — Real-time Emergency Response & Dispatch Management System

> A full-stack, browser-based Command Center for managing emergency incidents, dispatching first responders, and tracking real-time resource distribution across geographic zones.

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Technology Stack](#technology-stack)
   - [Frontend](#frontend)
   - [Backend](#backend)
   - [Database](#database)
3. [Architecture](#architecture)
4. [Project Structure](#project-structure)
5. [Data Models](#data-models)
6. [API Reference](#api-reference)
7. [How to Run](#how-to-run)
   - [Prerequisites](#prerequisites)
   - [Step 1 — Start MongoDB](#step-1--start-mongodb)
   - [Step 2 — Install Backend Dependencies](#step-2--install-backend-dependencies)
   - [Step 3 — Seed the Database (Optional but Recommended)](#step-3--seed-the-database-optional-but-recommended)
   - [Step 4 — Start the Backend Server](#step-4--start-the-backend-server)
   - [Step 5 — Open the Frontend](#step-5--open-the-frontend)
8. [Environment Variables](#environment-variables)
9. [Features and UI Walkthrough](#features-and-ui-walkthrough)
10. [Known Limitations & Future Improvements](#known-limitations--future-improvements)

---

## Project Overview

RERDMS is a **single-page emergency dispatch dashboard** targeted at city-level emergency control rooms. Operators can:

- **Report incoming emergencies** via a rich form with an interactive map pin picker.
- **View all active incidents** in real time on a live tactical map (auto-refreshes every 5 seconds).
- **Dispatch the nearest available responder** to any open incident with a single click.
- **Resolve or close incidents** and track the full activity log of every status change.
- **Monitor resource distribution** per geographic zone through an aggregated stats panel.

The system is geospatially aware — zone assignment and nearest-responder queries are handled at the database level using MongoDB's native `2dsphere` indexes and `$geoIntersects` / `$near` operators.

---

## Technology Stack

### Frontend

| Technology | Version / Source | Purpose |
|---|---|---|
| **HTML5** | Native | Application structure and semantic markup |
| **Vanilla CSS3** | Custom (`style.css`) | Dark-theme design system, glassmorphism cards, CSS Grid layout |
| **Vanilla JavaScript (ES2020+)** | Custom (`app.js`) | All UI logic, API calls, DOM manipulation |
| **Leaflet.js** | `1.9.4` (CDN) | Interactive map rendering, markers, tile layers |
| **CARTO Dark Tile Layer** | CDN | Dark-themed OpenStreetMap base tiles |
| **Font Awesome** | `6.4.0` (CDN) | Icon set used throughout the UI |
| **Google Fonts — Outfit** | CDN | Primary display and body typeface |

**Design Patterns:**
- CSS custom properties (variables) for a consistent design token system
- CSS Grid for the main dashboard layout (2-column, 2-row)
- Polling-based live updates (`setInterval` every 5 seconds)
- `Fetch API` with `async/await` for all backend communication
- `FormData` API for modal form submission
- Leaflet `divIcon` for custom FontAwesome map markers

### Backend

| Technology | Version | Purpose |
|---|---|---|
| **Node.js** | ≥18 recommended | JavaScript runtime |
| **Express.js** | `^5.2.1` | HTTP server and RESTful routing |
| **Mongoose** | `^9.3.3` | MongoDB ODM — schema definition, validation, querying |
| **CORS** | `^2.8.6` | Cross-Origin Resource Sharing middleware |
| **dotenv** | `^17.3.1` | Loads environment variables from `.env` file |

**Architectural Patterns:**
- MVC-lite: `server.js` (entry), `routes/api.js` (controller), `models/index.js` (model)
- Atomic dispatch using **MongoDB transactions** with graceful fallback for standalone (non-replica-set) deployments
- Health-check endpoint (`GET /health`) for uptime monitoring

### Database

| Technology | Notes |
|---|---|
| **MongoDB** | Primary datastore — document-oriented, schema-flexible |
| **WiredTiger Storage Engine** | Default MongoDB storage engine (data directory included in `backend/db_data`) |
| **2dsphere Indexes** | Used on `Incident.location`, `Responder.location`, and `Zone.boundary` for geospatial queries |
| **Compound Indexes** | `{status, severity}` on Incidents; `{status, unit_type}` on Responders for fast filtered queries |
| **MongoDB Aggregation Pipeline** | Used for zone-level statistics (`$group`, `$sort`) |

---

## Architecture

```
┌──────────────────────────────────────────────────┐
│               BROWSER (Frontend)                 │
│  index.html  +  style.css  +  app.js             │
│  • Leaflet.js map    • Fetch API polling 5s      │
│  • Modal form        • Incident list / stats     │
└────────────────────┬─────────────────────────────┘
                     │  HTTP (JSON REST)
                     │  http://localhost:5002/api
                     │
┌────────────────────▼─────────────────────────────┐
│              NODE.JS / EXPRESS (Backend)         │
│  server.js   →   routes/api.js                   │
│  • CORS + JSON middleware                        │
│  • 6 REST endpoints                              │
│  • Mongoose ODM                                  │
└────────────────────┬─────────────────────────────┘
                     │  Mongoose / MongoDB Driver
                     │
┌────────────────────▼─────────────────────────────┐
│                  MONGODB                         │
│  Database: rerdms                                │
│  Collections: incidents, responders, resources,  │
│               zones, auditlogs, maintenancelogs  │
│  2dsphere indexes for geospatial queries         │
└──────────────────────────────────────────────────┘
```

---

## Project Structure

```
CAT Assignment/
├── backend/
│   ├── server.js          # Express app entry point, MongoDB connection
│   ├── package.json       # Node.js dependencies and metadata
│   ├── seed.js            # Database seeding script (zones, responders, resources)
│   ├── models/
│   │   └── index.js       # All Mongoose schemas and model exports
│   ├── routes/
│   │   └── api.js         # All REST API route handlers
│   └── db_data/           # Local MongoDB data directory (WiredTiger files)
│
└── frontend/
    ├── index.html         # Single-page app shell, modal, sidebar
    ├── app.js             # All frontend logic (map, fetch, render, events)
    └── style.css          # Complete dark-theme design system
```

---

## Data Models

### Incident
| Field | Type | Notes |
|---|---|---|
| `incident_type` | String (enum) | `FIRE`, `MEDICAL`, `ACCIDENT`, `FLOOD`, `OTHER` |
| `severity` | Number (1–5) | 5 = critical |
| `status` | String (enum) | `open` → `in_progress` → `resolved` / `closed` |
| `location` | GeoJSON Point | `[longitude, latitude]` |
| `reported_at` | Date | Auto-set on creation |
| `emergency_call` | Object | Caller name, phone, transcript |
| `zone` | Object | Denormalized zone snapshot |
| `assigned_responders` | Array | Denormalized responder snapshots |
| `dispatches` | Array | Atomic dispatch records |
| `activity_log` | Array | Full audit trail of all state changes |

### Responder
| Field | Type | Notes |
|---|---|---|
| `name` | String | Unit identifier |
| `unit_type` | String (enum) | `FIRE_TRUCK`, `AMBULANCE`, `POLICE`, `RESCUE_TEAM`, `HAZMAT` |
| `status` | String (enum) | `available`, `dispatched`, `off_duty`, `maintenance` |
| `location` | GeoJSON Point | Real-time GPS position |
| `contact` | Object | Phone, radio channel, email |
| `certifications` | Array | Name, issue date, expiry date |

### Resource
| Field | Type | Notes |
|---|---|---|
| `name` | String | e.g., "Water Tanker WT-01" |
| `type` | String (enum) | `VEHICLE`, `MEDICAL_KIT`, `FIRE_EQUIPMENT`, etc. |
| `quantity.total` | Number | Total unit count |
| `quantity.available` | Number | Decremented atomically on dispatch |
| `status` | String (enum) | `operational`, `in_use`, `maintenance`, `decommissioned` |

### Zone
| Field | Type | Notes |
|---|---|---|
| `zone_name` | String (unique) | e.g., "Downtown Central" |
| `zone_type` | String (enum) | `URBAN`, `SUBURBAN`, `INDUSTRIAL`, `COASTAL`, `RURAL` |
| `risk_level` | String (enum) | `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` |
| `boundary` | GeoJSON Polygon | Used for `$geoIntersects` zone lookup on incident creation |

### AuditLog
Full before/after state capture for every entity mutation (`INCIDENT`, `RESPONDER`, `RESOURCE`, `DISPATCH`, `ZONE`).

### MaintenanceLog
Tracks maintenance events for resources (technician, outcome, date).

---

## API Reference

Base URL: `http://localhost:5002/api`

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Server health check |
| `POST` | `/calls` | Create incident from emergency call (auto-assigns zone via geospatial lookup) |
| `GET` | `/incidents` | List all incidents — filter by `?status=` and `?severity=` |
| `GET` | `/responders/nearby` | Find available responders near `?lat=&lng=` within `?maxDistance=` (metres) |
| `POST` | `/dispatch` | Atomic dispatch: claim responder, decrement resource, update incident |
| `PATCH` | `/incidents/:id/status` | Update incident status and append to activity log |
| `GET` | `/stats/zones` | Aggregated incident count and average severity per zone |

### Example — Create Incident

```http
POST /api/calls
Content-Type: application/json

{
  "caller_name": "Jane Smith",
  "caller_phone": "+919876543210",
  "incident_type": "FIRE",
  "severity": 4,
  "location": { "type": "Point", "coordinates": [80.2707, 13.0827] },
  "transcript": { "text": "Building on fire, 3rd floor" }
}
```

### Example — Dispatch Responder

```http
POST /api/dispatch
Content-Type: application/json

{
  "incident_id": "<ObjectId>",
  "responder_id": "<ObjectId>",
  "operator_id": "OP_001"
}
```

---

## How to Run

### Prerequisites

- **Node.js** `v18+` — [nodejs.org](https://nodejs.org)
- **MongoDB** `v6+` (Community Edition) — [mongodb.com/try/download/community](https://www.mongodb.com/try/download/community)
- A modern web browser (Chrome, Firefox, Edge)

---

### Step 1 — Start MongoDB

The project ships with a local MongoDB data directory (`backend/db_data`). You can point `mongod` at it, or use your own local MongoDB instance.

**Option A — Use the bundled data directory:**
```bash
mongod --dbpath "/path/to/CAT Assignment/backend/db_data"
```

**Option B — Use your default system MongoDB:**
```bash
# On Linux (systemd)
sudo systemctl start mongod

# On macOS (Homebrew)
brew services start mongodb-community
```

MongoDB should be listening on `mongodb://localhost:27017`.

---

### Step 2 — Install Backend Dependencies

```bash
cd "CAT Assignment/backend"
npm install
```

This installs: `express`, `mongoose`, `cors`, `dotenv`.

---

### Step 3 — Seed the Database (Optional but Recommended)

Populates the database with sample zones (Chennai), 3 responder units, and 2 resources:

```bash
cd "CAT Assignment/backend"
node seed.js
```

Expected output:
```
Connected for seeding...
Added Zones
Added Responders
Added Resources
Seeding complete!
```

> ⚠️ **Warning:** The seed script calls `deleteMany({})` on all collections before inserting. Do not run it on a production database.

---

### Step 4 — Start the Backend Server

```bash
cd "CAT Assignment/backend"
node server.js
```

Expected output:
```
Connected to MongoDB
Server running on port 5002
```

The API is now available at `http://localhost:5002`.

Verify with:
```bash
curl http://localhost:5002/health
# → {"status":"UP","timestamp":"..."}
```

---

### Step 5 — Open the Frontend

The frontend is a static single-page application — **no build step required**.

Simply open in your browser:
```bash
# Linux / macOS
xdg-open "CAT Assignment/frontend/index.html"
# or drag-and-drop the file into your browser
```

> **Important:** The frontend connects to `http://localhost:5002/api` directly. The backend must be running before opening the page.

---

## Environment Variables

Create a `.env` file inside the `backend/` directory to override defaults:

```env
# backend/.env
PORT=5002
MONGO_URI=mongodb://localhost:27017/rerdms
```

| Variable | Default | Description |
|---|---|---|
| `PORT` | `5002` | Port the Express server listens on |
| `MONGO_URI` | `mongodb://localhost:27017/rerdms` | MongoDB connection string |

---

## Features and UI Walkthrough

### Dashboard Layout
The main view is a two-column CSS Grid:
- **Left column (top):** Real-Time Tactical Map — Leaflet.js with CARTO dark tiles. Shows incident markers (red exclamation) and responder markers (blue ambulance icon).
- **Right column (full height):** Active Incidents Feed — scrollable list of all incidents with severity pills, zone name, time, and one-click **DISPATCH / RESOLVE / CLOSE** action buttons.
- **Left column (bottom):** Resource Distribution bar chart — zone-level aggregation of incident counts pulled from the `/stats/zones` endpoint.

### Report Emergency Modal
Triggered by the pulsing **REPORT EMERGENCY** button in the sidebar. The modal contains:
- A draggable Leaflet map for selecting incident location (coordinates sync to form inputs automatically).
- Fields: Caller Name, Phone, Incident Type (dropdown), Severity (1-5), Description.
- On submit, a `POST /api/calls` request is made; the backend auto-assigns the geographically correct zone.

### Dispatch Flow
1. An open incident shows a **DISPATCH** button.
2. Clicking dispatches the nearest available responder via `GET /api/responders/nearby` then `POST /api/dispatch`.
3. The dispatch is atomic — the responder is locked and the incident status transitions to `in_progress` in a single operation. If running on a standalone MongoDB (no Replica Set), the system gracefully falls back to a non-transactional path.

### Live Polling
All data refreshes every **5 seconds** via `setInterval` → `fetchData()`. No WebSocket or SSE is needed for this use case.

---

## Known Limitations & Future Improvements

| Area | Current State | Potential Improvement |
|---|---|---|
| **Real-time updates** | Polling every 5s | WebSocket / Server-Sent Events for true push |
| **Authentication** | None | JWT-based operator login |
| **Frontend framework** | Vanilla JS | React or Vue for component-based scalability |
| **Responder tracking** | Static seed location | GPS webhook integration for live location updates |
| **Notifications** | Browser `alert()` | Toaster notifications with history |
| **Offline support** | None | Service Worker + IndexedDB for offline incident drafts |
| **Tests** | None | Jest (backend unit), Playwright/Cypress (E2E) |
| **Production deployment** | Not configured | Docker Compose (MongoDB + Node) + Nginx static hosting |
| **Replica Set** | Optional fallback | Enable for full ACID transaction support |
| **Nav items** | Not wired | Incidents, Responders, Audit Logs views are placeholders |
