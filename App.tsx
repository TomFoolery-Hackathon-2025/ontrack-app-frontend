import React, { useEffect, useState } from 'react';
import TransportMap from './components/TransportMap';
import Sidebar from './components/Sidebar';
import ChatAssistant from './components/ChatAssistant';
import { fetchAllStations, fetchAllRoutes, fetchRoutePath } from './services/sparqlService';
import { Station, Route, LiveVehicle } from './types';

function App() {
  const [stations, setStations] = useState<Station[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [activeRoute, setActiveRoute] = useState<Route | null>(null);
  const [routePath, setRoutePath] = useState<Station[]>([]);
  const [selectedStation, setSelectedStation] = useState<Station | null>(null);
  const [stationRoutes, setStationRoutes] = useState<Route[]>([]);
  const [liveVehicles, setLiveVehicles] = useState<LiveVehicle[]>([]);

  // Initial Data Load from SPARQL Endpoint
  useEffect(() => {
    const loadData = async () => {
      try {
        const [stationsData, routesData] = await Promise.all([
          // fetchAllStations(), // No longer needed as we fetch by bounds
          Promise.resolve([]), // Placeholder to keep structure if needed or just remove
          fetchAllRoutes()
        ]);
        setStations([]); // Start empty, let bounds fetch populate
        setRoutes(routesData);
      } catch (err) {
        console.error("Critical error loading initial data:", err);
      }
    };
    loadData();
  }, []);

  // Handle Route Selection
  useEffect(() => {
    if (activeRoute) {
      const loadRoutePath = async () => {
        // Fetch specific stops for this route from KG
        const path = await fetchRoutePath(activeRoute.uri);
        setRoutePath(path);
        
        // Setup Live Vehicle Simulation for this route
        if (path.length > 1) {
            // Put a vehicle at the start
            setLiveVehicles([{
                id: `veh-${activeRoute.id}`,
                routeId: activeRoute.id,
                lat: path[0].lat,
                lng: path[0].lng,
                heading: 0,
                status: 'On Time'
            }]);
        }
      };
      loadRoutePath();
    } else {
      setRoutePath([]);
      setLiveVehicles([]);
    }
  }, [activeRoute]);

  // Live Vehicle Simulation Interval
  useEffect(() => {
    if (!activeRoute || routePath.length < 2) return;

    const interval = setInterval(() => {
        setLiveVehicles(prev => {
            return prev.map(v => {
                // Find next target station index based on rough proximity or stored index
                // For simplicity, we just lerp between stations in a cycle
                // This is a "Visual Simulation" as requested for the dashboard demo
                
                // Simple logic: jitter the position slightly to simulate movement for the hackathon demo
                // A real implementation would interpolate between current station and next station
                const newLat = v.lat + (Math.random() - 0.5) * 0.001;
                const newLng = v.lng + (Math.random() - 0.5) * 0.001;
                
                return { ...v, lat: newLat, lng: newLng };
            });
        });
    }, 2000);

    return () => clearInterval(interval);
  }, [activeRoute, routePath]);

  const handleStationClick = async (station: Station) => {
    setSelectedStation(station);
    // Fetch routes for this station
    const routes = await import('./services/sparqlService').then(m => m.fetchRoutesForStation(station.uri));
    setStationRoutes(routes);
  };

  const handleReset = () => {
    setActiveRoute(null);
    setSelectedStation(null);
    setStationRoutes([]);
  };

  // Debounce ref
  const debounceTimer = React.useRef<NodeJS.Timeout | null>(null);

  const handleMapChange = (bounds: { north: number, south: number, east: number, west: number }, zoom: number) => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);

    debounceTimer.current = setTimeout(async () => {
        // Calculate minImportance based on zoom (same logic as client-side, but for fetching)
        let minImportance = 50;
        if (zoom >= 14) minImportance = 0;
        else if (zoom >= 12) minImportance = 5;
        else if (zoom >= 10) minImportance = 10;
        else if (zoom >= 8) minImportance = 20;
        else minImportance = 40;

        // Fetch stations with limit of 50
        const newStations = await import('./services/sparqlService').then(m => m.fetchStationsInBounds(bounds, minImportance, 50));
        
        // Replace existing stations to strictly show top 50 in current view
        setStations(newStations);
    }, 500); // 500ms debounce
  };

  return (
    <div className="relative w-full h-screen bg-slate-900 overflow-hidden">
      
      {/* Sidebar */}
      <Sidebar 
        routes={routes} 
        activeRoute={activeRoute} 
        onSelectRoute={setActiveRoute}
        onReset={handleReset}
        selectedStation={selectedStation}
        stationRoutes={stationRoutes}
      />

      {/* Main Map Area */}
      <div className="absolute inset-0 z-0">
        <TransportMap 
            stations={activeRoute ? routePath : stations} 
            activeRoute={activeRoute}
            routePath={routePath}
            vehicles={liveVehicles}
            onStationClick={handleStationClick}
            onMapChange={handleMapChange}
        />
      </div>

      {/* AI Assistant */}
      <ChatAssistant routes={routes} stations={stations} />

      {/* Info Warning for Mixed Content (Dev only) */}
      <div className="absolute top-0 right-0 p-2 opacity-50 hover:opacity-100 transition-opacity">
        <span className="text-[10px] text-yellow-500 bg-black/50 px-2 py-1 rounded">
            ⚠ Ensure HTTP allowed for 10.1.196.117
        </span>
      </div>
    </div>
  );
}

export default App;
