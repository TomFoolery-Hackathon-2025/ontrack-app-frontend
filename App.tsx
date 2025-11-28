import React, { useEffect, useState } from 'react';
import TransportMap from './components/TransportMap';
import Sidebar from './components/Sidebar';
import ChatAssistant from './components/ChatAssistant';
import { fetchAllStations, fetchAllRoutes, fetchRoutePath } from './services/sparqlService';
import { Station, Route, LiveVehicle } from './types';

import SparqlQueryView from './components/SparqlQueryView';
import JourneyPlanner from './components/JourneyPlanner';

function App() {
  const [view, setView] = useState<'map' | 'sparql' | 'journey'>('map');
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
        
        // Simulation service will handle vehicle creation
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
        // Use the simulation service to calculate vehicle positions
        import('./services/simulationService').then(m => {
            const vehicles = m.simulateVehicles(activeRoute, routePath);
            setLiveVehicles(vehicles);
        });
    }, 1000); // Update every second for smooth animation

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
        currentView={view}
        onViewChange={setView}
      />

      {/* Main Content Area */}
      <div className="absolute inset-0 z-0">
        {view === 'map' && (
          <TransportMap 
              stations={activeRoute ? routePath : stations} 
              activeRoute={activeRoute}
              routePath={routePath}
              vehicles={liveVehicles}
              onStationClick={handleStationClick}
              onMapChange={handleMapChange}
          />
        )}
        {view === 'sparql' && (
          <div className="w-full h-full pl-80">
            <SparqlQueryView />
          </div>
        )}
        {view === 'journey' && (
          <div className="w-full h-full pl-80">
            <JourneyPlanner />
          </div>
        )}
      </div>

      {/* AI Assistant - Only show on map view for now or keep it? Let's keep it but maybe hide if it overlaps */}
      {view === 'map' && <ChatAssistant routes={routes} stations={stations} />}

      {/* Info Warning for Mixed Content (Dev only) */}
      <div className="absolute top-0 right-0 p-2 opacity-50 hover:opacity-100 transition-opacity pointer-events-none">
        <span className="text-[10px] text-yellow-500 bg-black/50 px-2 py-1 rounded">
            ⚠ Ensure HTTP allowed for 10.1.196.117
        </span>
      </div>
    </div>
  );
}

export default App;
