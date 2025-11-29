export interface Station {
  id: string;
  uri: string;
  name: string;
  lat: number;
  lng: number;
  importance?: number;
}

export interface Route {
  id: string;
  uri: string;
  name: string;
  shortName: string;
  color?: string;
  textColor?: string;
  type?: string;
  agency?: string;
}

export interface RouteStation {
  routeUri: string;
  stationUri: string;
  index: number;
}

export interface SparqlBinding {
  [key: string]: {
    type: string;
    value: string;
    datatype?: string;
  };
}

export interface SparqlResponse {
  head: {
    vars: string[];
  };
  results: {
    bindings: SparqlBinding[];
  };
}

export interface LiveVehicle {
  id: string;
  routeId: string;
  lat: number;
  lng: number;
  heading: number;
  status: 'On Time' | 'Delayed' | 'Stopped';
  // Extended properties from geOps Realtime API
  lineName?: string | null;
  lineColor?: string | null;
  delay?: number | null; // Delay in seconds
  type?: string; // 'rail', 'bus', 'tram', 'subway', etc.
  hasRealtime?: boolean;
  state?: 'DRIVING' | 'BOARDING' | 'JOURNEY_CANCELLED' | null;
}

export interface Bounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface Departure {
  line: string;
  direction: string;
  time: string; // ISO string or relative time
  delay: number; // in minutes
  platform?: string;
  type?: string; // 'bus', 'subway', 'train' etc
}

export interface Leg {
  origin: {
    id: string;
    name: string;
    departure: string;
  };
  destination: {
    id: string;
    name: string;
    arrival: string;
  };
  departure: string;
  arrival: string;
  line?: {
    name: string;
    productName: string;
  };
}

export interface Journey {
  legs: Leg[];
  price?: {
    amount: number;
    currency: string;
  };
}

export interface RouteGeometry {
  type: 'LineString';
  coordinates: [number, number][]; // [lng, lat] pairs
}