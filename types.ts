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
  trainId: string; // The geOps train ID for fetching details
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

// geOps Realtime API - Train Details from /calls endpoint
export interface TrainStation {
  state: string;
  formation_id: string | null;
  arrivalDelay: number | null;
  arrivalTime: string | null;
  aimedArrivalTime: string | null;
  cancelled: boolean;
  departureDelay: number | null;
  departureTime: string | null;
  aimedDepartureTime: string | null;
  noDropOff: boolean;
  noPickUp: boolean;
  stationId: string | null;
  stationName: string;
  coordinate: [number, number]; // Web Mercator coordinates
  platform: string | null;
  stopUID: string | null;
}

export interface TrainDetails {
  has_realtime: boolean;
  has_realtime_journey: boolean;
  operator_provides_realtime_journey: string;
  tenant: string;
  publisher: string;
  publisherUrl: string;
  operator: string;
  operatorUrl: string;
  license: string | null;
  licenseUrl: string | null;
  licenseNote: string | null;
  color: string;
  stroke: string;
  text_color: string;
  shortName: string;
  longName: string;
  id: string;
  vehicle_mode: string | null;
  train_number: string | null;
  line: {
    id: number;
    name: string;
    color: string;
    text_color: string;
    stroke: string;
    tags: string[];
  };
  destination: string;
  new_destination: string | null;
  routeIdentifier: string;
  situations: any[];
  type: string;
  extra_data: {
    event_timestamp: string | null;
    event_location_name: string | null;
  };
  stations: TrainStation[];
}

// geOps Realtime API - Journey geometry from /journeys endpoint
export interface VehicleJourney {
  type: 'FeatureCollection';
  properties: {
    tenant: string;
    publisher: string;
    operator: string;
    train_id: string;
  };
  features: Array<{
    type: 'Feature';
    geometry: {
      type: 'GeometryCollection';
      geometries: Array<{
        type: 'LineString';
        coordinates: [number, number][]; // Web Mercator [x, y] coordinates
      }>;
    };
    properties: {
      stroke: string;
      line_name: string;
      type: string;
      train_id: string;
    };
  }>;
}