import { Station, Route, RouteStation, SparqlResponse } from '../types';

const SPARQL_ENDPOINT = "https://knowledge-graph.tail8597fd.ts.net/gtfs/query";

// Helper to handle the fetch
export async function executeQuery(query: string): Promise<SparqlResponse> {
  const url = `${SPARQL_ENDPOINT}?query=${encodeURIComponent(query)}&output=json`;
  
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/sparql-results+json',
      },
    });

    if (!response.ok) {
      throw new Error(`SPARQL Query failed: ${response.statusText}`);
    }

    return await response.json();
  } catch (error) {
    console.error("SPARQL Error:", error);
    throw error;
  }
}

export const executeCustomQuery = async (query: string): Promise<SparqlResponse> => {
    return executeQuery(query);
};

export const fetchAllStations = async (): Promise<Station[]> => {
  const query = `
    PREFIX ex: <http://example.org/gtfs-de/>
    PREFIX geo: <http://www.w3.org/2003/01/geo/wgs84_pos#>
    PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

    SELECT ?station ?id ?name ?lat ?long ?importance
    WHERE {
      ?station a ex:Station ;
               rdfs:label ?name ;
               geo:lat ?lat ;
               geo:long ?long .
      OPTIONAL { ?station ex:stationId ?id }
      OPTIONAL { ?station ex:importance ?importance }
    }
    ORDER BY DESC(?importance)
    LIMIT 5000
  `;

  try {
    const data = await executeQuery(query);
    return data.results.bindings.map(b => ({
      uri: b.station.value,
      id: b.id?.value || b.station.value,
      name: b.name.value,
      lat: parseFloat(b.lat.value),
      lng: parseFloat(b.long.value),
      importance: b.importance ? parseFloat(b.importance.value) : 0
    }));
  } catch (e) {
    console.error("Failed to fetch stations", e);
    // Return dummy data if endpoint is unreachable (for demo resilience)
    return [];
  }
};

export const fetchAllRoutes = async (): Promise<Route[]> => {
  const query = `
    PREFIX ex: <http://example.org/gtfs-de/>
    PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

    SELECT ?route ?id ?name ?shortName ?color ?textColor ?type ?agencyName
    WHERE {
      ?route a ex:Route ;
             rdfs:label ?name .
      OPTIONAL { ?route ex:gtfsId ?id }
      OPTIONAL { ?route ex:routeColor ?color }
      OPTIONAL { ?route ex:routeTextColor ?textColor }
      OPTIONAL { ?route ex:routeType ?type }
      OPTIONAL { 
        ?route ex:agency ?agency .
        ?agency rdfs:label ?agencyName .
      }
    }
    LIMIT 50
  `;

  try {
    const data = await executeQuery(query);
    return data.results.bindings.map(b => ({
      uri: b.route.value,
      id: b.id?.value || 'unknown',
      name: b.name.value,
      shortName: b.name.value, // Sometimes shortname is label
      color: b.color ? `#${b.color.value}` : '#0065BD',
      textColor: b.textColor ? `#${b.textColor.value}` : '#FFFFFF',
      type: b.type ? b.type.value : undefined,
      agency: b.agencyName ? b.agencyName.value : undefined
    }));
  } catch (e) {
    console.error("Failed to fetch routes", e);
    return [];
  }
};

export const fetchRoutePath = async (routeUri: string): Promise<Station[]> => {
  const query = `
    PREFIX ex: <http://example.org/gtfs-de/>
    PREFIX geo: <http://www.w3.org/2003/01/geo/wgs84_pos#>
    PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

    SELECT ?station ?name ?lat ?long ?index
    WHERE {
        ?rs a ex:RouteStation ;
            ex:route <${routeUri}> ;
            ex:station ?station ;
            ex:index ?index .
        ?station geo:lat ?lat ;
                 geo:long ?long ;
                 rdfs:label ?name .
    }
    ORDER BY ?index
  `;

  try {
    const data = await executeQuery(query);
    return data.results.bindings.map(b => ({
      uri: b.station.value,
      id: b.station.value, // simplify for path
      name: b.name.value,
      lat: parseFloat(b.lat.value),
      lng: parseFloat(b.long.value)
    }));
  } catch (e) {
    console.error("Failed to fetch route path", e);
    return [];
  }
};

// Simple in-memory cache
const queryCache: Record<string, Promise<Station[]>> = {};

export const fetchStationsInBounds = async (
    bounds: { north: number, south: number, east: number, west: number }, 
    minImportance: number,
    limit: number = 50
): Promise<Station[]> => {
  // Create a cache key based on parameters
  // Rounding bounds to 4 decimals to allow for slight float variations while keeping precision
  const key = `${bounds.north.toFixed(4)},${bounds.south.toFixed(4)},${bounds.east.toFixed(4)},${bounds.west.toFixed(4)},${minImportance},${limit}`;

  if (queryCache[key]) {
    return queryCache[key];
  }

  const query = `
    PREFIX ex: <http://example.org/gtfs-de/>
    PREFIX geo: <http://www.w3.org/2003/01/geo/wgs84_pos#>
    PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

    SELECT ?station ?id ?name ?lat ?long ?importance
    WHERE {
      ?station a ex:Station ;
               rdfs:label ?name ;
               geo:lat ?lat ;
               geo:long ?long .
      OPTIONAL { ?station ex:stationId ?id }
      OPTIONAL { ?station ex:importance ?importance }
      
      FILTER (?lat >= ${bounds.south} && ?lat <= ${bounds.north})
      FILTER (?long >= ${bounds.west} && ?long <= ${bounds.east})
      FILTER (?importance >= ${minImportance})
    }
    ORDER BY DESC(?importance)
    LIMIT ${limit}
  `;

  const promise = (async () => {
    try {
        const data = await executeQuery(query);
        return data.results.bindings.map(b => ({
        uri: b.station.value,
        id: b.id?.value || b.station.value,
        name: b.name.value,
        lat: parseFloat(b.lat.value),
        lng: parseFloat(b.long.value),
        importance: b.importance ? parseFloat(b.importance.value) : 0
        }));
    } catch (e) {
        console.error("Failed to fetch stations in bounds", e);
        // Invalidate cache on error
        delete queryCache[key];
        return [];
    }
  })();

  queryCache[key] = promise;
  return promise;
};

export const fetchRoutesForStation = async (stationUri: string): Promise<Route[]> => {
  const query = `
    PREFIX ex: <http://example.org/gtfs-de/>
    PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

    SELECT DISTINCT ?route ?id ?name ?shortName ?color ?textColor ?type ?agencyName
    WHERE {
      ?rs a ex:RouteStation ;
          ex:station <${stationUri}> ;
          ex:route ?route .
      
      ?route rdfs:label ?name .
      OPTIONAL { ?route ex:gtfsId ?id }
      OPTIONAL { ?route ex:routeColor ?color }
      OPTIONAL { ?route ex:routeTextColor ?textColor }
      OPTIONAL { ?route ex:routeType ?type }
      OPTIONAL { 
        ?route ex:agency ?agency .
        ?agency rdfs:label ?agencyName .
      }
    }
    LIMIT 50
  `;

  try {
    const data = await executeQuery(query);
    return data.results.bindings.map(b => ({
      uri: b.route.value,
      id: b.id?.value || 'unknown',
      name: b.name.value,
      shortName: b.name.value,
      color: b.color ? `#${b.color.value}` : '#0065BD',
      textColor: b.textColor ? `#${b.textColor.value}` : '#FFFFFF',
      type: b.type ? b.type.value : undefined,
      agency: b.agencyName ? b.agencyName.value : undefined
    }));
  } catch (e) {
    console.error("Failed to fetch routes for station", e);
    return [];
  }
};

export const searchStations = async (queryStr: string): Promise<Station[]> => {
  if (!queryStr || queryStr.length < 2) return [];

  const query = `
    PREFIX ex: <http://example.org/gtfs-de/>
    PREFIX geo: <http://www.w3.org/2003/01/geo/wgs84_pos#>
    PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

    SELECT ?station ?id ?name ?lat ?long
    WHERE {
      ?station a ex:Station ;
               rdfs:label ?name ;
               geo:lat ?lat ;
               geo:long ?long .
      OPTIONAL { ?station ex:stationId ?id }
      
      FILTER regex(?name, "${queryStr}", "i")
    }
    LIMIT 10
  `;

  try {
    const data = await executeQuery(query);
    return data.results.bindings.map(b => ({
      uri: b.station.value,
      id: b.id?.value || b.station.value,
      name: b.name.value,
      lat: parseFloat(b.lat.value),
      lng: parseFloat(b.long.value)
    }));
  } catch (e) {
    console.error("Failed to search stations", e);
    return [];
  }
};
