import { Station } from '../types';

// geOps Routing API configuration
const GEOPS_ROUTING_API = 'https://api.geops.io/routing/v1/';

// Map route types to geOps mot (mode of transport) values
// See: https://developer.geops.io/apis/routing
type MotType = 'rail' | 'bus' | 'tram' | 'subway' | 'foot' | 'coach' | 'ferry' | 'gondola' | 'funicular';

export interface RouteGeometry {
  type: 'LineString';
  coordinates: [number, number][]; // [lng, lat] pairs
}

export interface RoutingResult {
  geometry: RouteGeometry;
  distance?: number;
  duration?: number;
}

/**
 * Map route type to geOps MOT (mode of transport)
 * 
 * Handles both:
 * - Mapped string types from knowledge graph: "Tram", "Subway", "Rail", "Bus", "Ferry", etc.
 * - Numeric GTFS types: 0, 1, 2, 3, etc.
 * 
 * Knowledge graph mapping:
 *   0: Tram, 1: Subway, 2: Rail, 3: Bus, 4: Ferry, 5: Cable Tram,
 *   6: Aerial Lift, 7: Funicular, 11: Trolleybus, 12: Monorail
 */
export function getMotForRouteType(routeType?: string, routeName?: string): MotType {
  // First, check if routeType is a mapped string from the knowledge graph
  if (routeType) {
    const typeUpper = routeType.toUpperCase();
    
    // Direct mapping from knowledge graph string types to geOps MOT
    if (typeUpper === 'BUS' || typeUpper === 'TROLLEYBUS') {
      console.log(`MOT: bus (from type "${routeType}")`);
      return 'bus';
    }
    if (typeUpper === 'RAIL' || typeUpper === 'MONORAIL') {
      console.log(`MOT: rail (from type "${routeType}")`);
      return 'rail';
    }
    if (typeUpper === 'TRAM' || typeUpper === 'CABLE TRAM') {
      console.log(`MOT: tram (from type "${routeType}")`);
      return 'tram';
    }
    if (typeUpper === 'SUBWAY' || typeUpper === 'METRO') {
      console.log(`MOT: subway (from type "${routeType}")`);
      return 'subway';
    }
    if (typeUpper === 'FERRY') {
      console.log(`MOT: ferry (from type "${routeType}")`);
      return 'ferry';
    }
    if (typeUpper === 'FUNICULAR') {
      console.log(`MOT: funicular (from type "${routeType}")`);
      return 'funicular';
    }
    if (typeUpper === 'AERIAL LIFT' || typeUpper === 'GONDOLA') {
      console.log(`MOT: gondola (from type "${routeType}")`);
      return 'gondola';
    }
    
    // Try parsing as numeric GTFS type
    const numType = parseInt(routeType, 10);
    if (!isNaN(numType)) {
      // Standard GTFS types
      if (numType === 0) { console.log('MOT: tram (GTFS 0)'); return 'tram'; }
      if (numType === 1) { console.log('MOT: subway (GTFS 1)'); return 'subway'; }
      if (numType === 2) { console.log('MOT: rail (GTFS 2)'); return 'rail'; }
      if (numType === 3) { console.log('MOT: bus (GTFS 3)'); return 'bus'; }
      if (numType === 4) { console.log('MOT: ferry (GTFS 4)'); return 'ferry'; }
      if (numType === 5) { console.log('MOT: tram (GTFS 5 cable tram)'); return 'tram'; }
      if (numType === 6) { console.log('MOT: gondola (GTFS 6)'); return 'gondola'; }
      if (numType === 7) { console.log('MOT: funicular (GTFS 7)'); return 'funicular'; }
      if (numType === 11) { console.log('MOT: bus (GTFS 11 trolleybus)'); return 'bus'; }
      if (numType === 12) { console.log('MOT: rail (GTFS 12 monorail)'); return 'rail'; }
      
      // Extended GTFS types (commonly used in Germany)
      if (numType >= 100 && numType <= 117) { console.log(`MOT: rail (GTFS ${numType})`); return 'rail'; }
      if (numType >= 400 && numType <= 405) { console.log(`MOT: subway (GTFS ${numType})`); return 'subway'; }
      if (numType >= 700 && numType <= 799) { console.log(`MOT: bus (GTFS ${numType})`); return 'bus'; }
      if (numType >= 900 && numType <= 906) { console.log(`MOT: tram (GTFS ${numType})`); return 'tram'; }
    }
  }

  // Fallback: try to infer from route name
  if (routeName) {
    const name = routeName.toUpperCase();
    if (name.includes('ICE') || name.includes('IC ') || name.startsWith('IC')) {
      console.log(`MOT: rail (from name "${routeName}")`);
      return 'rail';
    }
    if (name.includes('RE') || name.includes('RB') || name.startsWith('S') && /^S\d/.test(name)) {
      console.log(`MOT: rail (from name "${routeName}")`);
      return 'rail';
    }
    if (name.startsWith('U') && /^U\d/.test(name)) {
      console.log(`MOT: subway (from name "${routeName}")`);
      return 'subway';
    }
    if (name.includes('BUS') || /^\d{1,3}$/.test(routeName)) {
      console.log(`MOT: bus (from name "${routeName}")`);
      return 'bus';
    }
    if (name.includes('TRAM') || name.includes('STR')) {
      console.log(`MOT: tram (from name "${routeName}")`);
      return 'tram';
    }
  }

  console.log(`MOT: rail (default fallback, type="${routeType}", name="${routeName}")`);
  return 'rail';
}

/**
 * Format coordinates for the geOps API
 * geOps expects: @lat,lng|@lat,lng|@lat,lng
 * - @ prefix for coordinate-based routing
 * - latitude first, then longitude
 * See: https://developer.geops.io/apis/routing
 */
function formatViaParameter(stations: Station[]): string {
  // Use @ prefix for coordinate-based snapping to nearest station
  return stations.map(s => `@${s.lat},${s.lng}`).join('|');
}

/**
 * Fetch realistic route geometry from geOps Routing API
 * 
 * @param stations - Array of stations defining the route stops
 * @param mot - Mode of transport (rail, bus, tram, subway, foot, coach)
 * @param apiKey - geOps API key
 * @returns GeoJSON LineString geometry following the actual transport network
 */
export async function fetchRealisticRoute(
  stations: Station[],
  mot: MotType,
  apiKey: string
): Promise<RoutingResult | null> {
  if (stations.length < 2) {
    console.warn('Need at least 2 stations for routing');
    return null;
  }

  // For very long routes, we might need to batch requests or simplify
  // geOps API typically handles up to ~100 waypoints well
  const maxWaypoints = 50;
  let routeStations = stations;
  
  if (stations.length > maxWaypoints) {
    // Sample stations evenly to stay within limits while preserving start/end
    const step = Math.ceil(stations.length / maxWaypoints);
    routeStations = stations.filter((_, i) => 
      i === 0 || i === stations.length - 1 || i % step === 0
    );
    console.log(`Route simplified from ${stations.length} to ${routeStations.length} waypoints`);
  }

  const via = formatViaParameter(routeStations);
  const url = `${GEOPS_ROUTING_API}?key=${encodeURIComponent(apiKey)}&mot=${mot}&via=${encodeURIComponent(via)}`;

  console.log(`Routing API URL: ${url.replace(apiKey, 'API_KEY')}`);
  console.log(`First station: ${routeStations[0].name} (${routeStations[0].lat}, ${routeStations[0].lng})`);
  console.log(`Last station: ${routeStations[routeStations.length-1].name} (${routeStations[routeStations.length-1].lat}, ${routeStations[routeStations.length-1].lng})`);

  try {
    const response = await fetch(url);
    
    if (!response.ok) {
      const errorText = await response.text();
      console.error(`Routing API error (${response.status}):`, errorText);
      
      // If rail routing fails, try falling back to a more general network
      if (mot === 'rail' && response.status === 404) {
        console.log('Rail routing failed, station might not be on rail network');
      }
      
      return null;
    }

    const data = await response.json();
    console.log('Raw routing API response:', JSON.stringify(data).slice(0, 500));

    // The geOps API returns a GeoJSON FeatureCollection with standard [lng, lat] coordinates
    // See example in docs: [7.8958421, 47.9816362] = [lng, lat]
    if (data.type === 'FeatureCollection' && data.features?.length > 0) {
      // Combine all feature geometries into one LineString
      const allCoordinates: [number, number][] = [];
      
      for (const feature of data.features) {
        if (feature.geometry?.type === 'LineString' && feature.geometry.coordinates) {
          // Skip first point of subsequent features to avoid duplicates
          const coords = allCoordinates.length > 0 
            ? feature.geometry.coordinates.slice(1)
            : feature.geometry.coordinates;
          allCoordinates.push(...coords);
        }
      }
      
      if (allCoordinates.length > 0) {
        console.log(`Combined ${data.features.length} features into ${allCoordinates.length} coordinates`);
        console.log(`First coordinate: [${allCoordinates[0][0]}, ${allCoordinates[0][1]}]`);
        
        return {
          geometry: {
            type: 'LineString',
            coordinates: allCoordinates
          },
          distance: data.properties?.distance,
          duration: data.properties?.duration
        };
      }
    }

    // Handle case where response is directly a geometry (shouldn't happen with this API)
    if (data.type === 'LineString') {
      return {
        geometry: data as RouteGeometry
      };
    }

    console.warn('Unexpected routing API response format:', data);
    return null;
  } catch (error) {
    console.error('Failed to fetch realistic route:', error);
    return null;
  }
}

/**
 * Fetch routes for multiple segments in parallel
 * Useful when the route is very long and needs to be split
 */
export async function fetchRouteSegments(
  stations: Station[],
  mot: MotType,
  apiKey: string,
  segmentSize: number = 20
): Promise<RouteGeometry | null> {
  if (stations.length < 2) return null;

  // If small enough, do a single request
  if (stations.length <= segmentSize) {
    const result = await fetchRealisticRoute(stations, mot, apiKey);
    return result?.geometry || null;
  }

  // Split into overlapping segments
  const segments: Station[][] = [];
  for (let i = 0; i < stations.length - 1; i += segmentSize - 1) {
    const end = Math.min(i + segmentSize, stations.length);
    segments.push(stations.slice(i, end));
    if (end === stations.length) break;
  }

  // Fetch all segments in parallel
  const results = await Promise.all(
    segments.map(segment => fetchRealisticRoute(segment, mot, apiKey))
  );

  // Combine all geometries
  const allCoordinates: [number, number][] = [];
  for (const result of results) {
    if (result?.geometry?.coordinates) {
      // Skip the first coordinate of subsequent segments to avoid duplicates
      const coords = allCoordinates.length > 0 
        ? result.geometry.coordinates.slice(1)
        : result.geometry.coordinates;
      allCoordinates.push(...coords);
    }
  }

  if (allCoordinates.length === 0) return null;

  return {
    type: 'LineString',
    coordinates: allCoordinates
  };
}

// Cache for route geometries to avoid repeated API calls
const routeCache = new Map<string, RouteGeometry>();

/**
 * Get cached route or fetch new one
 */
export async function getCachedRoute(
  routeUri: string,
  stations: Station[],
  mot: MotType,
  apiKey: string
): Promise<RouteGeometry | null> {
  const cacheKey = `${routeUri}-${mot}`;
  
  if (routeCache.has(cacheKey)) {
    return routeCache.get(cacheKey)!;
  }

  const geometry = await fetchRouteSegments(stations, mot, apiKey, 30);
  
  if (geometry) {
    routeCache.set(cacheKey, geometry);
  }
  
  return geometry;
}

/**
 * Create a fallback straight-line geometry when API fails
 */
export function createFallbackGeometry(stations: Station[]): RouteGeometry {
  return {
    type: 'LineString',
    coordinates: stations.map(s => [s.lng, s.lat] as [number, number])
  };
}

