import React, { useEffect, useState, useMemo, useRef } from 'react';
import { APIProvider, Map, AdvancedMarker, Pin, useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import { Station, Route, LiveVehicle, RouteGeometry } from '../types';

interface TransportMapProps {
  stations: Station[];
  activeRoute: Route | null;
  routePath: Station[];
  routeGeometry?: RouteGeometry | null; // Realistic route geometry from routing API
  vehicleJourney?: RouteGeometry | null; // Route geometry for selected vehicle
  selectedVehicle?: LiveVehicle | null; // Currently selected vehicle
  vehicles: LiveVehicle[];
  onStationClick: (station: Station) => void;
  onVehicleClick?: (vehicle: LiveVehicle) => void;
  onMapChange?: (bounds: { north: number, south: number, east: number, west: number }, zoom: number) => void;
  selectedStation: Station | null;
  showTransitLayer?: boolean;
  darkMode?: boolean;
}

declare global {
  interface Window {
    google: any;
  }
}

const GOOGLE_MAPS_API_KEY = 'AIzaSyBwwuDM3pDJLXiTlERSbpi_Ihz9mcYuiTE'; // Ideally from env

// Memoized station marker to prevent re-renders
const StationMarker = React.memo(({ station, zoom, onClick, isSelected, activeRoute }: { station: Station, zoom: number, onClick: (station: Station) => void, isSelected: boolean, activeRoute: boolean }) => {
  const importance = station.importance || 0;
  
  // Determine tier based on importance
  const isMajorHub = importance >= 40 || station.name.includes('Hbf') || station.name.includes('Central');
  const isCityHub = !isMajorHub && (importance >= 20 || station.name.includes('Bf'));
  
  // Dynamic styling based on zoom and importance
  // At low zoom, reduce visual noise
  const showDetail = zoom >= 12 || isSelected || isMajorHub;
  
  const handleClick = React.useCallback(() => onClick(station), [onClick, station]);

  // Major Hub Design (Tier 1)
  if (isMajorHub) {
    return (
      <AdvancedMarker
        key={station.uri}
        position={{ lat: station.lat, lng: station.lng }}
        onClick={handleClick}
        zIndex={isSelected ? 800 : 750}
      >
        <div className={`
          relative group cursor-pointer transition-all duration-300
          ${isSelected ? 'scale-110 z-50' : 'hover:scale-110 hover:z-50'}
        `}>
          {/* Pulse effect for selected */}
          {isSelected && (
            <div className="absolute -inset-3 rounded-full bg-emerald-500 opacity-20 animate-pulse" />
          )}
          
          {/* Main Marker Body */}
          <div className={`
            flex items-center justify-center
            ${isSelected ? 'w-8 h-8' : 'w-6 h-6'}
            rounded-lg transform rotate-45
            shadow-[0_4px_12px_rgba(0,0,0,0.3)]
            bg-gradient-to-br from-slate-800 to-slate-900
            border-2 ${isSelected ? 'border-emerald-400' : 'border-slate-400/50'}
          `}>
            {/* Inner Icon (rotate back -45deg) */}
            <div className="transform -rotate-45">
              <svg className={`w-3.5 h-3.5 ${isSelected ? 'text-emerald-400' : 'text-slate-200'}`} fill="currentColor" viewBox="0 0 24 24">
                <path d="M4 16c0 .88.39 1.67 1 2.22V20c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h8v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1.78c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4s-8 .5-8 4v10zm3.5 1c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm9 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm1.5-6H6V6h12v5z"/>
              </svg>
            </div>
          </div>

          {/* Label (only if zoomed in or selected) */}
          {(zoom >= 11 || isSelected) && (
            <div className={`
              absolute left-1/2 -translate-x-1/2 -bottom-6
              px-2 py-0.5 rounded
              bg-slate-900/90 backdrop-blur border border-slate-700
              text-[10px] font-medium text-white whitespace-nowrap
              transition-opacity duration-200
              ${isSelected || zoom >= 13 ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}
            `}>
              {station.name}
            </div>
          )}
        </div>
      </AdvancedMarker>
    );
  }

  // City Hub Design (Tier 2)
  if (isCityHub && zoom >= 9) {
    return (
      <AdvancedMarker
        key={station.uri}
        position={{ lat: station.lat, lng: station.lng }}
        onClick={handleClick}
        zIndex={isSelected ? 790 : 720}
      >
        <div className={`
          relative group cursor-pointer transition-transform duration-200
          ${isSelected ? 'scale-125' : 'hover:scale-125'}
        `}>
          {isSelected && (
            <div className="absolute -inset-2 rounded-full bg-blue-500 opacity-20" />
          )}
          
          <div className={`
            ${isSelected ? 'w-4 h-4' : 'w-3 h-3'}
            rounded-full
            bg-slate-100 border-2 ${isSelected ? 'border-blue-500' : 'border-slate-500'}
            shadow-md flex items-center justify-center
          `}>
            <div className="w-1 h-1 rounded-full bg-slate-800" />
          </div>

          {/* Label */}
          {(zoom >= 13 || isSelected) && (
            <div className={`
              absolute left-1/2 -translate-x-1/2 -bottom-5
              px-1.5 py-0.5 rounded
              bg-slate-800/90 backdrop-blur
              text-[9px] text-slate-200 whitespace-nowrap
              ${isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}
            `}>
              {station.name}
            </div>
          )}
        </div>
      </AdvancedMarker>
    );
  }

  // Regular Station / Route Stop Design (Tier 3)
  // Simplified for performance at low zoom
  if (activeRoute && !isSelected && zoom < 10) {
    return (
      <AdvancedMarker
        position={{ lat: station.lat, lng: station.lng }}
        onClick={handleClick}
        zIndex={710}
      >
        <div className="w-1.5 h-1.5 bg-white border border-slate-400 rounded-full" />
      </AdvancedMarker>
    );
  }

  return (
    <AdvancedMarker
      key={station.uri}
      position={{ lat: station.lat, lng: station.lng }}
      onClick={handleClick}
      zIndex={isSelected ? 780 : 710}
    >
      <div className={`
        relative cursor-pointer transition-all
        ${isSelected ? 'w-4 h-4' : 'w-2.5 h-2.5'}
        rounded-full bg-white border-2 
        ${isSelected ? 'border-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.5)]' : 'border-slate-400 shadow-sm'}
        hover:border-emerald-400 hover:scale-125
      `} />
    </AdvancedMarker>
  );

}, (prev, next) => {
  // Memoization comparison
  return (
    prev.station.uri === next.station.uri &&
    prev.isSelected === next.isSelected &&
    prev.activeRoute === next.activeRoute &&
    // Only re-render if zoom bucket changes substantially to affect style
    (prev.zoom >= 12) === (next.zoom >= 12) && 
    (prev.zoom >= 10) === (next.zoom >= 10) &&
    (prev.zoom >= 13) === (next.zoom >= 13)
  );
});

// Helper function to get vehicle color based on type
function getVehicleTypeColor(type?: string): string {
  switch (type) {
    case 'rail': return '#DC2626'; // Red for trains
    case 'subway': return '#2563EB'; // Blue for subway
    case 'tram': return '#16A34A'; // Green for trams
    case 'bus': return '#9333EA'; // Purple for buses
    case 'ferry': return '#0891B2'; // Cyan for ferries
    case 'coach': return '#EA580C'; // Orange for coaches
    default: return '#6B7280'; // Gray for unknown
  }
}

// Helper function to get vehicle icon based on type
function getVehicleIcon(type?: string): React.ReactNode {
  const iconClass = "w-3 h-3 text-white";
  
  switch (type) {
    case 'rail':
      return (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className={iconClass}>
          <path d="M4.5 3.75a3 3 0 00-3 3v.75h21v-.75a3 3 0 00-3-3h-15z" />
          <path fillRule="evenodd" d="M22.5 9.75h-21v7.5a3 3 0 003 3h15a3 3 0 003-3v-7.5zm-18 3.75a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zm15 0a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z" clipRule="evenodd" />
        </svg>
      );
    case 'bus':
    case 'coach':
      return (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className={iconClass}>
          <path d="M8 3a4 4 0 00-4 4v10a2 2 0 002 2h1a2 2 0 002-2v-1h6v1a2 2 0 002 2h1a2 2 0 002-2V7a4 4 0 00-4-4H8zM6 7a2 2 0 012-2h8a2 2 0 012 2v5H6V7zm1 8a1 1 0 100 2 1 1 0 000-2zm10 0a1 1 0 100 2 1 1 0 000-2z" />
        </svg>
      );
    case 'tram':
      return (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className={iconClass}>
          <path d="M12 2L8 4v1H6v2h12V5h-2V4l-4-2zM6 8v8a2 2 0 002 2h8a2 2 0 002-2V8H6zm2 6a1 1 0 110 2 1 1 0 010-2zm8 0a1 1 0 110 2 1 1 0 010-2z" />
        </svg>
      );
    case 'subway':
      return (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className={iconClass}>
          <path d="M12 2C8 2 5 3 5 7v9a3 3 0 003 3l-2 2v1h3l2-2h2l2 2h3v-1l-2-2a3 3 0 003-3V7c0-4-3-5-7-5zm-4 12a1.5 1.5 0 110-3 1.5 1.5 0 010 3zm8 0a1.5 1.5 0 110-3 1.5 1.5 0 010 3zm2-6H6V7h12v1z" />
        </svg>
      );
    case 'ferry':
      return (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className={iconClass}>
          <path d="M12 2L4 12h3v5H3l1 2c2 0 3-1 4-1s2 1 4 1 3-1 4-1 2 1 4 1l1-2h-4v-5h3L12 2z" />
        </svg>
      );
    default:
      return (
        <div className="w-2 h-2 bg-white rounded-full" />
      );
  }
}

// Memoized vehicle marker to prevent re-renders - optimized for performance
const VehicleMarker = React.memo(({ v, zoom, onClick, isSelected }: { v: LiveVehicle, zoom: number, onClick?: (vehicle: LiveVehicle) => void, isSelected?: boolean }) => {
  // Determine vehicle color based on line color or type
  const bgColor = v.lineColor || getVehicleTypeColor(v.type);
  // Delay from geOps API is in seconds
  const delaySeconds = v.delay || 0;
  const isDelayed = delaySeconds > 60; // More than 1 minute delay
  // const delayMinutes = Math.round(delaySeconds / 60);
  
  // Use simplified markers at low zoom for better performance
  const useSimpleMarker = zoom < 10 && !isSelected;
  
  // Memoize click handler to prevent re-renders
  const handleClick = React.useCallback(() => onClick?.(v), [onClick, v]);
  
  return (
    <AdvancedMarker
      key={v.id}
      position={{ lat: v.lat, lng: v.lng }}
      zIndex={isSelected ? 500 : 100}
      onClick={handleClick}
    >
      {useSimpleMarker ? (
        // Simple dot marker for low zoom (better performance)
        <div 
          className="w-2 h-2 rounded-full border border-white/50 shadow-sm cursor-pointer"
          style={{ backgroundColor: bgColor }}
        />
      ) : (
        <div className="relative cursor-pointer">
          {/* Selection ring - simple static glow for selected vehicle (no animations for performance) */}
          {isSelected && (
            <div 
              className="absolute -inset-2 rounded-full opacity-40"
              style={{ backgroundColor: bgColor, boxShadow: `0 0 20px 8px ${bgColor}` }}
            />
          )}
          
          {/* Vehicle marker - removed animations for performance */}
          <div 
            className={`relative ${isSelected ? 'w-8 h-8 border-4' : 'w-5 h-5 border-2'} rounded-full border-white flex items-center justify-center ${isSelected ? 'shadow-2xl' : 'shadow-lg'}`}
            style={{ backgroundColor: bgColor }}
          >
            {(zoom >= 11 || isSelected) && getVehicleIcon(v.type)}
          </div>
          
          {/* Status indicator - only at higher zoom or when selected */}
          {(zoom >= 11 || isSelected) && (
            <div className={`absolute ${isSelected ? '-top-1 -right-1 w-3 h-3' : '-top-1 -right-1 w-2 h-2'} rounded-full border border-white ${
              isDelayed ? 'bg-red-500' : v.hasRealtime ? 'bg-green-500' : 'bg-yellow-500'
            }`} />
          )}
          
          {/* Label for selected vehicle */}
          {isSelected && (
            <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 bg-black/90 text-white text-xs px-2 py-0.5 rounded whitespace-nowrap font-bold pointer-events-none">
              {v.lineName || v.routeId}
            </div>
          )}
        </div>
      )}
    </AdvancedMarker>
  );
}, (prev, next) => {
  // Custom comparison function for React.memo - optimized
  // Don't compare onClick reference (it's memoized inside)
  if (prev.isSelected !== next.isSelected) return false;
  if (prev.v.id !== next.v.id) return false;
  
  const posChanged = Math.abs(prev.v.lat - next.v.lat) > 0.0001 || Math.abs(prev.v.lng - next.v.lng) > 0.0001;
  if (posChanged) return false;
  
  // Only care about zoom thresholds, not exact zoom
  const prevZoomBucket = prev.zoom < 10 ? 0 : prev.zoom < 11 ? 1 : 2;
  const nextZoomBucket = next.zoom < 10 ? 0 : next.zoom < 11 ? 1 : 2;
  if (prevZoomBucket !== nextZoomBucket) return false;
  
  if (prev.v.state !== next.v.state) return false;
  if (prev.v.delay !== next.v.delay) return false;
  
  return true; // No changes, don't re-render
});

// Inner component to handle map interactions that require the map instance
interface MapDirectionsRendererProps {
  path: Station[];
  geometry?: RouteGeometry | null; // Realistic geometry from routing API
  color: string;
  isLoading?: boolean;
}

const MapDirectionsRenderer = ({ path, geometry, color, isLoading }: MapDirectionsRendererProps) => {
  const map = useMap();
  const [polyline, setPolyline] = useState<any>(null);
  const [fallbackPolyline, setFallbackPolyline] = useState<any>(null);
  const hasFitBoundsRef = React.useRef<string | null>(null);

  useEffect(() => {
    if (!map || !window.google) return;

    // Clean up existing polylines
    if (polyline) polyline.setMap(null);
    if (fallbackPolyline) fallbackPolyline.setMap(null);

    if (!path.length) return;

    // Determine which path to use
    let routeCoords: { lat: number; lng: number }[];
    let usedRealisticRoute = false;

    if (geometry?.coordinates?.length) {
      // Use realistic geometry from routing API
      // geOps returns standard GeoJSON [lng, lat] format
      console.log('MapDirectionsRenderer: Using geometry with', geometry.coordinates.length, 'points');
      console.log('First coord from geometry:', geometry.coordinates[0]);
      
      // GeoJSON is [lng, lat], Google Maps expects { lat, lng }
      routeCoords = geometry.coordinates.map(coord => ({
        lat: coord[1],  // Second value is latitude
        lng: coord[0]   // First value is longitude
      }));
      
      console.log('First Google Maps point:', routeCoords[0]);
      usedRealisticRoute = true;
    } else {
      // Fallback to straight lines between stations
      console.log('MapDirectionsRenderer: Using fallback with', path.length, 'stations');
      routeCoords = path.map(s => ({ lat: s.lat, lng: s.lng }));
    }

    // Validate coordinates - check if they look reasonable (lat between -90 and 90)
    const firstCoord = routeCoords[0];
    if (firstCoord && (Math.abs(firstCoord.lat) > 90 || Math.abs(firstCoord.lng) > 180)) {
      console.error('Invalid coordinates detected! lat:', firstCoord.lat, 'lng:', firstCoord.lng);
      console.error('Raw geometry first coord was:', geometry?.coordinates?.[0]);
    }

    // Create the main route polyline
    const newPolyline = new window.google.maps.Polyline({
      path: routeCoords,
      geodesic: true,
      strokeColor: color,
      strokeOpacity: usedRealisticRoute ? 0.9 : 0.6,
      strokeWeight: usedRealisticRoute ? 5 : 4,
    });
    newPolyline.setMap(map);
    setPolyline(newPolyline);

    // If using realistic route, also show dashed fallback to indicate stations
    if (usedRealisticRoute && path.length > 0) {
      // Show a subtle dashed line connecting stations for reference
      const stationPath = path.map(s => ({ lat: s.lat, lng: s.lng }));
      const dottedPolyline = new window.google.maps.Polyline({
        path: stationPath,
        geodesic: true,
        strokeColor: color,
        strokeOpacity: 0,
        strokeWeight: 0,
        icons: [{
          icon: {
            path: 'M 0,-1 0,1',
            strokeOpacity: 0.3,
            scale: 3
          },
          offset: '0',
          repeat: '20px'
        }]
      });
      // Optionally show the station connector (uncomment if desired)
      // dottedPolyline.setMap(map);
      setFallbackPolyline(dottedPolyline);
    }

    // Create a unique key for this route to avoid re-fitting bounds unnecessarily
    const boundsKey = usedRealisticRoute 
      ? `geo-${geometry?.coordinates?.length}` 
      : `path-${path.length}`;

    // Only fit bounds if this is a new route (not a re-render)
    if (hasFitBoundsRef.current !== boundsKey) {
      const bounds = new window.google.maps.LatLngBounds();
      routeCoords.forEach(p => bounds.extend(p));
      map.fitBounds(bounds, { padding: 50 });
      hasFitBoundsRef.current = boundsKey;
      console.log('Fitting bounds to', routeCoords.length, 'points');
    }

    return () => {
      if (newPolyline) newPolyline.setMap(null);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, path, geometry, color]);

  // Show loading indicator overlay
  if (isLoading) {
    return null; // Loading is handled elsewhere in UI
  }

  return null;
};

const MapStationFocuser = ({ station }: { station: Station | null }) => {
    const map = useMap();
    
    useEffect(() => {
        if (!map || !station) return;

        map.panTo({ lat: station.lat, lng: station.lng });
        map.setZoom(14); // Zoom in on the station
    }, [map, station]);

    return null;
};

// Vehicle Journey Renderer - shows the route of a selected vehicle
interface VehicleJourneyRendererProps {
  geometry: RouteGeometry | null;
  color: string;
}

const VehicleJourneyRenderer = ({ geometry, color }: VehicleJourneyRendererProps) => {
  const map = useMap();
  const [polyline, setPolyline] = useState<any>(null);

  useEffect(() => {
    if (!map || !window.google) return;

    // Clean up existing polyline
    if (polyline) polyline.setMap(null);

    if (!geometry?.coordinates?.length) {
      setPolyline(null);
      return;
    }

    // Convert coordinates to Google Maps format
    const routeCoords = geometry.coordinates.map(coord => ({
      lat: coord[1],  // [lng, lat] -> { lat, lng }
      lng: coord[0]
    }));

    // Create the journey polyline with a distinctive style
    const newPolyline = new window.google.maps.Polyline({
      path: routeCoords,
      geodesic: true,
      strokeColor: color,
      strokeOpacity: 0.9,
      strokeWeight: 5,
      zIndex: 200, // Above other polylines
    });
    newPolyline.setMap(map);
    setPolyline(newPolyline);

    return () => {
      if (newPolyline) newPolyline.setMap(null);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, geometry, color]);

  return null;
};

// Transit Layer component - shows Google Maps transit lines when enabled
const TransitLayerControl = ({ enabled }: { enabled: boolean }) => {
  const map = useMap();
  const [transitLayer, setTransitLayer] = useState<any>(null);

  useEffect(() => {
    if (!map || !window.google) return;

    // Create transit layer if it doesn't exist
    if (!transitLayer) {
      const layer = new window.google.maps.TransitLayer();
      setTransitLayer(layer);
    }
  }, [map, transitLayer]);

  useEffect(() => {
    if (!transitLayer) return;

    if (enabled) {
      transitLayer.setMap(map);
    } else {
      transitLayer.setMap(null);
    }
  }, [transitLayer, enabled, map]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (transitLayer) {
        transitLayer.setMap(null);
      }
    };
  }, [transitLayer]);

  return null;
};

const TransportMap: React.FC<TransportMapProps> = ({ 
  stations, 
  activeRoute, 
  routePath,
  routeGeometry,
  vehicleJourney,
  selectedVehicle,
  vehicles, 
  onStationClick,
  onVehicleClick,
  onMapChange,
  selectedStation,
  showTransitLayer = false,
  darkMode = true
}) => {
  
  // Calculate center based on stations or default to Heilbronn/Germany area
  const center = useMemo(() => {
    if (stations.length > 0) {
      return { lat: stations[0].lat, lng: stations[0].lng };
    }
    return { lat: 51.1657, lng: 10.4515 }; // Germany Center
  }, [stations]);
  
  interface LatLngBoundsLiteral {
      north: number;
      south: number;
      east: number;
      west: number;
  }

  const [zoom, setZoom] = useState(6);
  const [bounds, setBounds] = useState<LatLngBoundsLiteral | null>(null);
  
  // Refs to track latest values for the debounced callback
  const zoomRef = useRef(zoom);
  const boundsRef = useRef(bounds);
  const onMapChangeTimeout = useRef<NodeJS.Timeout | null>(null);
  
  // Memoize event handlers for performance
  const handleZoomChanged = React.useCallback((ev: any) => {
    const newZoom = ev.detail.zoom;
    setZoom(newZoom);
    zoomRef.current = newZoom;
    
    // Debounce the parent update to prevent render thrashing during interaction
    if (onMapChangeTimeout.current) clearTimeout(onMapChangeTimeout.current);
    
    onMapChangeTimeout.current = setTimeout(() => {
      if (boundsRef.current && onMapChange) {
        onMapChange(boundsRef.current, newZoom);
      }
    }, 200);
  }, [onMapChange]);
  
  const handleBoundsChanged = React.useCallback((ev: any) => {
    const newBounds = ev.detail.bounds;
    setBounds(newBounds);
    boundsRef.current = newBounds;
    
    // Debounce the parent update to prevent render thrashing during interaction
    if (onMapChangeTimeout.current) clearTimeout(onMapChangeTimeout.current);
    
    onMapChangeTimeout.current = setTimeout(() => {
      if (onMapChange) {
        onMapChange(newBounds, zoomRef.current);
      }
    }, 200);
  }, [onMapChange]);

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (onMapChangeTimeout.current) clearTimeout(onMapChangeTimeout.current);
    };
  }, []);

  const filteredStations = useMemo(() => {
    // If a route is active, we show the route path (which is passed as stations), so don't filter
    if (activeRoute) return stations;

    return stations.filter(s => {
        // Always show selected station
        if (selectedStation && s.uri === selectedStation.uri) return true;

        // 1. Bounds Check (Viewport Filtering)
        if (bounds) {
            const { north, south, east, west } = bounds;
            if (s.lat > north || s.lat < south || s.lng > east || s.lng < west) {
                return false;
            }
        }

        const importance = s.importance || 0;
        // 2. LOD Logic - Tuned for integer importance (route count)
        // >= 50: ~70 stations (Major Hubs)
        // >= 20: ~900 stations (Cities)
        // >= 10: ~6000 stations (Regional)
        if (zoom < 8) return importance >= 40;
        if (zoom < 10) return importance >= 20;
        if (zoom < 12) return importance >= 10;
        if (zoom < 14) return importance >= 5;
        return true;
    });
  }, [stations, zoom, bounds, activeRoute, selectedStation]);

  // If no key is provided, show a warning
  if (!GOOGLE_MAPS_API_KEY) {
      return (
          <div className="w-full h-full flex items-center justify-center bg-gray-900 text-white p-4">
              <div className="text-center">
                  <h3 className="text-xl font-bold mb-2">Google Maps API Key Missing</h3>
                  <p>Please set REACT_APP_GOOGLE_MAPS_API_KEY or process.env.GOOGLE_MAPS_API_KEY.</p>
                  <p className="text-sm text-gray-400 mt-2">Falling back to list view mode logic visually.</p>
              </div>
          </div>
      )
  }

  // Cloud-based Map ID (has both light and dark styles configured)
  const MAP_ID = '92c409df193064a7fde7fc41';

  return (
    <APIProvider apiKey={GOOGLE_MAPS_API_KEY}>
      <Map
        key={darkMode ? 'dark' : 'light'} // Force re-render when theme changes
        defaultCenter={center}
        defaultZoom={6}
        onZoomChanged={handleZoomChanged}
        onBoundsChanged={handleBoundsChanged}
        mapId={MAP_ID}
        colorScheme={darkMode ? 'DARK' : 'LIGHT'}
        className="w-full h-full"
        disableDefaultUI={true}
        zoomControl={true}
      >
        {/* Transit Layer */}
        <TransitLayerControl enabled={showTransitLayer} />

        {/* Render Route Path Polyline (realistic geometry when available) */}
        <MapDirectionsRenderer 
            path={routePath}
            geometry={routeGeometry}
            color={activeRoute?.shortName.startsWith('ICE') ? '#ef4444' : (activeRoute?.color || '#0065BD')} 
        />
        
        {/* Render Vehicle Journey (when a vehicle is selected) */}
        {vehicleJourney && selectedVehicle && (
          <VehicleJourneyRenderer 
            geometry={vehicleJourney}
            color={selectedVehicle.lineColor || '#3B82F6'}
          />
        )}
        
        {/* Focus on Selected Station */}
        <MapStationFocuser station={selectedStation} />

        {/* Render Stations - using memoized markers for performance */}
        {filteredStations.map(station => (
          <StationMarker 
            key={station.uri}
            station={station}
            zoom={zoom}
            onClick={onStationClick}
            isSelected={selectedStation?.uri === station.uri}
            activeRoute={!!activeRoute}
          />
        ))}

        {/* Render Live Vehicles - optimized with memoization */}
        {vehicles.map(v => (
          <VehicleMarker key={v.id} v={v} zoom={zoom} onClick={onVehicleClick} isSelected={selectedVehicle?.id === v.id} />
        ))}

      </Map>
    </APIProvider>
  );
};

export default TransportMap;