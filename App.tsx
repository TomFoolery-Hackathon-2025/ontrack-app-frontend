import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import TransportMap from './components/TransportMap';
import Sidebar from './components/Sidebar';
import { fetchAllStations, fetchAllRoutes, fetchRoutePath } from './services/sparqlService';
import { getCachedRoute, getMotForRouteType, createFallbackGeometry } from './services/routingService';
import { geopsRealtimeService } from './services/geopsRealtimeService';
import { Station, Route, LiveVehicle, RouteGeometry, Bounds, TrainDetails, TrainStation } from './types';

import SparqlQueryView from './components/SparqlQueryView';

// geOps API Key - Used for both Routing and Realtime APIs
const GEOPS_API_KEY = (import.meta as any).env?.VITE_GEOPS_API_KEY || 'YOUR_GEOPS_API_KEY';

import { Departure } from './types';
import { getDepartures, DeparturesResult } from './services/realtimeService';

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
  const [departureSource, setDepartureSource] = useState<{ name?: string; distance?: number } | null>(null);

  useEffect(() => {
    setLoadingDepartures(true);
    setDepartureSource(null);
    
    getDepartures(station).then((result: DeparturesResult) => {
      setDepartures(result.departures);
      if (result.sourceStation) {
        setDepartureSource({ name: result.sourceStation, distance: result.distance });
      }
      setLoadingDepartures(false);
    });

    // Auto-refresh every minute
    const interval = setInterval(() => {
      getDepartures(station).then((result: DeparturesResult) => {
        setDepartures(result.departures);
        if (result.sourceStation) {
          setDepartureSource({ name: result.sourceStation, distance: result.distance });
        }
      });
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
    <div className="absolute left-4 top-20 w-80 bg-slate-900/95 backdrop-blur-md border border-slate-700/50 rounded-xl shadow-2xl z-30 overflow-hidden animate-in slide-in-from-left duration-200">
      {/* Header */}
      <div className="p-4 border-b border-slate-700/50 bg-slate-800/50">
        <div className="flex justify-between items-start">
          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-lg text-white truncate">{station.name}</h3>
            <div className="mt-1 text-xs text-slate-400 flex gap-3">
              <span>Lat: {station.lat.toFixed(4)}</span>
              <span>Lng: {station.lng.toFixed(4)}</span>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="text-slate-400 hover:text-white p-1 hover:bg-slate-700 rounded transition-colors"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="max-h-[60vh] overflow-y-auto">
        {/* Routes at this station */}
        <div className="p-4 border-b border-slate-700/50">
          <h4 className="text-xs font-semibold text-slate-400 mb-3 uppercase tracking-wider">Routes at this station</h4>
          
          {stationRoutes.length > 0 ? (
            Object.entries(groupedRoutes)
              .sort(([a], [b]) => {
                if (a === 'ICE') return -1;
                if (b === 'ICE') return 1;
                return a.localeCompare(b);
              })
              .map(([type, typeRoutes]) => (
                <div key={type} className="mb-3 last:mb-0">
                  <h5 className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                    {type}
                  </h5>
                  <div className="flex flex-wrap gap-1.5">
                    {(typeRoutes as Route[]).map(route => {
                      const isICE = route.shortName.startsWith('ICE');
                      const bgColor = isICE ? '#ef4444' : (route.color || '#3b82f6');
                      const iceNumber = isICE ? route.shortName.replace('ICE', '').trim() : '';
                      
                      return (
                        <button 
                          key={route.uri}
                          onClick={() => onSelectRoute(route)}
                          className="px-2 py-1 rounded text-xs font-bold text-white hover:opacity-80 transition-opacity shadow-sm flex items-center justify-center gap-1"
                          style={{ backgroundColor: bgColor, color: route.textColor || '#fff' }}
                          title={route.name}
                        >
                          {isICE ? (
                            <>
                              <img src="/ice_logo.png" alt="ICE" className="h-3 w-auto object-contain invert brightness-0" />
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
            <span className="text-xs text-slate-500">Loading routes...</span>
          )}
        </div>

        {/* Agency Distribution Chart */}
        {pieSegments.length > 0 && (
          <div className="p-4 border-b border-slate-700/50">
            <h4 className="text-xs font-semibold text-slate-400 mb-3 uppercase tracking-wider">Agency Distribution</h4>
            <div className="flex gap-4 items-center">
              {/* Chart */}
              <div className="relative w-20 h-20 flex-shrink-0">
                <svg viewBox="-1 -1 2 2" className="w-full h-full transform -rotate-90">
                  {pieSegments.length === 1 ? (
                     <circle cx="0" cy="0" r="1" fill={pieSegments[0].color} />
                  ) : (
                    pieSegments.map((segment, i) => (
                      <path key={i} d={segment.pathData} fill={segment.color} stroke="rgba(15, 23, 42, 0.95)" strokeWidth="0.05" />
                    ))
                  )}
                </svg>
                {/* Donut Hole */}
                <div className="absolute inset-0 m-auto w-10 h-10 bg-slate-900/95 rounded-full flex items-center justify-center">
                  <span className="text-[10px] font-bold text-slate-400">{agencyDistribution.length}</span>
                </div>
              </div>
              
              {/* Legend */}
              <div className="flex-1 min-w-0 overflow-hidden">
                <div className="flex flex-col gap-1">
                  {pieSegments.slice(0, 4).map((segment, i) => (
                    <div key={i} className="flex items-center gap-2 text-[10px] text-slate-300">
                      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: segment.color }} />
                      <span className="truncate flex-1" title={segment.name}>{segment.name}</span>
                      <span className="text-slate-500">{Math.round(segment.percentage)}%</span>
                    </div>
                  ))}
                  {pieSegments.length > 4 && (
                    <div className="text-[10px] text-slate-500 pl-4 italic">
                      + {pieSegments.length - 4} more...
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Live Departures */}
        <div className="p-4">
          <div className="flex justify-between items-center mb-3">
            <div>
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Live Departures</h4>
              {departureSource && (
                <p className="text-[10px] text-amber-400/80 mt-0.5">
                  From {departureSource.name} {departureSource.distance && `(${departureSource.distance}m away)`}
                </p>
              )}
            </div>
            {loadingDepartures && <span className="text-[10px] text-emerald-400 animate-pulse">Updating...</span>}
          </div>
          
          <div className="space-y-2">
            {departures.length > 0 ? departures.slice(0, 8).map((dep, idx) => (
              <div key={idx} className="flex justify-between items-center text-sm bg-slate-800/50 p-2 rounded-lg border border-slate-700/50">
                <div className="flex items-center gap-2 overflow-hidden">
                  <span className="font-bold text-white bg-slate-700 px-1.5 py-0.5 rounded text-xs min-w-[2.5em] text-center">
                    {dep.line}
                  </span>
                  <span className="text-slate-300 truncate text-xs" title={dep.direction}>
                    {dep.direction}
                  </span>
                </div>
                <div className="text-right min-w-[60px]">
                  <div className="text-white font-mono text-xs">{formatTime(dep.time)}</div>
                  {dep.delay !== 0 && (
                    <div className={`text-[10px] font-bold ${getDelayColor(dep.delay)}`}>
                      {dep.delay > 0 ? `+${dep.delay}` : dep.delay} min
                    </div>
                  )}
                </div>
              </div>
            )) : (
              <div className="text-xs text-slate-500 text-center py-2">
                {loadingDepartures ? 'Loading live data...' : 'No departures found in this area'}
              </div>
            )}
          </div>
          
          <div className="mt-3 text-[10px] text-slate-600 text-center">
            Data provided by Deutsche Bahn HAFAS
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

// Default enabled vehicle types
const ALL_VEHICLE_TYPES = Object.keys(VEHICLE_TYPE_CONFIG);

// Vehicle type filter component - allows toggling visibility of each type
interface VehicleTypeFilterProps {
  vehicles: LiveVehicle[];
  enabledTypes: Set<string>;
  onToggleType: (type: string) => void;
}

const VehicleTypeFilter: React.FC<VehicleTypeFilterProps> = ({ vehicles, enabledTypes, onToggleType }) => {
  // Get unique vehicle types currently available (from all vehicles in view)
  const availableTypes = useMemo(() => {
    const types = new Set<string>();
    vehicles.forEach(v => {
      if (v.type) {
        types.add(v.type);
      }
    });
    return Array.from(types);
  }, [vehicles]);

  // Don't show filter if no vehicles are available
  if (availableTypes.length === 0) {
    return null;
  }

  // Sort by a consistent order for stability
  const typeOrder = ['rail', 'subway', 'tram', 'bus', 'coach', 'ferry', 'gondola', 'funicular'];
  const sortedTypes = availableTypes.sort((a, b) => {
    const aIndex = typeOrder.indexOf(a);
    const bIndex = typeOrder.indexOf(b);
    return (aIndex === -1 ? 999 : aIndex) - (bIndex === -1 ? 999 : bIndex);
  });

  return (
    <div className="absolute bottom-6 right-6 bg-slate-900/90 backdrop-blur-md border border-slate-700/50 rounded-lg px-4 py-3 z-20 shadow-xl">
      <h4 className="text-xs font-semibold text-slate-400 mb-2 uppercase tracking-wider">Vehicle Types</h4>
      <div className="space-y-1.5">
        {sortedTypes.map((type) => {
          const config = VEHICLE_TYPE_CONFIG[type] || { label: type, color: '#6B7280' };
          const isEnabled = enabledTypes.has(type);
          const count = vehicles.filter(v => v.type === type).length;
          
          return (
            <button
              key={type}
              onClick={() => onToggleType(type)}
              className={`flex items-center gap-2 w-full text-left transition-opacity ${
                isEnabled ? 'opacity-100' : 'opacity-40'
              }`}
            >
              <div 
                className={`w-3 h-3 rounded-full border-2 transition-all ${
                  isEnabled ? 'border-transparent' : 'border-slate-500 bg-transparent'
                }`}
                style={{ backgroundColor: isEnabled ? config.color : 'transparent' }}
              />
              <span className="text-sm text-white flex-1">{config.label}</span>
              <span className="text-xs text-slate-500">{count}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

// Coordinate conversion constants (Web Mercator EPSG:3857 -> WGS84)
const EARTH_RADIUS = 6378137;

function mercatorXToLng(x: number): number {
  return (x / (Math.PI * EARTH_RADIUS)) * 180;
}

function mercatorYToLat(y: number): number {
  const latRad = 2 * Math.atan(Math.exp(y / EARTH_RADIUS)) - Math.PI / 2;
  return latRad * 180 / Math.PI;
}

// Vehicle Info Panel - shows when a vehicle is clicked
interface VehicleInfoPanelProps {
  vehicle: LiveVehicle;
  trainDetails: TrainDetails | null;
  isLoading: boolean;
  onClose: () => void;
  onStationClick: (station: Station) => void;
}

const VehicleInfoPanel: React.FC<VehicleInfoPanelProps> = ({ 
  vehicle, 
  trainDetails, 
  isLoading,
  onClose,
  onStationClick
}) => {
  const formatTime = (isoString: string | null) => {
    if (!isoString) return '--:--';
    const date = new Date(isoString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  // Normalize delay - some feeds report in milliseconds instead of seconds
  const normalizeDelay = (delay: number | null | undefined): number => {
    if (delay == null || isNaN(delay)) return 0;
    // If delay > 3600 (1 hour in seconds seems unreasonable), assume it's in milliseconds
    if (delay > 3600) {
      return Math.round(delay / 1000);
    }
    return delay;
  };

  const formatDelay = (delay: number | null | undefined) => {
    if (delay == null || isNaN(delay) || delay === 0) return null;
    const normalizedDelay = normalizeDelay(delay);
    const minutes = Math.round(normalizedDelay / 60);
    if (minutes === 0 || isNaN(minutes)) return null;
    return minutes > 0 ? `+${minutes}` : `${minutes}`;
  };

  const getDelayColor = (delay: number | null | undefined) => {
    if (delay == null || isNaN(delay) || delay === 0) return 'text-green-400';
    const normalizedDelay = normalizeDelay(delay);
    const minutes = Math.round(normalizedDelay / 60);
    if (isNaN(minutes)) return 'text-green-400';
    if (minutes > 5) return 'text-red-500';
    if (minutes > 0) return 'text-orange-400';
    return 'text-green-400';
  };

  // Convert TrainStation to Station for clicking
  const trainStationToStation = (trainStation: TrainStation, idx: number): Station => {
    // Convert Web Mercator [x, y] to WGS84 [lat, lng]
    const lng = mercatorXToLng(trainStation.coordinate[0]);
    const lat = mercatorYToLat(trainStation.coordinate[1]);
    
    return {
      id: trainStation.stationId || `train-station-${idx}`,
      uri: trainStation.stopUID || `urn:train-station:${trainStation.stationName.replace(/\s+/g, '-').toLowerCase()}`,
      name: trainStation.stationName,
      lat,
      lng
    };
  };

  // Find current station (first non-passed station)
  const currentStationIndex = useMemo(() => {
    if (!trainDetails?.stations) return -1;
    const now = new Date();
    return trainDetails.stations.findIndex(s => {
      const depTime = s.departureTime ? new Date(s.departureTime) : null;
      return depTime && depTime > now;
    });
  }, [trainDetails]);

  const bgColor = vehicle.lineColor || trainDetails?.color || '#3B82F6';

  return (
    <div className="absolute right-4 top-20 w-96 bg-slate-900/95 backdrop-blur-md border border-slate-700/50 rounded-xl shadow-2xl z-30 overflow-hidden animate-in slide-in-from-right duration-200">
      {/* Header */}
      <div className="p-4 border-b border-slate-700/50" style={{ backgroundColor: bgColor }}>
        <div className="flex justify-between items-start">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-xl text-white">
                {trainDetails?.longName || vehicle.lineName || 'Unknown'}
              </h3>
              {trainDetails?.train_number && (
                <span className="text-white/80 text-sm">#{trainDetails.train_number}</span>
              )}
            </div>
            {trainDetails?.destination && (
              <div className="mt-1 text-white/90 text-sm flex items-center gap-1">
                <span>→</span>
                <span className="font-medium">{trainDetails.destination}</span>
              </div>
            )}
            <div className="mt-2 flex items-center gap-3 text-xs text-white/70">
              <span className="capitalize">{vehicle.type || 'Vehicle'}</span>
              {vehicle.state && (
                <span className={`px-2 py-0.5 rounded ${
                  vehicle.state === 'BOARDING' ? 'bg-yellow-500/30 text-yellow-200' : 
                  vehicle.state === 'DRIVING' ? 'bg-green-500/30 text-green-200' : 'bg-gray-500/30'
                }`}>
                  {vehicle.state === 'BOARDING' ? '🚏 At Station' : vehicle.state === 'DRIVING' ? '🚀 Moving' : vehicle.state}
                </span>
              )}
              {vehicle.delay && vehicle.delay > 60 ? (
                <span className="px-2 py-0.5 rounded bg-red-500/30 text-red-200">
                  +{Math.round(vehicle.delay / 60)} min delay
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded bg-green-500/30 text-green-200">
                  On time
                </span>
              )}
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="text-white/70 hover:text-white p-1 hover:bg-white/20 rounded transition-colors"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="max-h-[60vh] overflow-y-auto">
        {isLoading ? (
          <div className="p-8 text-center">
            <div className="animate-spin w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full mx-auto mb-3"></div>
            <div className="text-slate-400 text-sm">Loading train details...</div>
          </div>
        ) : trainDetails?.stations && trainDetails.stations.length > 0 ? (
          <>
            {/* Operator Info */}
            {trainDetails.operator && (
              <div className="p-3 border-b border-slate-700/50 bg-slate-800/30">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span>Operated by</span>
                  <span className="font-medium text-slate-300">{trainDetails.operator}</span>
                </div>
              </div>
            )}

            {/* Stations List */}
            <div className="p-4">
              <h4 className="text-xs font-semibold text-slate-400 mb-3 uppercase tracking-wider">
                Stop Sequence ({trainDetails.stations.length} stops)
              </h4>
              <div className="space-y-0">
                {trainDetails.stations.map((station: TrainStation, idx: number) => {
                  const isPassed = idx < currentStationIndex;
                  const isCurrent = idx === currentStationIndex;
                  const isFirst = idx === 0;
                  const isLast = idx === trainDetails.stations.length - 1;
                  
                  const handleStationClick = () => {
                    const stationObj = trainStationToStation(station, idx);
                    onStationClick(stationObj);
                  };
                  
                  return (
                    <div 
                      key={idx} 
                      className="flex cursor-pointer group/station hover:bg-slate-800/50 rounded-lg transition-colors"
                      onClick={handleStationClick}
                    >
                      {/* Timeline column */}
                      <div className="flex flex-col items-center w-6 flex-shrink-0">
                        {/* Top line segment */}
                        <div className={`w-0.5 flex-1 ${isFirst ? 'bg-transparent' : isPassed ? 'bg-slate-600' : 'bg-slate-500'}`}></div>
                        
                        {/* Station dot */}
                        <div className={`relative z-10 w-3 h-3 rounded-full border-2 flex-shrink-0 transition-transform group-hover/station:scale-125 ${
                          isCurrent ? 'bg-blue-500 border-blue-400' :
                          isPassed ? 'bg-slate-600 border-slate-500' :
                          isFirst || isLast ? 'bg-white border-white' :
                          'bg-slate-700 border-slate-500'
                        }`}>
                          {isCurrent && (
                            <div className="absolute -inset-0.5 bg-blue-400 rounded-full opacity-50" />
                          )}
                        </div>
                        
                        {/* Bottom line segment */}
                        <div className={`w-0.5 flex-1 ${isLast ? 'bg-transparent' : isPassed ? 'bg-slate-600' : 'bg-slate-500'}`}></div>
                      </div>
                      
                      {/* Station info */}
                      <div className={`flex-1 min-w-0 py-2 pl-3 pr-2 ml-1 rounded-lg transition-colors ${
                        isCurrent ? 'bg-blue-500/20' : ''
                      }`}>
                        <div className={`font-medium truncate text-sm flex items-center gap-2 ${
                          isCurrent ? 'text-blue-300' : 
                          isPassed ? 'text-slate-500' : 'text-white'
                        }`}>
                          <span className="group-hover/station:underline">{station.stationName}</span>
                          <svg className="w-3 h-3 opacity-0 group-hover/station:opacity-50 transition-opacity flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                          </svg>
                        </div>
                        <div className="flex items-center gap-3 mt-0.5 text-xs">
                          {/* Arrival */}
                          {!isFirst && station.arrivalTime && (
                            <span className={isPassed ? 'text-slate-600' : 'text-slate-400'}>
                              arr {formatTime(station.arrivalTime)}
                              {station.arrivalDelay !== null && station.arrivalDelay !== 0 && (
                                <span className={getDelayColor(station.arrivalDelay)}>
                                  {' '}{formatDelay(station.arrivalDelay)}
                                </span>
                              )}
                            </span>
                          )}
                          {/* Departure */}
                          {!isLast && station.departureTime && (
                            <span className={isPassed ? 'text-slate-600' : 'text-slate-400'}>
                              dep {formatTime(station.departureTime)}
                              {station.departureDelay !== null && station.departureDelay !== 0 && (
                                <span className={getDelayColor(station.departureDelay)}>
                                  {' '}{formatDelay(station.departureDelay)}
                                </span>
                              )}
                            </span>
                          )}
                          {/* Platform */}
                          {station.platform && (
                            <span className="text-slate-500 ml-auto">
                              Pl. {station.platform}
                            </span>
                          )}
                        </div>
                        {station.cancelled && (
                          <div className="text-red-400 text-xs mt-1">⚠️ Cancelled</div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        ) : (
          <div className="p-8 text-center">
            <div className="text-slate-400 text-sm">No detailed schedule available for this vehicle.</div>
            <div className="text-slate-500 text-xs mt-2">Train ID: {vehicle.trainId}</div>
          </div>
        )}
        
        {/* Footer with data source */}
        <div className="p-3 border-t border-slate-700/50 bg-slate-800/30">
          <div className="text-[10px] text-slate-600 text-center">
            Data provided by geOps Realtime API • {vehicle.hasRealtime ? '● Live tracking' : '○ Schedule-based'}
          </div>
        </div>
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
  
  // Vehicle details state
  const [selectedVehicle, setSelectedVehicle] = useState<LiveVehicle | null>(null);
  const [vehicleDetails, setVehicleDetails] = useState<TrainDetails | null>(null);
  const [vehicleJourney, setVehicleJourney] = useState<RouteGeometry | null>(null);
  const [isLoadingVehicleDetails, setIsLoadingVehicleDetails] = useState(false);
  
  // Transit layer state - persisted in localStorage
  const [showTransitLayer, setShowTransitLayer] = useState(() => {
    const saved = localStorage.getItem('transgraph-transit-layer');
    return saved !== null ? JSON.parse(saved) : false;
  });

  // Dark mode state - persisted in localStorage (default to true)
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('transgraph-dark-mode');
    return saved !== null ? JSON.parse(saved) : true;
  });

  // Vehicle type filter state - persisted in localStorage
  const [enabledVehicleTypes, setEnabledVehicleTypes] = useState<Set<string>>(() => {
    const saved = localStorage.getItem('transgraph-vehicle-types');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return new Set(parsed);
      } catch {
        return new Set(ALL_VEHICLE_TYPES);
      }
    }
    return new Set(ALL_VEHICLE_TYPES);
  });

  // Persist transit layer preference
  useEffect(() => {
    localStorage.setItem('transgraph-transit-layer', JSON.stringify(showTransitLayer));
  }, [showTransitLayer]);

  // Persist dark mode preference
  useEffect(() => {
    localStorage.setItem('transgraph-dark-mode', JSON.stringify(darkMode));
  }, [darkMode]);

  // Persist vehicle type filter preference
  useEffect(() => {
    localStorage.setItem('transgraph-vehicle-types', JSON.stringify(Array.from(enabledVehicleTypes)));
  }, [enabledVehicleTypes]);

  const toggleTransitLayer = useCallback(() => {
    setShowTransitLayer((prev: boolean) => !prev);
  }, []);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev: boolean) => !prev);
  }, []);

  const toggleVehicleType = useCallback((type: string) => {
    setEnabledVehicleTypes(prev => {
      const newSet = new Set(prev);
      if (newSet.has(type)) {
        newSet.delete(type);
      } else {
        newSet.add(type);
      }
      return newSet;
    });
  }, []);

  // Filter vehicles by enabled types
  const filteredVehicles = useMemo(() => {
    return liveVehicles.filter(v => !v.type || enabledVehicleTypes.has(v.type));
  }, [liveVehicles, enabledVehicleTypes]);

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

  const handleStationClick = useCallback(async (station: Station) => {
    setSelectedStation(station);
    setStationRoutes([]); // Clear previous routes while loading
    // Don't close vehicle panel to allow viewing station details while tracking
    // setSelectedVehicle(null); 
    
    // Try to fetch routes for this station
    // First, try with the station URI directly (works for map clicks with KG URIs)
    let routes = await import('./services/sparqlService').then(m => m.fetchRoutesForStation(station.uri));
    
    // If no routes found and the URI looks like it's from geOps (not from our KG),
    // try to find the station by name in the KG first
    if (routes.length === 0 && !station.uri.includes('example.org')) {
      console.log('[App] Station URI not in KG, searching by name:', station.name);
      const searchResults = await import('./services/sparqlService').then(m => m.searchStations(station.name));
      
      // Find an exact or close match
      const matchedStation = searchResults.find(s => 
        s.name.toLowerCase() === station.name.toLowerCase() ||
        s.name.toLowerCase().includes(station.name.toLowerCase()) ||
        station.name.toLowerCase().includes(s.name.toLowerCase())
      );
      
      if (matchedStation) {
        console.log('[App] Found matching station in KG:', matchedStation.name, matchedStation.uri);
        routes = await import('./services/sparqlService').then(m => m.fetchRoutesForStation(matchedStation.uri));
      }
    }
    
    setStationRoutes(routes);
  }, []);

  const handleVehicleClick = useCallback(async (vehicle: LiveVehicle) => {
    console.log('[App] Vehicle clicked:', vehicle);
    setSelectedVehicle(vehicle);
    // Don't close station panel if it's open - allow side-by-side view
    // setSelectedStation(null); 
    setVehicleDetails(null);
    setVehicleJourney(null);
    setIsLoadingVehicleDetails(true);
    
    // Set route filter to show only vehicles on this route
    if (vehicle.lineName) {
      geopsRealtimeService.setRouteFilter({
        lineName: vehicle.lineName
      });
    }

    try {
      // Fetch both details and journey in parallel
      const [details, journey] = await Promise.all([
        geopsRealtimeService.fetchTrainDetails(vehicle.trainId),
        geopsRealtimeService.fetchTrainJourney(vehicle.trainId)
      ]);
      setVehicleDetails(details);
      setVehicleJourney(journey);
    } catch (error) {
      console.error('[App] Error fetching vehicle details:', error);
    } finally {
      setIsLoadingVehicleDetails(false);
    }
  }, []);

  const handleCloseVehiclePanel = () => {
    setSelectedVehicle(null);
    setVehicleDetails(null);
    setVehicleJourney(null);
    
    // Clear route filter when vehicle panel is closed, unless there's an active route
    if (!activeRoute) {
      geopsRealtimeService.setRouteFilter(null);
    } else {
      // Restore active route filter
      geopsRealtimeService.setRouteFilter({
        lineName: activeRoute.name,
        shortName: activeRoute.shortName
      });
    }
  };

  const handleReset = () => {
    setActiveRoute(null);
    setSelectedStation(null);
    setStationRoutes([]);
    setSelectedVehicle(null);
    setVehicleDetails(null);
    setVehicleJourney(null);
    // Clear route filter
    geopsRealtimeService.setRouteFilter(null);
  };

  // Debounce ref
  const debounceTimer = useRef<NodeJS.Timeout | null>(null);

  const handleMapChange = useCallback((bounds: { north: number, south: number, east: number, west: number }, zoom: number) => {
    // Update current bounds for realtime service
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
  }, []);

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
        darkMode={darkMode}
        onToggleDarkMode={toggleDarkMode}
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
                vehicleJourney={vehicleJourney}
                selectedVehicle={selectedVehicle}
                vehicles={filteredVehicles}
                onStationClick={handleStationClick}
                onVehicleClick={handleVehicleClick}
                onMapChange={handleMapChange}
                selectedStation={selectedStation}
                showTransitLayer={showTransitLayer}
                darkMode={darkMode}
            />
            <VehicleTypeFilter 
              vehicles={liveVehicles} 
              enabledTypes={enabledVehicleTypes}
              onToggleType={toggleVehicleType}
            />
            
            {/* Station Info Panel */}
            {selectedStation && (
              <StationInfoPanel
                station={selectedStation}
                stationRoutes={stationRoutes}
                onClose={handleReset}
                onSelectRoute={setActiveRoute}
              />
            )}
            
            {/* Vehicle Info Panel */}
            {selectedVehicle && (
              <VehicleInfoPanel
                vehicle={selectedVehicle}
                trainDetails={vehicleDetails}
                isLoading={isLoadingVehicleDetails}
                onClose={handleCloseVehiclePanel}
                onStationClick={handleStationClick}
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
          {realtimeConnected ? `Live: ${filteredVehicles.length} vehicles` : 'Realtime: Disconnected'}
        </div>
      </div>
    </div>
  );
}

export default App;
