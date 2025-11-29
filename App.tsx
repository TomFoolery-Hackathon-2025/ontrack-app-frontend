import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import TransportMap from './components/TransportMap';
import Sidebar from './components/Sidebar';
import { fetchAllStations, fetchAllRoutes, fetchRoutePath } from './services/sparqlService';
import { getCachedRoute, getMotForRouteType, createFallbackGeometry } from './services/routingService';
import { geopsRealtimeService } from './services/geopsRealtimeService';
import { Station, Route, LiveVehicle, RouteGeometry, Bounds } from './types';

import SparqlQueryView from './components/SparqlQueryView';

// geOps API Key - Used for both Routing and Realtime APIs
const GEOPS_API_KEY = (import.meta as any).env?.VITE_GEOPS_API_KEY || 'YOUR_GEOPS_API_KEY';

import { Departure } from './types';
import { getDepartures } from './services/realtimeService';

// Station Info Panel - shows when a station is clicked
interface StationInfoPanelProps {
  station: Station;
  stationRoutes: Route[];
  onClose: () => void;
  onSelectRoute: (route: Route) => void;
}

const StationInfoPanel: React.FC<StationInfoPanelProps> = ({ 
  station, 
  stationRoutes, 
  onClose, 
  onSelectRoute 
}) => {
  const [departures, setDepartures] = useState<Departure[]>([]);
  const [loadingDepartures, setLoadingDepartures] = useState(false);

  useEffect(() => {
    setLoadingDepartures(true);
    getDepartures(station).then(deps => {
      setDepartures(deps);
      setLoadingDepartures(false);
    });

    // Auto-refresh every minute
    const interval = setInterval(() => {
      getDepartures(station).then(setDepartures);
    }, 60000);

    return () => clearInterval(interval);
  }, [station]);

  const formatTime = (isoString: string) => {
    const date = new Date(isoString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const getDelayColor = (delay: number) => {
    if (delay > 5) return 'text-red-500';
    if (delay > 0) return 'text-orange-400';
    return 'text-green-400';
  };

  // Group routes by type
  const groupedRoutes = useMemo(() => {
    return stationRoutes.reduce((acc, route) => {
      let typeName = route.type || 'Other';
      if (route.shortName.startsWith('ICE')) {
        typeName = 'ICE';
      }
      if (!acc[typeName]) acc[typeName] = [];
      acc[typeName].push(route);
      return acc;
    }, {} as Record<string, Route[]>);
  }, [stationRoutes]);

  // Calculate agency distribution for pie chart
  const agencyDistribution = useMemo(() => {
    if (!stationRoutes || stationRoutes.length === 0) return [];

    const counts: Record<string, number> = {};
    let total = 0;

    stationRoutes.forEach(route => {
      const agency = route.agency || 'Unknown Agency';
      counts[agency] = (counts[agency] || 0) + 1;
      total++;
    });

    // Convert to array and sort by count descending
    return Object.entries(counts)
      .map(([name, count]) => ({ name, count, percentage: (count / total) * 100 }))
      .sort((a, b) => b.count - a.count);
  }, [stationRoutes]);

  // Generate pie chart segments
  const pieSegments = useMemo(() => {
    let cumulativePercent = 0;
    const colors = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#6366F1', '#14B8A6'];
    
    return agencyDistribution.map((item, index) => {
      const startPercent = cumulativePercent;
      const endPercent = cumulativePercent + item.percentage;
      cumulativePercent = endPercent;

      // Calculate coordinates (radius 1)
      // Adjust start angle to -90 deg (top)
      const startRad = 2 * Math.PI * (startPercent / 100) - Math.PI / 2;
      const endRad = 2 * Math.PI * (endPercent / 100) - Math.PI / 2;

      const x1 = Math.cos(startRad);
      const y1 = Math.sin(startRad);
      const x2 = Math.cos(endRad);
      const y2 = Math.sin(endRad);

      // Determine if arc is > 180 degrees
      const largeArcFlag = item.percentage > 50 ? 1 : 0;

      // SVG Path
      const pathData = `M 0 0 L ${x1} ${y1} A 1 1 0 ${largeArcFlag} 1 ${x2} ${y2} Z`;
      
      return { ...item, pathData, color: colors[index % colors.length] };
    });
  }, [agencyDistribution]);

  return (
    <div className="absolute left-0 top-14 w-[500px] h-[calc(100vh-3.5rem)] bg-slate-900/95 backdrop-blur-md border-r border-slate-700/50 shadow-2xl z-30 overflow-hidden animate-in slide-in-from-left duration-200 flex flex-col">
      {/* Header */}
      <div className="p-6 border-b border-slate-700/50 bg-slate-800/50 shrink-0">
        <div className="flex justify-between items-start">
          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-2xl text-white truncate">{station.name}</h3>
            <div className="mt-2 text-sm text-slate-400 flex gap-4">
              <span>Lat: {station.lat.toFixed(4)}</span>
              <span>Lng: {station.lng.toFixed(4)}</span>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="text-slate-400 hover:text-white p-2 hover:bg-slate-700 rounded-lg transition-colors"
          >
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {/* Routes at this station */}
        <div className="p-6 border-b border-slate-700/50">
          <h4 className="text-sm font-bold text-slate-400 mb-4 uppercase tracking-wider">Routes at this station</h4>
          
          {stationRoutes.length > 0 ? (
            Object.entries(groupedRoutes)
              .sort(([a], [b]) => {
                if (a === 'ICE') return -1;
                if (b === 'ICE') return 1;
                return a.localeCompare(b);
              })
              .map(([type, typeRoutes]) => (
                <div key={type} className="mb-5 last:mb-0">
                  <h5 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                    {type}
                  </h5>
                  <div className="flex flex-wrap gap-2">
                    {(typeRoutes as Route[]).map(route => {
                      const isICE = route.shortName.startsWith('ICE');
                      const bgColor = isICE ? '#ef4444' : (route.color || '#3b82f6');
                      const iceNumber = isICE ? route.shortName.replace('ICE', '').trim() : '';
                      
                      return (
                        <button 
                          key={route.uri}
                          onClick={() => onSelectRoute(route)}
                          className="px-3 py-1.5 rounded-md text-sm font-bold text-white hover:opacity-80 transition-opacity shadow-sm flex items-center justify-center gap-1.5"
                          style={{ backgroundColor: bgColor, color: route.textColor || '#fff' }}
                          title={route.name}
                        >
                          {isICE ? (
                            <>
                              <img src="/ice_logo.png" alt="ICE" className="h-4 w-auto object-contain invert brightness-0" />
                              <span>{iceNumber}</span>
                            </>
                          ) : (
                            route.shortName
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
          ) : (
            <span className="text-sm text-slate-500">Loading routes...</span>
          )}
        </div>

        {/* Agency Distribution Chart */}
        {pieSegments.length > 0 && (
          <div className="p-6 border-b border-slate-700/50">
            <h4 className="text-sm font-bold text-slate-400 mb-6 uppercase tracking-wider">Agency Distribution</h4>
            <div className="flex flex-col items-center gap-6">
              {/* Chart */}
              <div className="relative w-48 h-48 flex-shrink-0">
                <svg viewBox="-1 -1 2 2" className="w-full h-full transform -rotate-90">
                  {pieSegments.length === 1 ? (
                     <circle cx="0" cy="0" r="1" fill={pieSegments[0].color} />
                  ) : (
                    pieSegments.map((segment, i) => (
                      <path key={i} d={segment.pathData} fill={segment.color} stroke="rgba(15, 23, 42, 0.95)" strokeWidth="0.02" />
                    ))
                  )}
                </svg>
                {/* Donut Hole */}
                <div className="absolute inset-0 m-auto w-24 h-24 bg-slate-900/95 rounded-full flex items-center justify-center shadow-inner">
                  <div className="text-center">
                    <span className="block text-2xl font-bold text-white">{agencyDistribution.length}</span>
                    <span className="text-[10px] text-slate-500 uppercase tracking-wider">Agencies</span>
                  </div>
                </div>
              </div>
              
              {/* Legend */}
              <div className="w-full">
                <div className="grid grid-cols-1 gap-2">
                  {pieSegments.slice(0, 6).map((segment, i) => (
                    <div key={i} className="flex items-center gap-3 text-sm text-slate-300 bg-slate-800/30 p-2 rounded border border-slate-700/30">
                      <span className="w-3 h-3 rounded-full flex-shrink-0 shadow-sm" style={{ backgroundColor: segment.color }} />
                      <span className="truncate flex-1 font-medium" title={segment.name}>{segment.name}</span>
                      <span className="text-slate-400 font-mono">{Math.round(segment.percentage)}%</span>
                    </div>
                  ))}
                  {pieSegments.length > 6 && (
                    <div className="text-xs text-slate-500 text-center italic mt-2">
                      + {pieSegments.length - 6} more agencies...
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Live Departures */}
        <div className="p-6">
          <div className="flex justify-between items-center mb-4">
            <h4 className="text-sm font-bold text-slate-400 uppercase tracking-wider">Live Departures</h4>
            {loadingDepartures && <span className="text-xs text-emerald-400 animate-pulse font-medium">Updating...</span>}
          </div>
          
          <div className="space-y-3">
            {departures.length > 0 ? departures.slice(0, 10).map((dep, idx) => (
              <div key={idx} className="flex justify-between items-center text-sm bg-slate-800/50 p-3 rounded-lg border border-slate-700/50 hover:bg-slate-800 transition-colors">
                <div className="flex items-center gap-3 overflow-hidden">
                  <span className="font-bold text-white bg-slate-700 px-2 py-1 rounded text-sm min-w-[3em] text-center shadow-sm">
                    {dep.line}
                  </span>
                  <span className="text-slate-300 truncate font-medium" title={dep.direction}>
                    {dep.direction}
                  </span>
                </div>
                <div className="text-right min-w-[70px]">
                  <div className="text-white font-mono text-sm">{formatTime(dep.time)}</div>
                  {dep.delay !== 0 && (
                    <div className={`text-xs font-bold mt-0.5 ${getDelayColor(dep.delay)}`}>
                      {dep.delay > 0 ? `+${dep.delay}` : dep.delay} min
                    </div>
                  )}
                </div>
              </div>
            )) : (
              <div className="text-sm text-slate-500 text-center py-4 bg-slate-800/30 rounded-lg border border-slate-700/30 border-dashed">
                {loadingDepartures ? 'Loading live data...' : 'No departures found'}
              </div>
            )}
          </div>
          
          <div className="mt-6 text-xs text-slate-600 text-center">
            Data provided by Deutsche Bahn API
          </div>
        </div>
      </div>
    </div>
  );
};

// All vehicle types with their colors and display labels
const VEHICLE_TYPE_CONFIG: Record<string, { label: string; color: string }> = {
  'rail': { label: 'Train', color: '#DC2626' },       // Red
  'subway': { label: 'Subway', color: '#2563EB' },    // Blue
  'tram': { label: 'Tram', color: '#16A34A' },        // Green
  'bus': { label: 'Bus', color: '#9333EA' },          // Purple
  'ferry': { label: 'Ferry', color: '#0891B2' },      // Cyan
  'coach': { label: 'Coach', color: '#EA580C' },      // Orange
  'gondola': { label: 'Gondola', color: '#F59E0B' },  // Amber
  'funicular': { label: 'Funicular', color: '#EC4899' }, // Pink
};

// Legend component for the map - dynamically shows only visible vehicle types
const MapLegend: React.FC<{ vehicles: LiveVehicle[] }> = ({ vehicles }) => {
  // Get unique vehicle types currently visible on the map
  const visibleTypes = useMemo(() => {
    const types = new Set<string>();
    vehicles.forEach(v => {
      if (v.type) {
        types.add(v.type);
      }
    });
    return Array.from(types);
  }, [vehicles]);

  // Don't show legend if no vehicles are visible
  if (visibleTypes.length === 0) {
    return null;
  }

  // Sort by a consistent order for stability
  const typeOrder = ['rail', 'subway', 'tram', 'bus', 'coach', 'ferry', 'gondola', 'funicular'];
  const sortedTypes = visibleTypes.sort((a, b) => {
    const aIndex = typeOrder.indexOf(a);
    const bIndex = typeOrder.indexOf(b);
    return (aIndex === -1 ? 999 : aIndex) - (bIndex === -1 ? 999 : bIndex);
  });

  return (
    <div className="absolute bottom-20 right-8 bg-slate-900/95 backdrop-blur-md border border-slate-700/50 rounded-xl px-6 py-5 z-20 shadow-2xl">
      <h4 className="text-sm font-bold text-slate-400 mb-4 uppercase tracking-wider">Legend</h4>
      <div className="space-y-3">
        {sortedTypes.map((type) => {
          const config = VEHICLE_TYPE_CONFIG[type] || { label: type, color: '#6B7280' };
          return (
            <div key={type} className="flex items-center gap-3">
              <div 
                className="w-4 h-4 rounded-full shadow-sm" 
                style={{ backgroundColor: config.color }}
              />
              <span className="text-base font-medium text-white">{config.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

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
  
  // Transit layer state - persisted in localStorage
  const [showTransitLayer, setShowTransitLayer] = useState(() => {
    const saved = localStorage.getItem('transgraph-transit-layer');
    return saved !== null ? JSON.parse(saved) : false;
  });

  // Persist transit layer preference
  useEffect(() => {
    localStorage.setItem('transgraph-transit-layer', JSON.stringify(showTransitLayer));
  }, [showTransitLayer]);

  const toggleTransitLayer = useCallback(() => {
    setShowTransitLayer((prev: boolean) => !prev);
  }, []);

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

  // Track if we've initialized the connection (prevents React StrictMode double-connect)
  const connectionInitialized = useRef(false);

  // Connect to geOps Realtime WebSocket for live vehicle tracking
  useEffect(() => {
    if (!GEOPS_API_KEY || GEOPS_API_KEY === 'YOUR_GEOPS_API_KEY') {
      console.log('[App] No geOps API key configured, skipping realtime connection');
      return;
    }

    // Only connect once - the service handles reconnections internally
    if (!connectionInitialized.current) {
      connectionInitialized.current = true;
      console.log('[App] Connecting to geOps Realtime API...');
      geopsRealtimeService.connect(GEOPS_API_KEY, handleVehicleUpdate, handleConnectionChange);
    }

    return () => {
      // Only disconnect on actual unmount, not StrictMode cleanup
      // The service will handle reconnections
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
      
      {/* Top Navigation */}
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
        showTransitLayer={showTransitLayer}
        onToggleTransitLayer={toggleTransitLayer}
      />

      {/* Main Content Area */}
      <div className="absolute inset-0 pt-14 z-0">
        {view === 'map' && (
          <>
            <TransportMap 
                stations={activeRoute ? routePath : stations} 
                activeRoute={activeRoute}
                routePath={routePath}
                routeGeometry={routeGeometry}
                vehicles={liveVehicles}
                onStationClick={handleStationClick}
                onMapChange={handleMapChange}
                selectedStation={selectedStation}
                showTransitLayer={showTransitLayer}
            />
            <MapLegend vehicles={liveVehicles} />
            
            {/* Station Info Panel */}
            {selectedStation && (
              <StationInfoPanel
                station={selectedStation}
                stationRoutes={stationRoutes}
                onClose={handleReset}
                onSelectRoute={setActiveRoute}
              />
            )}
          </>
        )}
        {view === 'sparql' && (
          <div className="w-full h-full">
            <SparqlQueryView />
          </div>
        )}
      </div>


      {/* Realtime Connection Status */}
      <div className="absolute top-16 right-4 flex flex-col gap-1 pointer-events-none z-10">
        <div className={`flex items-center gap-2 px-2 py-1 rounded text-xs ${
          realtimeConnected ? 'bg-green-500/80 text-white' : 'bg-gray-500/80 text-gray-200'
        }`}>
          <span className={`w-2 h-2 rounded-full ${realtimeConnected ? 'bg-white animate-pulse' : 'bg-gray-400'}`} />
          {realtimeConnected ? `Live: ${liveVehicles.length} vehicles` : 'Realtime: Disconnected'}
        </div>
      </div>
    </div>
  );
}

export default App;
