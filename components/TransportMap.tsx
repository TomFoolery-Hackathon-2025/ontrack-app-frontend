import React, { useEffect, useState, useMemo } from 'react';
import { APIProvider, Map, AdvancedMarker, Pin, useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import { Station, Route, LiveVehicle } from '../types';

interface TransportMapProps {
  stations: Station[];
  activeRoute: Route | null;
  routePath: Station[];
  vehicles: LiveVehicle[];
  onStationClick: (station: Station) => void;
  onMapChange?: (bounds: { north: number, south: number, east: number, west: number }, zoom: number) => void;
  selectedStation: Station | null;
}

declare global {
  interface Window {
    google: any;
  }
}

const GOOGLE_MAPS_API_KEY = 'AIzaSyBwwuDM3pDJLXiTlERSbpi_Ihz9mcYuiTE'; // Ideally from env

// Inner component to handle map interactions that require the map instance
const MapDirectionsRenderer = ({ path, color }: { path: Station[], color: string }) => {
  const map = useMap();
  const [polyline, setPolyline] = useState<any>(null);

  useEffect(() => {
    if (!map || !path.length || !window.google) return;

    if (polyline) {
      polyline.setMap(null);
    }

    const newPolyline = new window.google.maps.Polyline({
      path: path.map(s => ({ lat: s.lat, lng: s.lng })),
      geodesic: true,
      strokeColor: color,
      strokeOpacity: 0.8,
      strokeWeight: 6,
    });
    newPolyline.setMap(map);
    setPolyline(newPolyline);

    // Fit bounds
    const bounds = new window.google.maps.LatLngBounds();
    path.forEach(p => bounds.extend({ lat: p.lat, lng: p.lng }));
    map.fitBounds(bounds);

    return () => {
      if (newPolyline) newPolyline.setMap(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, path, color]);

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

const TransportMapContent: React.FC<TransportMapProps> = ({
  stations,
  activeRoute,
  routePath,
  vehicles,
  onStationClick,
  onMapChange,
  selectedStation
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
      <TransportMapContent {...props} />
    </APIProvider>
  );
};

export default TransportMap;