import React, { useEffect, useState, useMemo } from 'react';
import { APIProvider, Map, AdvancedMarker, Pin, useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import { Station, Route, LiveVehicle, RouteGeometry } from '../types';

interface TransportMapProps {
  stations: Station[];
  activeRoute: Route | null;
  routePath: Station[];
  routeGeometry?: RouteGeometry | null; // Realistic route geometry from routing API
  vehicles: LiveVehicle[];
  onStationClick: (station: Station) => void;
  onMapChange?: (bounds: { north: number, south: number, east: number, west: number }, zoom: number) => void;
  selectedStation: Station | null;
  showTransitLayer?: boolean;
}

declare global {
  interface Window {
    google: any;
  }
}

const GOOGLE_MAPS_API_KEY = 'AIzaSyBwwuDM3pDJLXiTlERSbpi_Ihz9mcYuiTE'; // Ideally from env

// Memoized vehicle marker to prevent re-renders
const VehicleMarker = React.memo(({ v, zoom }: { v: LiveVehicle, zoom: number }) => {
  // Determine vehicle color based on line color or type
  const bgColor = v.lineColor || getVehicleTypeColor(v.type);
  const isDelayed = v.delay && v.delay > 60; // More than 1 minute delay
  const delayMinutes = v.delay ? Math.round(v.delay / 60) : 0;
  
  // Use simplified markers at low zoom for better performance
  const useSimpleMarker = zoom < 10;
  
  return (
    <AdvancedMarker
      key={v.id}
      position={{ lat: v.lat, lng: v.lng }}
      zIndex={100}
    >
      {useSimpleMarker ? (
        // Simple dot marker for low zoom (better performance)
        <div 
          className="w-2 h-2 rounded-full border border-white/50 shadow-sm"
          style={{ backgroundColor: bgColor }}
        />
      ) : (
        <div className="relative group">
          {/* Vehicle marker */}
          <div 
            className={`w-5 h-5 rounded-full border-2 border-white flex items-center justify-center shadow-lg ${
              v.state === 'BOARDING' ? '' : (zoom >= 12 ? 'animate-pulse' : '')
            }`}
            style={{ backgroundColor: bgColor }}
          >
            {zoom >= 11 && getVehicleIcon(v.type)}
          </div>
          
          {/* Status indicator - only at higher zoom */}
          {zoom >= 11 && (
            <div className={`absolute -top-1 -right-1 w-2 h-2 rounded-full border border-white ${
              isDelayed ? 'bg-red-500' : v.hasRealtime ? 'bg-green-500' : 'bg-yellow-500'
            }`} />
          )}
          
          {/* Hover tooltip with vehicle info - only at higher zoom */}
          {zoom >= 10 && (
            <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:block bg-black/90 text-white text-xs p-2 rounded whitespace-nowrap z-50 min-w-[120px]">
              <div className="font-bold">{v.lineName || v.routeId}</div>
              <div className="text-gray-300 capitalize">{v.type || 'Vehicle'}</div>
              {v.state && (
                <div className={`text-xs ${v.state === 'BOARDING' ? 'text-yellow-400' : 'text-green-400'}`}>
                  {v.state === 'BOARDING' ? '🚏 At Station' : v.state === 'DRIVING' ? '🚀 Moving' : v.state}
                </div>
              )}
              {isDelayed && (
                <div className="text-red-400 font-bold">
                  ⚠️ +{delayMinutes} min delay
                </div>
              )}
              {v.hasRealtime && (
                <div className="text-green-400 text-[10px] mt-1">● Live tracking</div>
              )}
            </div>
          )}
        </div>
      )}
    </AdvancedMarker>
  );
}, (prev, next) => {
  // Custom comparison function for React.memo
  // Only re-render if position, zoom bucket, or state changes
  const posChanged = Math.abs(prev.v.lat - next.v.lat) > 0.0001 || Math.abs(prev.v.lng - next.v.lng) > 0.0001;
  const zoomModeChanged = (prev.zoom < 10 && next.zoom >= 10) || (prev.zoom >= 10 && next.zoom < 10) || (prev.zoom < 11 && next.zoom >= 11);
  return !posChanged && !zoomModeChanged && prev.v.state === next.v.state && prev.v.delay === next.v.delay;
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

const MapGermanyHighlighter = () => {
  const map = useMap();

  useEffect(() => {
    if (!map) return;

    // Load High Resolution GeoJSON for Germany
    map.data.loadGeoJson('https://raw.githubusercontent.com/isellsoap/deutschlandGeoJSON/main/1_deutschland/2_hoch.geo.json');

    // Style the data layer to highlight Germany
    map.data.setStyle({
      fillColor: '#4a90e2', // A nice blue highlight
      fillOpacity: 0.1,
      strokeColor: '#4a90e2',
      strokeWeight: 2,
      clickable: false
    });

    return () => {
      // Clean up features on unmount
      map.data.forEach((feature) => {
        map.data.remove(feature);
      });
    };
  }, [map]);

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
  vehicles, 
  onStationClick,
  onMapChange,
  selectedStation,
  showTransitLayer = false
}) => {
  const coreLib = useMapsLibrary('core');
  const [colorScheme, setColorScheme] = useState<any>(null);

  useEffect(() => {
    if (!coreLib) return;
    setColorScheme(coreLib.ColorScheme.DARK);
  }, [coreLib]);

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

  if (!colorScheme) {
    return <div className="w-full h-full bg-gray-900 animate-pulse" />;
  }

  return (
    <Map
      defaultCenter={center}
      defaultZoom={6}
      onZoomChanged={(ev) => {
        setZoom(ev.detail.zoom);
        if (bounds && onMapChange) onMapChange(bounds, ev.detail.zoom);
      }}
      onBoundsChanged={(ev) => {
        setBounds(ev.detail.bounds);
        if (onMapChange) onMapChange(ev.detail.bounds, zoom);
      }}
      mapId="DEMO_MAP_ID" // Required for Advanced Markers
      className="w-full h-full"
      options={{
        disableDefaultUI: true,
        zoomControl: true,
        colorScheme: colorScheme,
      }}
    >
      {/* Render Route Path Polyline */}
      <MapDirectionsRenderer
        path={routePath}
        color={activeRoute?.shortName.startsWith('ICE') ? '#ef4444' : (activeRoute?.color || '#0065BD')}
      />

      {/* Highlight Germany */}
      <MapGermanyHighlighter />

      {/* Focus on Selected Station */}
      <MapStationFocuser station={selectedStation} />

      {/* Render Stations */}
      {filteredStations.map(station => (
        <AdvancedMarker
          key={station.uri}
          position={{ lat: station.lat, lng: station.lng }}
          onClick={() => onStationClick(station)}
          zIndex={selectedStation?.uri === station.uri ? 100 : 1}
        >
          <div className={`
              group relative flex items-center justify-center 
              ${selectedStation?.uri === station.uri ? 'w-6 h-6 bg-red-500 border-white border-2 shadow-xl animate-bounce' :
              activeRoute ? 'w-2 h-2 bg-white border-gray-500' : 'w-3 h-3 bg-white border-gray-500'} 
              rounded-full hover:scale-150 transition-transform cursor-pointer
          `}>
            <div className="absolute bottom-full mb-2 hidden group-hover:block bg-black text-white text-xs px-2 py-1 rounded whitespace-nowrap z-50">
              {station.name}
            </div>
          </div>
        </AdvancedMarker>
      ))}

      {/* Render Live Vehicles */}
      {vehicles.map(v => (
        <AdvancedMarker
          key={v.id}
          position={{ lat: v.lat, lng: v.lng }}
          zIndex={100}
        >
          <div className="relative">
            <div className="w-6 h-6 bg-red-500 rounded-full border-2 border-white flex items-center justify-center shadow-lg animate-pulse">
              <svg xmlns="http://www.w3.org/2000/01/svg" viewBox="0 0 24 24" fill="currentColor" className="w-3 h-3 text-white">
                <path d="M4.5 3.75a3 3 0 00-3 3v.75h21v-.75a3 3 0 00-3-3h-15z" />
                <path fillRule="evenodd" d="M22.5 9.75h-21v7.5a3 3 0 003 3h15a3 3 0 003-3v-7.5zm-18 3.75a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zm15 0a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z" clipRule="evenodd" />
              </svg>
            </div>
            <div className="absolute top-full mt-1 bg-red-600 text-white text-[10px] px-1 rounded font-bold">
              LIVE
            </div>
          </div>
        </AdvancedMarker>
      ))}

    </Map>
  );
};

const TransportMap: React.FC<TransportMapProps> = (props) => {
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

  return (
    <APIProvider apiKey={GOOGLE_MAPS_API_KEY}>
      <Map
        defaultCenter={center}
        defaultZoom={6}
        onZoomChanged={(ev) => {
            setZoom(ev.detail.zoom);
            if (bounds && onMapChange) onMapChange(bounds, ev.detail.zoom);
        }}
        onBoundsChanged={(ev) => {
            setBounds(ev.detail.bounds);
            if (onMapChange) onMapChange(ev.detail.bounds, zoom);
        }}
        mapId="DEMO_MAP_ID" // Required for Advanced Markers
        className="w-full h-full"
        options={{
            disableDefaultUI: true,
            zoomControl: true,
            styles: [
                { elementType: "geometry", stylers: [{ color: "#242f3e" }] },
                { elementType: "labels.text.stroke", stylers: [{ color: "#242f3e" }] },
                { elementType: "labels.text.fill", stylers: [{ color: "#746855" }] },
                {
                  featureType: "transit",
                  elementType: "geometry",
                  stylers: [{ color: "#2f3948" }],
                },
                {
                  featureType: "poi",
                  elementType: "labels",
                  stylers: [{ visibility: "off" }],
                },
              ]
        }}
      >
        {/* Transit Layer */}
        <TransitLayerControl enabled={showTransitLayer} />

        {/* Render Route Path Polyline (realistic geometry when available) */}
        <MapDirectionsRenderer 
            path={routePath}
            geometry={routeGeometry}
            color={activeRoute?.shortName.startsWith('ICE') ? '#ef4444' : (activeRoute?.color || '#0065BD')} 
        />
        
        {/* Focus on Selected Station */}
        <MapStationFocuser station={selectedStation} />

        {/* Render Stations */}
        {filteredStations.map(station => (
          <AdvancedMarker
            key={station.uri}
            position={{ lat: station.lat, lng: station.lng }}
            onClick={() => onStationClick(station)}
            zIndex={selectedStation?.uri === station.uri ? 100 : 1}
          >
            <div className={`
                group relative flex items-center justify-center 
                ${selectedStation?.uri === station.uri ? 'w-6 h-6 bg-red-500 border-white border-2 shadow-xl animate-bounce' : 
                  activeRoute ? 'w-2 h-2 bg-white border-gray-500' : 'w-3 h-3 bg-white border-gray-500'} 
                rounded-full hover:scale-150 transition-transform cursor-pointer
            `}>
                <div className="absolute bottom-full mb-2 hidden group-hover:block bg-black text-white text-xs px-2 py-1 rounded whitespace-nowrap z-50">
                    {station.name}
                </div>
            </div>
          </AdvancedMarker>
        ))}

        {/* Render Live Vehicles - optimized with memoization */}
        {vehicles.map(v => (
          <VehicleMarker key={v.id} v={v} zoom={zoom} />
        ))}

      </Map>
    </APIProvider>
  );
};

export default TransportMap;