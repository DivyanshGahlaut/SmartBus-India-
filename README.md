# SmartBus India — Intelligent Public Transport Assistance Platform

SmartBus India is an intelligent public transit telemetry and commuter assistance platform designed for Indian transit networks. It provides driver tracking, passenger assistance, and operations management in a unified, responsive interface.

👉 **Live Demo:** [https://bussathi-c5b60.web.app/](https://bussathi-c5b60.web.app/)

---

## 🏗️ System Architecture

SmartBus India is designed as a single-page application (SPA) serving three portals from a single code bundle, backed by a unified sync layer that communicates with a live Firebase Realtime Database or falls back to a custom local broadcast channel.

```mermaid
graph TD
    subgraph Client Portals
        C[Commuter App /passenger]
        D[Driver Console /driver]
        A[Operations Hub /admin]
    end

    subgraph Sync Layer
        F[Firebase Realtime Database]
        L[Local Storage Tab Broadcaster]
    end

    subgraph Routing Engines
        O[OSRM Routing Server]
    end

    D -- "Publishes GPS coordinates & speed" --> F
    D -- "Local offline fallback" --> L
    F -- "Broadcasts live locations" --> C
    F -- "Broadcasts live locations" --> A
    L -- "Inter-tab broadcast sync" --> C
    L -- "Inter-tab broadcast sync" --> A

    C -- "Queries road distance & duration" --> O
    D -- "Queries route street geometries" --> O
```

---

## 🛠️ Engineering Highlights

### 1. Advanced Geolocation Pipeline (Driver Portal)
* **Moving-Average Coordinate Smoothing**: Captures pings via `navigator.geolocation.watchPosition` and processes them through a rolling 5-point Simple Moving Average (SMA) buffer to eliminate hardware sensor jitter.
* **Speed Outlier Rejection**: Computes speed between consecutive points. If the coordinate shift implies a velocity delta exceeding **100 km/h** (about 27.7 m/s), it is rejected as a GPS jump anomaly.
* **Map-Matching (GPS Snapping)**: Snaps the driver's raw/smoothed coordinates onto the closest road segment of the route polyline using vector projection mathematics. This locks the vehicle indicator to the winding road rather than drifting into adjacent structures on the map.
* **Non-Blocking Signal Indicators**: Geolocation timeouts are caught silently without interrupting the driver view. Visual status indicators are displayed in the header:
  * 🟢 **Live Device GPS Active**: Clean telemetry transmission.
  * 🟡 **Searching/Weak GPS...**: A timeout occurred, seeking a stronger satellite lock.
  * 🔴 **GPS Connection Lost**: Location permissions are denied or disabled.
* **Diagnostic Logging**: The system publishes both snapped coordinates (for commuter maps) and raw/smoothed coordinates (for developer diagnostics) to the database.

### 2. Smart Transit Routing & OSRM Integration
* **Street-Level Road Geometry**: Queries the free, public OSRM (Open Source Routing Machine) API to render actual winding street layouts on Leaflet maps rather than straight point-to-point lines.
* **Throttled Network Queries**: To prevent rate-limiting on the public OSRM instance, Passenger App ETA queries are cached. A new road-distance request is only triggered if the bus moves more than **50 meters** and at least **8 seconds** have passed.
* **Graceful Fallback**: If the device goes offline or OSRM is busy, the ETA calculation falls back to Haversine straight-line calculations at an assumed traffic average speed of 20 km/h.

### 3. Dual-Mode Synchronization Layer
* **Live Mode**: Detects environment parameters in `.env` and establishes WebSocket connections to the Firebase Realtime Database.
* **Offline Tab-Sync Mode**: If Firebase is unconfigured, it activates a custom synchronization channel using browser local storage events. This enables full real-time telemetry updates to sync instantly across separate windows or tabs.

---

## 🚀 Key Portal Features

### 1. Commuter Portal (`/passenger`)
* **Indian Landmark Search**: Type landmarks like `"Dyal Bagh Temple"` or `"EcoSpace Gate"` to resolve locations.
* **Nearest Stop Finder**: Calculates distance using the Haversine formula and maps to the nearest bus stop.
* **"Leave Home Now" Advisory**: Computes walking time to the nearest stop ($1.4\text{ m/s}$) against the bus's live ETA and alerts the user:
  * `"Plenty of time..."` (Bus ETA is far ahead of walk time)
  * `"Leave now!..."` (Bus arrives within 5 mins of walk time)
  * `"You might miss it!..."` (Bus arrives before you can walk there)
* **Saved Profiles**: Quick-save home/work landmarks to local storage.

### 2. Driver Console (`/driver`)
* **Dual Telemetry Modes**: Choose between **Simulation** (runs automated GPS interpolation along the route) and **Real Device GPS** (subscribes to actual phone sensor logs).
* **Load Monitors**: Driver panel options to update passenger loads (Empty, Seats Available, Crowded, Full) and route numbers.

### 3. Operations Hub (`/admin`)
* **Fleet Monitors**: Aggregated fleet metrics tracking active buses, average speed, and aggregate occupancy.
* **Live Fleet Map**: Watch all active buses and route paths simultaneously in real-time.
* **Trip Checkpoint Logger**: Query a vehicle's coordinate logs history (latitude, longitude, speed, load, and timestamp checkins).
* **CRUD Toggles**: Register new vehicle telemetry nodes or delete inactive ones.

---

## 🔌 Setup & Execution Instructions

### 1. Install Dependencies
```bash
npm install
```

### 2. Run the Development Server
```bash
npm run dev
```
Open the local URL (e.g., `http://localhost:5173`) in your browser.

> [!TIP]
> **Inter-Tab Simulator Demo**:
> To test the real-time syncing out-of-the-box, open the app in three side-by-side browser windows/tabs:
> - Tab 1: Onboarding page (`/`) or Driver App (`/driver`)
> - Tab 2: Passenger App (`/passenger`)
> - Tab 3: Admin Dashboard (`/admin`)
>
> In the Driver Console (Tab 1), select a route, keep it on **Simulation**, and click **Start Live Trip**. You will immediately see the bus begin moving on the maps in Tab 2 and Tab 3! Adjusting the speed or occupancy in Tab 1 will propagate instantly across all tabs.

### 3. Connect to a Live Firebase Project
1. Create a `.env` file from the `.env.example` template:
   ```bash
   cp .env.example .env
   ```
2. Fill in your Firebase Web SDK config credentials.
3. Restart the development server. The client will automatically detect the `.env` variables and switch from local storage simulation to the live Firebase database.

### 4. Deploy to Firebase Hosting
```bash
npm run build
npx firebase-tools login
npx firebase-tools deploy --only hosting
```
