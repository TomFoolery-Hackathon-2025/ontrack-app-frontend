# **OnTrack – Semantic Transport Dashboard**

<div align="center">
  <img src="public/logo.svg" alt="OnTrack Logo" width="120" />
  <br />
  <h3><i>Visualizing Public Transport via Semantic Knowledge Graphs & Real-time Data</i></h3>
</div>

---

## 📖 Overview

**OnTrack** (internally *TransGraph*) is a next-generation transport dashboard built for the **TomFoolery Hackathon 2025**.
It bridges the gap between static schedule data and real-time operations by combining a **GTFS Knowledge Graph** with **live telemetry**.

Unlike traditional transit apps that rely solely on REST APIs, OnTrack leverages **SPARQL** to query complex relationships between agencies, routes, and stations, while overlaying live vehicle positions from the **geOps Realtime API**.

---

## ✨ Key Features

### 🗺️ Interactive Transport Map

* **Live Tracking:** Real-time visualization of trains, buses, and trams using WebSocket data.
* **Smooth Interpolation:** Vehicles move smoothly across the map between update ticks.
* **Level-of-Detail (LOD):** Dynamic station filtering based on zoom level and hub importance.
* **Realistic Routing:** Fetches actual track geometries rather than straight lines.

### 🧠 Semantic Knowledge Graph Integration

* **SPARQL Powered:** All static data is fetched from a custom RDF Knowledge Graph.
* **Query Editor:** Built-in SPARQL editor for executing custom queries.
* **Graph Schema:** Ontology defined for Agencies, Routes, Stations, and sequences.

### 🚉 Live Station & Vehicle Intelligence

**Station Insights:**

* Agency distribution charts
* Live departure boards (DB HAFAS integration)
* Route connectivity

**Vehicle Details:**

* Real-time delays
* Next stops & arrival times
* Speed and heading

---

## 🛠️ Tech Stack

* **Frontend Framework:** React 19 + TypeScript
* **Build Tool:** Vite
* **Styling:** Tailwind CSS
* **Mapping:** `@vis.gl/react-google-maps`
* **Real-time Data:** geOps Tracker API (WebSocket)
* **Routing:** geOps Routing API
* **Data Querying:** SPARQL (Custom Endpoint) & Transport.rest

---

## 🚀 Getting Started

### **Prerequisites**

* Node.js (v18 or higher)
* npm or yarn

### **Installation**

Clone the repository:

```bash
git clone https://github.com/your-username/ontrack-frontend.git
cd ontrack-frontend
```

Install dependencies:

```bash
npm install
```

### **Environment Configuration**

Create a `.env` file in the project root (see `.env.example`):

```
VITE_GEOPS_API_KEY=your_geops_api_key_here
# Note: Google Maps API key is currently configured in TransportMap.tsx
```

### **Run the development server**

```bash
npm run dev
```

Then open **[http://localhost:8005](http://localhost:8005)** in your browser.

---

## 🧭 Application Structure

* **components/TransportMap.tsx** – Google Maps overlays, markers, vehicle rendering
* **services/sparqlService.ts** – Communication with the Knowledge Graph endpoint
* **services/geopsRealtimeService.ts** – WebSocket connection, buffer decoding, movement interpolation
* **components/Sidebar.tsx** – Main navigation and search
* **components/SparqlQueryView.tsx** – Interface for executing raw SPARQL queries

---

## 📊 Data Ontology

The project uses a custom RDF schema:
**`http://example.org/gtfs-de/`**

Key classes:

* **ex:Agency** – Transport operators
* **ex:Route** – Lines (e.g., “S8”, “U3”)
* **ex:Station** – Physical stops with coordinates
* **ex:RouteStation** – Helper nodes defining stop sequences

See **GRAPH_SCHEMA.md** for the full ontology.

---

## 🤝 Contributing

1. Fork the project
2. Create your feature branch

   ```bash
   git checkout -b feature/AmazingFeature
   ```
3. Commit your changes

   ```bash
   git commit -m "Add some AmazingFeature"
   ```
4. Push to the branch

   ```bash
   git push origin feature/AmazingFeature
   ```
5. Open a Pull Request

---

## 📄 License

Distributed under the **MIT License**.
See `LICENSE` for more information.
