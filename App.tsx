import React, { useEffect, useState, useRef, useCallback } from 'react';
import TransportMap from './components/TransportMap';
import Sidebar from './components/Sidebar';
import ChatAssistant from './components/ChatAssistant';
import { fetchAllStations, fetchAllRoutes, fetchRoutePath } from './services/sparqlService';
import { getCachedRoute, getMotForRouteType, createFallbackGeometry } from './services/routingService';
import { geopsRealtimeService } from './services/geopsRealtimeService';
import { Station, Route, LiveVehicle, RouteGeometry, Bounds } from './types';

import SparqlQueryView from './components/SparqlQueryView';

// geOps API Key - Used for both Routing and Realtime APIs
const GEOPS_API_KEY = (import.meta as any).env?.VITE_GEOPS_API_KEY || 'YOUR_GEOPS_API_KEY';

function App() {
  const [view, setView] = useState<'map' | 'sparql'>('map');
  const [stations, setStations] = useState<Station[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [activeRoute, setActiveRoute] = useState<Route | null>(null);
  const [routePath, setRoutePath] = useState<Station[]>([]);
  const [routeGeometry, setRouteGeometry] = useState<RouteGeometry | null>(null);
  const [isLoadingRoute, setIsLoadingRoute] = useState(false);
  const [selectedStation, setSelectedStation] = useState<Station | null>(null);
  const [stationRoutes, setStationRoutes] = useState<Route[]>([]);
  const [liveVehicles, setLiveVehicles] = useState<LiveVehicle[]>([]);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [currentBounds, setCurrentBounds] = useState<Bounds | null>(null);
  const [currentZoom, setCurrentZoom] = useState(6);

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
      // Set the route filter on the realtime service to show only vehicles on this route
      geopsRealtimeService.setRouteFilter({
        lineName: activeRoute.name,
        shortName: activeRoute.shortName
      });
      
      const loadRoutePath = async () => {
        setIsLoadingRoute(true);
        setRouteGeometry(null);
        
        try {
          // Fetch specific stops for this route from KG
          const path = await fetchRoutePath(activeRoute.uri);
          setRoutePath(path);
          
          // Fetch realistic route geometry from geOps Routing API
          if (path.length >= 2 && GEOPS_API_KEY && GEOPS_API_KEY !== 'YOUR_GEOPS_API_KEY') {
            const mot = getMotForRouteType(activeRoute.type, activeRoute.shortName);
            console.log(`Fetching realistic ${mot} route for ${activeRoute.shortName} with ${path.length} stations...`);
            
            const geometry = await getCachedRoute(activeRoute.uri, path, mot, GEOPS_API_KEY);
            
            if (geometry) {
              console.log(`Got realistic route with ${geometry.coordinates.length} points`);
              console.log(geometry);
              setRouteGeometry(geometry);
            } else {
              console.log('Routing API returned no geometry, using fallback straight lines');
              setRouteGeometry(null);
            }
          } else if (path.length >= 2) {
            console.log('No geOps API key configured, using straight line fallback');
          }
        } catch (error) {
          console.error('Error loading route:', error);
        } finally {
          setIsLoadingRoute(false);
        }
      };
      loadRoutePath();
    } else {
      // Clear the route filter when no route is selected
      geopsRealtimeService.setRouteFilter(null);
      setRoutePath([]);
      setRouteGeometry(null);
    }
  }, [activeRoute]);

  // Debug: Track geometry changes
  useEffect(() => {
    console.log('routeGeometry changed:', routeGeometry ? `${routeGeometry.coordinates.length} points, first: [${routeGeometry.coordinates[0]}]` : 'null');
  }, [routeGeometry]);

  // Vehicle update callback - memoized to prevent reconnections
  const handleVehicleUpdate = useCallback((vehicles: LiveVehicle[]) => {
    setLiveVehicles(vehicles);
  }, []);

  // Connection state callback
  const handleConnectionChange = useCallback((connected: boolean) => {
    setRealtimeConnected(connected);
    console.log('[App] Realtime connection:', connected ? 'connected' : 'disconnected');
  }, []);

  // Connect to geOps Realtime WebSocket for live vehicle tracking
  useEffect(() => {
    if (!GEOPS_API_KEY || GEOPS_API_KEY === 'YOUR_GEOPS_API_KEY') {
      console.log('[App] No geOps API key configured, skipping realtime connection');
      return;
    }

    console.log('[App] Connecting to geOps Realtime API...');
    geopsRealtimeService.connect(GEOPS_API_KEY, handleVehicleUpdate, handleConnectionChange);

    return () => {
      console.log('[App] Disconnecting from geOps Realtime API...');
      geopsRealtimeService.disconnect();
    };
  }, [handleVehicleUpdate, handleConnectionChange]);

  // Update realtime bounds when map view changes
  useEffect(() => {
    if (currentBounds && realtimeConnected) {
      geopsRealtimeService.updateBounds(currentBounds, currentZoom);
    }
  }, [currentBounds, currentZoom, realtimeConnected]);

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
  const debounceTimer = useRef<NodeJS.Timeout | null>(null);

  const handleMapChange = (bounds: { north: number, south: number, east: number, west: number }, zoom: number) => {
    // Update current bounds for realtime service (immediately, no debounce for better vehicle tracking)
    setCurrentBounds(bounds);
    setCurrentZoom(zoom);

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
        onSelectStation={handleStationClick}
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
              routeGeometry={routeGeometry}
              vehicles={liveVehicles}
              onStationClick={handleStationClick}
              onMapChange={handleMapChange}
              selectedStation={selectedStation}
          />
        )}
        {view === 'sparql' && (
          <div className="w-full h-full pl-80">
            <SparqlQueryView />
          </div>
        )}
      </div>

      {/* AI Assistant - Only show on map view for now or keep it? Let's keep it but maybe hide if it overlaps */}
      {view === 'map' && <ChatAssistant routes={routes} stations={stations} />}

      {/* Realtime Connection Status */}
      <div className="absolute top-2 right-2 flex flex-col gap-1 pointer-events-none z-10">
        <div className={`flex items-center gap-2 px-2 py-1 rounded text-xs ${
          realtimeConnected ? 'bg-green-500/80 text-white' : 'bg-gray-500/80 text-gray-200'
        }`}>
          <span className={`w-2 h-2 rounded-full ${realtimeConnected ? 'bg-white animate-pulse' : 'bg-gray-400'}`} />
          {realtimeConnected ? `Live: ${liveVehicles.length} vehicles` : 'Realtime: Disconnected'}
        </div>
        {/* Info Warning for Mixed Content (Dev only) */}
        <span className="text-[10px] text-yellow-500 bg-black/50 px-2 py-1 rounded opacity-50">
            ⚠ Ensure HTTP allowed for 10.1.196.117
        </span>
      </div>
    </div>
  );
}

export default App;
