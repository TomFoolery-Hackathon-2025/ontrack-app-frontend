import { Station, Departure } from '../types';

const API_BASE = 'https://v6.db.transport.rest';

// Cache for resolved station IDs (GTFS URI -> API ID)
const stationIdCache: Record<string, string> = {};

// Response type that includes both departures and source information
export interface DeparturesResult {
  departures: Departure[];
  sourceStation?: string; // Name of the station where departures are actually from
  distance?: number; // Distance in meters if from a nearby station
}

/**
 * Search for stations near given coordinates
 * This uses the HAFAS locations endpoint which includes ALL German transit stations
 * (S-Bahn, U-Bahn, buses, trams, regional trains, long-distance)
 */
async function searchStationsByLocation(lat: number, lng: number, limit: number = 5): Promise<any[]> {
  try {
    const url = `${API_BASE}/locations/nearby?latitude=${lat}&longitude=${lng}&results=${limit}&distance=2000`;
    console.log(`[Realtime] Searching by coordinates: ${lat}, ${lng}`);
    const res = await fetch(url);
    
    if (!res.ok) {
      console.log(`[Realtime] Location search failed: ${res.status}`);
      return [];
    }
    
    const data = await res.json();
    // Filter to only include stations/stops (not addresses or POIs)
    const stations = data.filter((loc: any) => loc.type === 'stop' || loc.type === 'station');
    console.log(`[Realtime] Found ${stations.length} nearby stations`);
    return stations;
  } catch (error) {
    console.error('[Realtime] Error searching by location:', error);
    return [];
  }
}

/**
 * Search for stations by name using HAFAS
 */
async function searchStationsByName(name: string, limit: number = 5): Promise<any[]> {
  try {
    // Use /locations endpoint instead of /stations for better coverage
    const url = `${API_BASE}/locations?query=${encodeURIComponent(name)}&results=${limit}&stops=true&addresses=false&poi=false`;
    console.log(`[Realtime] Searching by name: ${name}`);
    const res = await fetch(url);
    
    if (!res.ok) {
      console.log(`[Realtime] Name search failed: ${res.status}`);
      return [];
    }
    
    const data = await res.json();
    const stations = data.filter((loc: any) => loc.type === 'stop' || loc.type === 'station');
    console.log(`[Realtime] Found ${stations.length} stations by name`);
    return stations;
  } catch (error) {
    console.error('[Realtime] Error searching by name:', error);
    return [];
  }
}

/**
 * Fetch departures for a given station ID
 */
async function fetchDeparturesForId(stationId: string): Promise<Departure[]> {
  try {
    console.log(`[Realtime] Fetching departures for ID: ${stationId}`);
    const url = `${API_BASE}/stops/${stationId}/departures?duration=120&results=15`;
    const res = await fetch(url);
    
    if (!res.ok) {
      console.log(`[Realtime] Departures fetch failed for ${stationId}: ${res.status}`);
      return [];
    }
    
    const data = await res.json();
    
    if (!Array.isArray(data.departures) || data.departures.length === 0) {
      console.log(`[Realtime] No departures for station ${stationId}`);
      return [];
    }
    
    console.log(`[Realtime] Got ${data.departures.length} departures`);
    
    return data.departures.map((d: any) => ({
      line: d.line?.name || d.line?.productName || '?',
      direction: d.direction || 'Unknown',
      time: d.when || d.plannedWhen,
      delay: (d.delay || 0) / 60,
      platform: d.platform,
      type: d.line?.product || 'transport'
    }));
  } catch (error) {
    console.error(`[Realtime] Error fetching departures for ${stationId}:`, error);
    return [];
  }
}

/**
 * Fetch departures for multiple stations in parallel and return the first one with data
 */
async function fetchDeparturesParallel(
  stations: any[], 
  originalStationUri: string
): Promise<DeparturesResult> {
  if (stations.length === 0) {
    return { departures: [] };
  }

  // Fetch departures for all stations in parallel
  const fetchPromises = stations
    .filter(s => s.id)
    .map(async (station) => {
      const departures = await fetchDeparturesForId(station.id);
      return { station, departures };
    });

  const results = await Promise.all(fetchPromises);
  
  // Find the first station (by distance/order) that has departures
  for (const { station, departures } of results) {
    if (departures.length > 0) {
      // Cache this successful ID
      stationIdCache[originalStationUri] = station.id;
      const distance = station.distance || 0;
      const isNearby = distance > 100;
      
      console.log(`[Realtime] Found departures at ${isNearby ? 'nearby' : ''} station: ${station.name} (${station.id}), ${Math.round(distance)}m away`);
      
      return {
        departures,
        sourceStation: isNearby ? station.name : undefined,
        distance: isNearby ? Math.round(distance) : undefined
      };
    }
  }
  
  return { departures: [] };
}

/**
 * Try to find departures from the nearest station(s)
 * Uses parallel fetching for speed
 */
export const getDepartures = async (station: Station): Promise<DeparturesResult> => {
  console.log(`[Realtime] Fetching for station: ${station.name} (lat: ${station.lat}, lng: ${station.lng})`);
  
  const emptyResult: DeparturesResult = { departures: [] };
  
  try {
    // Check cache first - if we have a known working ID, use it directly
    const cachedId = stationIdCache[station.uri];
    if (cachedId) {
      console.log(`[Realtime] Using cached station ID: ${cachedId}`);
      const departures = await fetchDeparturesForId(cachedId);
      if (departures.length > 0) {
        return { departures };
      }
      // Cache is stale, remove it
      delete stationIdCache[station.uri];
    }
    
    // Search by coordinates - this is the fastest approach
    const nearbyStations = await searchStationsByLocation(station.lat, station.lng, 5);
    
    if (nearbyStations.length > 0) {
      const result = await fetchDeparturesParallel(nearbyStations, station.uri);
      if (result.departures.length > 0) {
        return result;
      }
    }
    
    // Fallback: Try name search in parallel with direct ID
    const fallbackPromises: Promise<DeparturesResult>[] = [];
    
    // Try name-based search
    fallbackPromises.push(
      searchStationsByName(station.name, 3).then(stations => 
        fetchDeparturesParallel(stations, station.uri)
      )
    );
    
    // Try direct ID if it looks like an EVA number
    if (station.id && /^\d+$/.test(station.id)) {
      fallbackPromises.push(
        fetchDeparturesForId(station.id).then(departures => {
          if (departures.length > 0) {
            stationIdCache[station.uri] = station.id;
          }
          return { departures };
        })
      );
    }
    
    if (fallbackPromises.length > 0) {
      const fallbackResults = await Promise.all(fallbackPromises);
      for (const result of fallbackResults) {
        if (result.departures.length > 0) {
          return result;
        }
      }
    }
    
    console.warn(`[Realtime] No departures found for station: ${station.name}`);
    return emptyResult;

  } catch (error) {
    console.error("[Realtime] Error fetching departures:", error);
    return emptyResult;
  }
};

