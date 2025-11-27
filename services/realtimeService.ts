import { Station, Departure } from '../types';

const API_BASE = 'https://v6.db.transport.rest';

// Cache for resolved station IDs (GTFS URI -> API ID)
const stationIdCache: Record<string, string> = {};

export const getDepartures = async (station: Station): Promise<Departure[]> => {
  console.log(`[Realtime] Fetching for station: ${station.name} (ID: ${station.id}, URI: ${station.uri})`);
  try {
    let apiId = stationIdCache[station.uri];

    if (!apiId) {
      // 1. Try to resolve ID
      // First, try using the station ID if it looks like a number (EVA number)
      // Many GTFS feeds use the EVA number as the station ID
      if (station.id && /^\d+$/.test(station.id)) {
        console.log(`[Realtime] Testing ID: ${station.id}`);
        // Verify if this ID works
        try {
            const check = await fetch(`${API_BASE}/stops/${station.id}`);
            if (check.ok) {
                apiId = station.id;
                console.log(`[Realtime] ID verified: ${apiId}`);
            } else {
                console.log(`[Realtime] ID check failed: ${check.status}`);
            }
        } catch (e) {
            console.log(`[Realtime] ID check error`, e);
        }
      }

      // 2. If no valid ID yet, search by name
      if (!apiId) {
        console.log(`[Realtime] Searching by name: ${station.name}`);
        const searchRes = await fetch(`${API_BASE}/stations?query=${encodeURIComponent(station.name)}&limit=1`);
        const searchData = await searchRes.json();
        console.log(`[Realtime] Search result:`, searchData);
        const bestMatch = Object.values(searchData)[0] as any; // The API returns an object-like array sometimes? Or array?
        // v6.db.transport.rest/stations returns { "id": { ... } } map or array?
        // Let's check the curl output from earlier.
        // It returned: {"8000157":{"id":"8000157",...}}
        // So Object.values is correct if it returns a map.
        
        if (bestMatch && bestMatch.id) {
            apiId = bestMatch.id;
            console.log(`[Realtime] Found ID via search: ${apiId}`);
        }
      }

      // Cache the result if found
      if (apiId) {
        stationIdCache[station.uri] = apiId;
      }
    }

    if (!apiId) {
        console.warn(`[Realtime] Could not resolve API ID for station: ${station.name}`);
        return [];
    }

    // 3. Fetch Departures
    console.log(`[Realtime] Fetching departures for API ID: ${apiId}`);
    const depRes = await fetch(`${API_BASE}/stops/${apiId}/departures?duration=600&results=10`);
    console.log(`[Realtime] Departures response:`, depRes);
    if (!depRes.ok) {
        console.error(`[Realtime] Departures fetch failed: ${depRes.status}`);
        return [];
    }
    
    const depData = await depRes.json();
    console.log(`[Realtime] Departures data:`, depData);
    
    if (!Array.isArray(depData.departures)) return [];

    return depData.departures.map((d: any) => ({
        line: d.line?.name || d.line?.productName || '?',
        direction: d.direction || 'Unknown',
        time: d.when || d.plannedWhen,
        delay: (d.delay || 0) / 60, 
        platform: d.platform,
        type: d.line?.product || 'transport'
    }));

  } catch (error) {
    console.error("[Realtime] Error fetching departures:", error);
    return [];
  }
};
