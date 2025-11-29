import { LiveVehicle, Bounds, TrainDetails, VehicleJourney, RouteGeometry } from '../types';

/**
 * geOps Realtime WebSocket Service
 * Connects to the geOps Tracker WebSocket API to receive real-time vehicle positions
 * 
 * API Documentation: https://developer.geops.io/apis/realtime
 * WebSocket API: https://backend.developer.geops.io/tralis-docs/asyncapi_html/
 */

  const WEBSOCKET_URL = 'wss://api.geops.io/tracker-ws/v1';
  const REST_API_URL = 'https://api.geops.io/tracker-http/v1';
  
  // Connection stability settings
  const PING_INTERVAL = 10000; // Send ping every 10 seconds (more frequent to keep connection alive)
  const PONG_TIMEOUT = 10000; // Expect PONG within 10 seconds, otherwise reconnect
  const INITIAL_RECONNECT_DELAY = 1000; // Start with 1 second
  const MAX_RECONNECT_DELAY = 30000; // Max 30 seconds between retries
  const MAX_RECONNECT_ATTEMPTS = 20; // Increase attempts to keep trying

  // Performance settings
  const MAX_VEHICLES_BY_ZOOM: Record<number, number> = {
    6: 50,    // Country level - very few vehicles
    7: 75,
    8: 100,
    9: 150,
    10: 200,
    11: 300,
    12: 400,
    13: 500,
    14: 750,  // City level - more vehicles
    15: 1000,
    16: 1500, // Street level - most vehicles
  };
  const DEFAULT_MAX_VEHICLES = 200;
  const UPDATE_INTERVAL_MS = 500; // Update every 500ms (better performance)
  const BOUNDS_UPDATE_DEBOUNCE_MS = 500; // Debounce bounds updates (500ms)

  // Vehicle type priority (higher = more important, shown first)
  const VEHICLE_PRIORITY: Record<string, number> = {
    'rail': 100,      // Long-distance trains highest priority
    'subway': 80,
    'tram': 60,
    'bus': 40,
    'ferry': 50,
    'coach': 45,
    'gondola': 30,
    'funicular': 30,
  };
  
  // Coordinate conversion constants (Web Mercator EPSG:3857 <-> WGS84)
const EARTH_RADIUS = 6378137;
const MAX_LATITUDE = 85.051128779806604;

interface TimeInterval {
  timestamp: number;
  fraction: number;
  rotation: number | null;
}

interface TrajectoryProperties {
  train_id: string;
  type: string;
  state: string | null;
  delay: number | null;
  has_realtime: boolean;
  line: {
    name: string | null;
    color: string | null;
    text_color: string | null;
  } | null;
  time_intervals: [number, number, number | null][];
  route_identifier: string | null;
}

interface TrackerVehicle {
  id: string;
  trainId: string;
  type: string;
  lineName: string | null;
  lineColor: string | null;
  state: 'DRIVING' | 'BOARDING' | 'JOURNEY_CANCELLED' | null;
  delay: number | null;
  hasRealtime: boolean;
  coordinates: [number, number][]; // [x, y] in Web Mercator
  timeIntervals: TimeInterval[];
  routeIdentifier: string | null;
}

type VehicleUpdateCallback = (vehicles: LiveVehicle[]) => void;
type ConnectionStateCallback = (connected: boolean) => void;

class GeopsRealtimeService {
  private ws: WebSocket | null = null;
  private apiKey: string = '';
  private pingInterval: NodeJS.Timeout | null = null;
  private pongTimeout: NodeJS.Timeout | null = null;
  private reconnectTimeout: NodeJS.Timeout | null = null;
  private boundsDebounceTimeout: NodeJS.Timeout | null = null;
  private vehicles: Map<string, TrackerVehicle> = new Map();
  private currentBounds: { minX: number; minY: number; maxX: number; maxY: number; zoom: number } | null = null;
  private previousBounds: { minX: number; minY: number; maxX: number; maxY: number; zoom: number } | null = null;
  private onVehicleUpdate: VehicleUpdateCallback | null = null;
  private onConnectionChange: ConnectionStateCallback | null = null;
  private interpolationInterval: NodeJS.Timeout | null = null;
  private isConnected: boolean = false;
  
  // Connection health tracking
  private lastPongReceived: number = 0;
  private reconnectAttempts: number = 0;
  private isReconnecting: boolean = false;
  private intentionalDisconnect: boolean = false;
  private connectionStableTimer: NodeJS.Timeout | null = null;
  private connectionStartTime: number = 0;
  
  // Route filtering - when set, only show vehicles matching this route's line name
  private selectedRouteFilter: { lineName?: string; shortName?: string } | null = null;
  
  // Debug flag - print raw vehicle data once
  private hasLoggedVehicleData: boolean = false;

  /**
   * Convert longitude to Web Mercator X
   */
  private lngToMercatorX(lng: number): number {
    return lng * (Math.PI * EARTH_RADIUS) / 180;
  }

  /**
   * Convert latitude to Web Mercator Y
   */
  private latToMercatorY(lat: number): number {
    const latRad = Math.max(Math.min(lat, MAX_LATITUDE), -MAX_LATITUDE) * Math.PI / 180;
    return Math.log(Math.tan(Math.PI / 4 + latRad / 2)) * EARTH_RADIUS;
  }

  /**
   * Convert Web Mercator X to longitude
   */
  private mercatorXToLng(x: number): number {
    return (x / (Math.PI * EARTH_RADIUS)) * 180;
  }

  /**
   * Convert Web Mercator Y to latitude
   */
  private mercatorYToLat(y: number): number {
    const latRad = 2 * Math.atan(Math.exp(y / EARTH_RADIUS)) - Math.PI / 2;
    return latRad * 180 / Math.PI;
  }

  /**
   * Convert WGS84 bounds to Web Mercator
   */
  private boundsToMercator(bounds: Bounds): { minX: number; minY: number; maxX: number; maxY: number } {
    return {
      minX: this.lngToMercatorX(bounds.west),
      minY: this.latToMercatorY(bounds.south),
      maxX: this.lngToMercatorX(bounds.east),
      maxY: this.latToMercatorY(bounds.north)
    };
  }

  /**
   * Interpolate position along a LineString based on time intervals
   */
  private interpolatePosition(vehicle: TrackerVehicle): { lat: number; lng: number; heading: number } | null {
    if (!vehicle.coordinates || vehicle.coordinates.length < 2) return null;
    if (!vehicle.timeIntervals || vehicle.timeIntervals.length < 2) return null;

    const now = Date.now();
    const intervals = vehicle.timeIntervals;

    // Find the relevant time interval
    let startIdx = -1;
    for (let i = 0; i < intervals.length - 1; i++) {
      if (now >= intervals[i].timestamp && now < intervals[i + 1].timestamp) {
        startIdx = i;
        break;
      }
    }

    // If we're past all intervals, vehicle should be hidden or at last position
    if (startIdx === -1) {
      if (now >= intervals[intervals.length - 1].timestamp) {
        // Past the last interval - don't show
        return null;
      }
      // Before the first interval - show at first position
      const [x, y] = vehicle.coordinates[0];
      return {
        lat: this.mercatorYToLat(y),
        lng: this.mercatorXToLng(x),
        heading: intervals[0].rotation ?? 0
      };
    }

    // Linear interpolation between two time intervals
    const t0 = intervals[startIdx];
    const t1 = intervals[startIdx + 1];
    
    const timeFraction = (now - t0.timestamp) / (t1.timestamp - t0.timestamp);
    const fraction = t0.fraction + (t1.fraction - t0.fraction) * timeFraction;

    // Interpolate along the LineString
    const totalLength = vehicle.coordinates.length - 1;
    const position = fraction * totalLength;
    const segmentIdx = Math.min(Math.floor(position), totalLength - 1);
    const segmentFraction = position - segmentIdx;

    const [x0, y0] = vehicle.coordinates[segmentIdx];
    const [x1, y1] = vehicle.coordinates[Math.min(segmentIdx + 1, vehicle.coordinates.length - 1)];

    const x = x0 + (x1 - x0) * segmentFraction;
    const y = y0 + (y1 - y0) * segmentFraction;

    // Interpolate rotation
    const rotation = t0.rotation ?? t1.rotation ?? 0;

    return {
      lat: this.mercatorYToLat(y),
      lng: this.mercatorXToLng(x),
      heading: rotation * (180 / Math.PI) // Convert radians to degrees
    };
  }

  /**
   * Convert TrackerVehicle to LiveVehicle
   */
  private vehicleToLiveVehicle(vehicle: TrackerVehicle): LiveVehicle | null {
    const position = this.interpolatePosition(vehicle);
    if (!position) return null;

    let status: LiveVehicle['status'] = 'On Time';
    if (vehicle.delay && vehicle.delay > 0) {
      status = 'Delayed';
    }
    if (vehicle.state === 'BOARDING') {
      status = 'Stopped';
    }

    return {
      id: vehicle.id,
      trainId: vehicle.trainId, // Include trainId for fetching details
      routeId: vehicle.routeIdentifier || vehicle.trainId,
      lat: position.lat,
      lng: position.lng,
      heading: position.heading,
      status,
      // Extended properties
      lineName: vehicle.lineName,
      lineColor: vehicle.lineColor,
      delay: vehicle.delay,
      type: vehicle.type,
      hasRealtime: vehicle.hasRealtime,
      state: vehicle.state
    };
  }

  /**
   * Start interpolation loop
   */
  private startInterpolation(): void {
    if (this.interpolationInterval) return;

    this.interpolationInterval = setInterval(() => {
      this.emitVehicleUpdates();
    }, UPDATE_INTERVAL_MS);
  }

  /**
   * Stop interpolation loop
   */
  private stopInterpolation(): void {
    if (this.interpolationInterval) {
      clearInterval(this.interpolationInterval);
      this.interpolationInterval = null;
    }
  }

  /**
   * Get priority score for a vehicle (higher = show first)
   */
  private getVehiclePriority(vehicle: TrackerVehicle): number {
    let priority = VEHICLE_PRIORITY[vehicle.type] || 20;
    
    // Boost priority for vehicles with realtime data
    if (vehicle.hasRealtime) priority += 50;
    
    // Boost priority for delayed vehicles (interesting to show)
    if (vehicle.delay && vehicle.delay > 60) priority += 20;
    
    // Boost priority for named lines (vs generic)
    if (vehicle.lineName) priority += 10;
    
    return priority;
  }

  /**
   * Get max vehicles to display based on current zoom level
   */
  private getMaxVehicles(): number {
    if (!this.currentBounds) return DEFAULT_MAX_VEHICLES;
    const zoom = Math.round(this.currentBounds.zoom);
    return MAX_VEHICLES_BY_ZOOM[zoom] || DEFAULT_MAX_VEHICLES;
  }

  /**
   * Check if a vehicle matches the current route filter
   */
  private vehicleMatchesFilter(vehicle: TrackerVehicle): boolean {
    if (!this.selectedRouteFilter) return true; // No filter = show all
    
    const { lineName, shortName } = this.selectedRouteFilter;
    
    // Match by line name (e.g., "ICE 123", "S1", "U6")
    if (lineName && vehicle.lineName) {
      // Exact match or line name contains the filter
      if (vehicle.lineName.toLowerCase() === lineName.toLowerCase()) return true;
      if (vehicle.lineName.toLowerCase().includes(lineName.toLowerCase())) return true;
    }
    
    // Match by short name (e.g., "ICE", "S1")
    if (shortName && vehicle.lineName) {
      const vehicleLine = vehicle.lineName.toUpperCase();
      const filterShort = shortName.toUpperCase();
      
      // For trains like "ICE 123", check if it starts with "ICE"
      if (vehicleLine.startsWith(filterShort)) return true;
      if (vehicleLine === filterShort) return true;
      
      // Handle cases like route "ICE 123" should match vehicle "ICE 123" or "ICE123"
      const normalizedVehicle = vehicleLine.replace(/\s+/g, '');
      const normalizedFilter = filterShort.replace(/\s+/g, '');
      if (normalizedVehicle === normalizedFilter) return true;
      if (normalizedVehicle.startsWith(normalizedFilter)) return true;
    }
    
    return false;
  }

  /**
   * Emit current vehicle positions to callback (with limiting and prioritization)
   */
  private emitVehicleUpdates(): void {
    if (!this.onVehicleUpdate) return;

    const maxVehicles = this.getMaxVehicles();
    const hasFilter = !!this.selectedRouteFilter;
    
    // Convert all vehicles and filter out null positions
    const allVehicles: { vehicle: TrackerVehicle; liveVehicle: LiveVehicle; priority: number; matchesFilter: boolean }[] = [];
    
    for (const vehicle of this.vehicles.values()) {
      const lv = this.vehicleToLiveVehicle(vehicle);
      if (lv) {
        const matchesFilter = this.vehicleMatchesFilter(vehicle);
        allVehicles.push({
          vehicle,
          liveVehicle: lv,
          priority: this.getVehiclePriority(vehicle),
          matchesFilter
        });
      }
    }

    let resultVehicles: LiveVehicle[];
    
    if (hasFilter) {
      // When a route is selected, only show matching vehicles (no limit for filtered vehicles)
      const matchingVehicles = allVehicles.filter(v => v.matchesFilter);
      resultVehicles = matchingVehicles.map(v => v.liveVehicle);
      
      // If very few matches, might be a naming mismatch - log for debugging
      if (matchingVehicles.length === 0 && allVehicles.length > 0) {
        console.log(`[GeopsRealtime] No vehicles match filter (lineName: ${this.selectedRouteFilter?.lineName}, shortName: ${this.selectedRouteFilter?.shortName}). Sample vehicle names:`, 
          allVehicles.slice(0, 5).map(v => v.vehicle.lineName));
      }
    } else {
      // No filter - use priority-based limiting as before
      allVehicles.sort((a, b) => b.priority - a.priority);
      resultVehicles = allVehicles.slice(0, maxVehicles).map(v => v.liveVehicle);
    }

    this.onVehicleUpdate(resultVehicles);
  }

  /**
   * Handle incoming WebSocket message
   */
  private handleMessage(data: string): void {
    // Handle plain text PONG (fallback)
    const trimmed = data.trim();
    if (trimmed === 'PONG') {
      this.handlePongReceived();
      return;
    }

    try {
      const message = JSON.parse(data);

      // Handle JSON PONG response: {"source":"websocket","content":"PONG",...}
      if (message.content === 'PONG') {
        this.handlePongReceived();
        return;
      }

      // Handle trajectory updates
      if (message.source === 'trajectory' && message.content) {
        this.processTrajectory(message.content);
      }

      // Handle deleted vehicles
      if (message.source === 'deleted' && message.content?.train_id) {
        this.vehicles.delete(message.content.train_id);
      }

      // Handle buffer messages (multiple messages at once - enabled by BUFFER command)
      if (message.source === 'buffer' && Array.isArray(message.content)) {
        for (const item of message.content) {
          // Process each item directly for efficiency (avoid JSON stringify/parse)
          if (item.source === 'trajectory' && item.content) {
            this.processTrajectory(item.content);
          } else if (item.source === 'deleted' && item.content?.train_id) {
            this.vehicles.delete(item.content.train_id);
          }
        }
      }

    } catch (e) {
      // Not JSON or parsing error - might be other message types
      console.debug('[GeopsRealtime] Non-JSON message:', data.slice(0, 100));
    }
  }

  /**
   * Process a trajectory feature and add/update the vehicle
   */
  private processTrajectory(content: any): void {
    if (content.type === 'Feature' && content.geometry?.type === 'LineString') {
      const props = content.properties as TrajectoryProperties;
      const trainId = props.train_id;

      // Debug: Log raw vehicle data once
      if (!this.hasLoggedVehicleData) {
        // Normalize delay for logging
        let logDelay = props.delay;
        if (logDelay && logDelay > 3600) {
          logDelay = Math.round(logDelay / 1000);
        }
        console.log('[GeopsRealtime] DEBUG - Raw vehicle data sample:', {
          trainId,
          type: props.type,
          state: props.state,
          delay_raw: props.delay,
          delay_normalized_seconds: logDelay,
          delay_minutes: logDelay ? Math.round(logDelay / 60) : 0,
          has_realtime: props.has_realtime,
          line: props.line,
          route_identifier: props.route_identifier,
          time_intervals_count: props.time_intervals?.length,
          coordinates_count: content.geometry.coordinates?.length
        });
        this.hasLoggedVehicleData = true;
      }

      // Parse time intervals
      const timeIntervals: TimeInterval[] = (props.time_intervals || []).map(ti => ({
        timestamp: ti[0],
        fraction: ti[1],
        rotation: ti[2]
      }));

      // Normalize delay - some feeds report in milliseconds instead of seconds
      // If delay > 3600 (1 hour in seconds seems unreasonable), assume it's in milliseconds
      let normalizedDelay = props.delay;
      if (normalizedDelay && normalizedDelay > 3600) {
        normalizedDelay = Math.round(normalizedDelay / 1000);
      }

      const vehicle: TrackerVehicle = {
        id: trainId,
        trainId: trainId,
        type: props.type || 'rail',
        lineName: props.line?.name || null,
        lineColor: props.line?.color || null,
        state: props.state as any,
        delay: normalizedDelay,
        hasRealtime: props.has_realtime,
        coordinates: content.geometry.coordinates,
        timeIntervals,
        routeIdentifier: props.route_identifier
      };

      this.vehicles.set(trainId, vehicle);
    }
  }

  /**
   * Handle successful PONG response (proves connection is healthy)
   */
  private handlePongReceived(): void {
    this.lastPongReceived = Date.now();
    this.clearPongTimeout();
    
    // Start stability timer if not already running
    // Only reset reconnectAttempts after connection is stable for 30 seconds
    if (this.reconnectAttempts > 0 && !this.connectionStableTimer) {
      this.connectionStableTimer = setTimeout(() => {
        if (this.isConnected) {
          console.log('[GeopsRealtime] Connection stable for 30s, resetting reconnect attempts');
          this.reconnectAttempts = 0;
        }
        this.connectionStableTimer = null;
      }, 30000);
    }
    
    console.debug('[GeopsRealtime] Received PONG');
  }

  /**
   * Clear the connection stability timer
   */
  private clearStabilityTimer(): void {
    if (this.connectionStableTimer) {
      clearTimeout(this.connectionStableTimer);
      this.connectionStableTimer = null;
    }
  }

  /**
   * Send PING to keep connection alive
   * The server responds with PONG - we track this but don't force reconnects
   * The WebSocket will close naturally if the connection is dead
   */
  private sendPing(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send('PING');
      console.debug('[GeopsRealtime] Sent PING');
    }
  }

  /**
   * Clear PONG timeout (kept for compatibility)
   */
  private clearPongTimeout(): void {
    if (this.pongTimeout) {
      clearTimeout(this.pongTimeout);
      this.pongTimeout = null;
    }
  }

  /**
   * Schedule a reconnection attempt with exponential backoff
   */
  private scheduleReconnect(): void {
    if (this.intentionalDisconnect) {
      console.log('[GeopsRealtime] Intentional disconnect, not reconnecting');
      return;
    }
    
    if (this.isReconnecting) return;
    
    this.isReconnecting = true;
    this.reconnectAttempts++;
    
    if (this.reconnectAttempts > MAX_RECONNECT_ATTEMPTS) {
      console.error(`[GeopsRealtime] Max reconnection attempts (${MAX_RECONNECT_ATTEMPTS}) reached. Will retry in 60 seconds.`);
      this.reconnectAttempts = 0;
      this.reconnectTimeout = setTimeout(() => {
        this.isReconnecting = false;
        this.scheduleReconnect();
      }, 60000);
      return;
    }
    
    // Exponential backoff: 1s, 2s, 4s, 8s, ... up to MAX_RECONNECT_DELAY
    const delay = Math.min(
      INITIAL_RECONNECT_DELAY * Math.pow(2, this.reconnectAttempts - 1),
      MAX_RECONNECT_DELAY
    );
    
    console.log(`[GeopsRealtime] Scheduling reconnect attempt ${this.reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS} in ${delay}ms`);
    
    this.reconnectTimeout = setTimeout(() => {
      this.isReconnecting = false;
      if (this.apiKey && this.onVehicleUpdate && !this.intentionalDisconnect) {
        console.log('[GeopsRealtime] Attempting to reconnect...');
        this.doConnect();
      }
    }, delay);
  }

  /**
   * Start ping interval
   */
  private startPingInterval(): void {
    this.stopPingInterval();
    
    // Send first PING immediately to establish connection health baseline
    this.sendPing();
    
    // Then send periodically
    this.pingInterval = setInterval(() => this.sendPing(), PING_INTERVAL);
  }

  /**
   * Stop ping interval
   */
  private stopPingInterval(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    this.clearPongTimeout();
  }

  /**
   * Connect to the WebSocket
   */
  connect(apiKey: string, onVehicleUpdate: VehicleUpdateCallback, onConnectionChange?: ConnectionStateCallback): void {
    // Prevent duplicate connections - if already connected or connecting, just update callbacks
    if (this.ws) {
      const state = this.ws.readyState;
      if (state === WebSocket.CONNECTING || state === WebSocket.OPEN) {
        console.log('[GeopsRealtime] Already connected/connecting, updating callbacks only');
        this.onVehicleUpdate = onVehicleUpdate;
        this.onConnectionChange = onConnectionChange || null;
        return;
      }
    }
    
    // Clear any pending reconnect
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    
    this.apiKey = apiKey;
    this.onVehicleUpdate = onVehicleUpdate;
    this.onConnectionChange = onConnectionChange || null;
    this.intentionalDisconnect = false;
    this.isReconnecting = false;
    this.reconnectAttempts = 0;

    if (this.ws) {
      // Close existing connection without triggering reconnect
      this.ws.onclose = null;
      this.ws.onerror = null;
      this.ws.close();
      this.ws = null;
    }

    this.doConnect();
  }

  /**
   * Internal method to establish WebSocket connection
   */
  private doConnect(): void {
    if (this.intentionalDisconnect) {
      console.log('[GeopsRealtime] Intentional disconnect active, not connecting');
      return;
    }

    const url = `${WEBSOCKET_URL}?key=${encodeURIComponent(this.apiKey)}`;
    console.log('[GeopsRealtime] Connecting to WebSocket...');

    try {
      this.ws = new WebSocket(url);

      this.ws.onopen = () => {
        console.log('[GeopsRealtime] WebSocket connected successfully');
        this.isConnected = true;
        // Don't reset reconnectAttempts here - wait until PONG proves connection is stable
        this.lastPongReceived = Date.now();
        this.onConnectionChange?.(true);
        
        // Enable message buffering for efficiency (as seen in geOps demo)
        // BUFFER <timeout_ms> <max_messages> - buffers messages for better performance
        this.ws?.send('BUFFER 60 100');
        console.log('[GeopsRealtime] Sent BUFFER 60 100');
        
        this.startPingInterval();
        this.startInterpolation();

        // Re-send bbox if we have one
        if (this.currentBounds) {
          this.sendBboxCommand(this.currentBounds);
        }
      };

      this.ws.onmessage = (event) => {
        this.handleMessage(event.data);
      };

      this.ws.onerror = (error) => {
        console.error('[GeopsRealtime] WebSocket error:', error);
        // Don't handle here - let onclose deal with it
      };

      this.ws.onclose = (event) => {
        const wasConnected = this.isConnected;
        console.log(`[GeopsRealtime] WebSocket closed: code=${event.code}, reason="${event.reason}", wasClean=${event.wasClean}`);
        
        this.isConnected = false;
        this.onConnectionChange?.(false);
        this.stopPingInterval();
        this.clearStabilityTimer(); // Connection unstable, cancel stability timer
        
        // Only stop interpolation if we were actually connected (preserves data during brief disconnects)
        if (!wasConnected) {
          this.stopInterpolation();
        }

        // Attempt reconnection if not intentional
        if (!this.intentionalDisconnect) {
          this.scheduleReconnect();
        }
      };

    } catch (error) {
      console.error('[GeopsRealtime] Failed to create WebSocket:', error);
      this.scheduleReconnect();
    }
  }

  /**
   * Disconnect from the WebSocket
   */
  disconnect(): void {
    console.log('[GeopsRealtime] Disconnecting...');
    this.intentionalDisconnect = true;
    this.isReconnecting = false;
    
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    if (this.boundsDebounceTimeout) {
      clearTimeout(this.boundsDebounceTimeout);
      this.boundsDebounceTimeout = null;
    }

    this.stopPingInterval();
    this.stopInterpolation();
    this.clearStabilityTimer();

    if (this.ws) {
      this.ws.onclose = null; // Prevent reconnection handling
      this.ws.onerror = null;
      this.ws.close();
      this.ws = null;
    }

    this.vehicles.clear();
    this.isConnected = false;
    this.reconnectAttempts = 0;
    this.onConnectionChange?.(false);
  }

  /**
   * Send BBOX command to subscribe to vehicles in area
   */
  private sendBboxCommand(bounds: { minX: number; minY: number; maxX: number; maxY: number; zoom: number }): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    // Round coordinates to integers as expected by API
    const cmd = `BBOX ${Math.round(bounds.minX)} ${Math.round(bounds.minY)} ${Math.round(bounds.maxX)} ${Math.round(bounds.maxY)} ${Math.round(bounds.zoom)}`;
    console.log('[GeopsRealtime] Sending:', cmd);
    this.ws.send(cmd);
  }

  /**
   * Shrink bounds at low zoom levels to reduce vehicle count
   * At low zoom, we only want to see vehicles in the center of the view
   */
  private shrinkBoundsForZoom(bounds: { minX: number; minY: number; maxX: number; maxY: number }, zoom: number): { minX: number; minY: number; maxX: number; maxY: number } {
    // At zoom < 10, shrink the bounds to center portion
    if (zoom >= 10) return bounds;
    
    const shrinkFactor = zoom < 7 ? 0.2 : zoom < 8 ? 0.3 : zoom < 9 ? 0.5 : 0.7;
    const width = bounds.maxX - bounds.minX;
    const height = bounds.maxY - bounds.minY;
    const centerX = (bounds.minX + bounds.maxX) / 2;
    const centerY = (bounds.minY + bounds.maxY) / 2;
    
    return {
      minX: centerX - (width * shrinkFactor) / 2,
      maxX: centerX + (width * shrinkFactor) / 2,
      minY: centerY - (height * shrinkFactor) / 2,
      maxY: centerY + (height * shrinkFactor) / 2
    };
  }

  /**
   * Calculate how much two bounds overlap (0 = no overlap, 1 = identical)
   */
  private calculateBoundsOverlap(
    bounds1: { minX: number; minY: number; maxX: number; maxY: number },
    bounds2: { minX: number; minY: number; maxX: number; maxY: number }
  ): number {
    // Calculate intersection
    const intersectMinX = Math.max(bounds1.minX, bounds2.minX);
    const intersectMinY = Math.max(bounds1.minY, bounds2.minY);
    const intersectMaxX = Math.min(bounds1.maxX, bounds2.maxX);
    const intersectMaxY = Math.min(bounds1.maxY, bounds2.maxY);
    
    if (intersectMinX >= intersectMaxX || intersectMinY >= intersectMaxY) {
      return 0; // No overlap
    }
    
    const intersectArea = (intersectMaxX - intersectMinX) * (intersectMaxY - intersectMinY);
    const bounds1Area = (bounds1.maxX - bounds1.minX) * (bounds1.maxY - bounds1.minY);
    const bounds2Area = (bounds2.maxX - bounds2.minX) * (bounds2.maxY - bounds2.minY);
    
    // Return overlap ratio relative to the smaller bounds
    const smallerArea = Math.min(bounds1Area, bounds2Area);
    return smallerArea > 0 ? intersectArea / smallerArea : 0;
  }

  /**
   * Check if viewBounds is fully contained within subscribedBounds
   */
  private isViewContainedInSubscription(
    viewBounds: { minX: number; minY: number; maxX: number; maxY: number },
    subscribedBounds: { minX: number; minY: number; maxX: number; maxY: number }
  ): boolean {
    return viewBounds.minX >= subscribedBounds.minX &&
           viewBounds.minY >= subscribedBounds.minY &&
           viewBounds.maxX <= subscribedBounds.maxX &&
           viewBounds.maxY <= subscribedBounds.maxY;
  }

  /**
   * Expand bounds by a factor (e.g., 1.5 = 50% larger in each direction)
   */
  private expandBounds(
    bounds: { minX: number; minY: number; maxX: number; maxY: number },
    factor: number
  ): { minX: number; minY: number; maxX: number; maxY: number } {
    const width = bounds.maxX - bounds.minX;
    const height = bounds.maxY - bounds.minY;
    const expandX = width * (factor - 1) / 2;
    const expandY = height * (factor - 1) / 2;
    
    return {
      minX: bounds.minX - expandX,
      minY: bounds.minY - expandY,
      maxX: bounds.maxX + expandX,
      maxY: bounds.maxY + expandY
    };
  }

  /**
   * Update the bounding box for vehicle subscription (debounced)
   * Per geOps docs: "choosing a bounding box bigger than what the user actually sees
   * and sending a new command only when the user's view leaves this bounding box
   * will help to reduce communication load"
   */
  updateBounds(bounds: Bounds, zoom: number): void {
    // Clear existing debounce
    if (this.boundsDebounceTimeout) {
      clearTimeout(this.boundsDebounceTimeout);
    }

    // Debounce the bounds update
    this.boundsDebounceTimeout = setTimeout(() => {
      const mercatorBounds = this.boundsToMercator(bounds);
      const shrunkBounds = this.shrinkBoundsForZoom(mercatorBounds, zoom);
      const viewBounds = { ...shrunkBounds, zoom };

      if (this.isConnected) {
        // Check if we need to send a new BBOX command
        let needsUpdate = false;
        let reason = '';
        
        if (!this.currentBounds) {
          // No current bounds - need initial subscription
          needsUpdate = true;
          reason = 'initial subscription';
        } else if (Math.abs(this.currentBounds.zoom - zoom) >= 1) {
          // Zoom level changed by 1 or more - need to update for different vehicle density
          needsUpdate = true;
          reason = `zoom changed (${this.currentBounds.zoom} -> ${zoom})`;
        } else if (!this.isViewContainedInSubscription(viewBounds, this.currentBounds)) {
          // View has left the subscribed area
          needsUpdate = true;
          reason = 'view left subscribed bounds';
        }
        
        if (!needsUpdate) {
          console.debug('[GeopsRealtime] View still within subscribed bounds at same zoom, skipping BBOX update');
          return;
        }

        // Subscribe to a larger area - expand by 50% so user can pan around
        const expandedBounds = this.expandBounds(viewBounds, 1.5);
        const newBounds = { ...expandedBounds, zoom };
        
        // Handle vehicle clearing based on how much the view changed
        const hasRouteFilter = !!this.selectedRouteFilter;
        let shouldClearVehicles = false;
        
        if (this.previousBounds) {
          const overlap = this.calculateBoundsOverlap(this.previousBounds, newBounds);
          // Only clear if bounds changed dramatically (less than 30% overlap)
          if (overlap < 0.3 && !hasRouteFilter) {
            shouldClearVehicles = true;
          }
        }
        
        if (shouldClearVehicles) {
          this.vehicles.clear();
          console.log(`[GeopsRealtime] Bounds changed significantly, cleared vehicles`);
        }
        
        this.previousBounds = this.currentBounds;
        this.currentBounds = newBounds;
        this.sendBboxCommand(this.currentBounds);
        console.log(`[GeopsRealtime] BBOX updated (${reason}), zoom: ${zoom}, max vehicles: ${this.getMaxVehicles()}`);
      } else {
        // Not connected - just save the bounds for when we reconnect
        this.currentBounds = { ...viewBounds, zoom };
      }
    }, BOUNDS_UPDATE_DEBOUNCE_MS);
  }

  /**
   * Set the route filter to only show vehicles matching a specific route
   * When set, vehicles are filtered by line name and preserved across bounds changes
   */
  setRouteFilter(filter: { lineName?: string; shortName?: string } | null): void {
    this.selectedRouteFilter = filter;
    
    if (filter) {
      console.log(`[GeopsRealtime] Route filter set: lineName="${filter.lineName}", shortName="${filter.shortName}"`);
    } else {
      console.log('[GeopsRealtime] Route filter cleared');
    }
    
    // Immediately emit an update with the new filter applied
    this.emitVehicleUpdates();
  }

  /**
   * Get the current route filter
   */
  getRouteFilter(): { lineName?: string; shortName?: string } | null {
    return this.selectedRouteFilter;
  }

  /**
   * Send RESET command to clear subscriptions
   */
  reset(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send('RESET');
      this.vehicles.clear();
    }
  }

  /**
   * Check if connected
   */
  isConnectedToServer(): boolean {
    return this.isConnected;
  }

  /**
   * Get current vehicle count
   */
  getVehicleCount(): number {
    return this.vehicles.size;
  }

  /**
   * Get connection health info for debugging
   */
  getConnectionHealth(): {
    connected: boolean;
    reconnectAttempts: number;
    lastPongReceived: number;
    timeSinceLastPong: number;
    vehicleCount: number;
  } {
    return {
      connected: this.isConnected,
      reconnectAttempts: this.reconnectAttempts,
      lastPongReceived: this.lastPongReceived,
      timeSinceLastPong: this.lastPongReceived ? Date.now() - this.lastPongReceived : -1,
      vehicleCount: this.vehicles.size
    };
  }

  /**
   * Fetch detailed train information from the REST API
   * Uses the /calls endpoint to get stop sequence and schedule
   * @see https://developer.geops.io/apis/realtime
   */
  async fetchTrainDetails(trainId: string): Promise<TrainDetails | null> {
    if (!this.apiKey) {
      console.error('[GeopsRealtime] Cannot fetch train details: no API key');
      return null;
    }

    const url = `${REST_API_URL}/calls/${encodeURIComponent(trainId)}/?key=${encodeURIComponent(this.apiKey)}`;
    console.log('[GeopsRealtime] Fetching train details for:', trainId);

    try {
      const response = await fetch(url);
      
      if (!response.ok) {
        if (response.status === 404) {
          console.log('[GeopsRealtime] No call data found for train (404)');
          return null;
        }
        console.error(`[GeopsRealtime] Train details fetch failed: ${response.status}`);
        return null;
      }
      
      const data = await response.json();
      console.log('[GeopsRealtime] Train details response:', data);

      // The API returns an array with one element
      if (Array.isArray(data) && data.length > 0) {
        return data[0] as TrainDetails;
      }
      
      // Empty array means no data for this train
      console.log('[GeopsRealtime] No call data available for this train');
      return null;
    } catch (error) {
      console.error('[GeopsRealtime] Error fetching train details:', error);
      return null;
    }
  }

  /**
   * Fetch train journey geometry from the REST API
   * Uses the /journeys endpoint to get the route geometry
   * @see https://developer.geops.io/apis/realtime
   */
  async fetchTrainJourney(trainId: string): Promise<RouteGeometry | null> {
    if (!this.apiKey) {
      console.error('[GeopsRealtime] Cannot fetch train journey: no API key');
      return null;
    }

    const url = `${REST_API_URL}/journeys/${encodeURIComponent(trainId)}/?key=${encodeURIComponent(this.apiKey)}`;
    console.log('[GeopsRealtime] Fetching train journey for:', trainId);

    try {
      const response = await fetch(url);
      
      if (!response.ok) {
        if (response.status === 404) {
          console.log('[GeopsRealtime] No journey data found for train (404)');
          return null;
        }
        console.error(`[GeopsRealtime] Train journey fetch failed: ${response.status}`);
        return null;
      }
      
      const data = await response.json() as VehicleJourney;
      console.log('[GeopsRealtime] Train journey response:', data);

      // Extract coordinates from the geometry collection
      if (data.features && data.features.length > 0) {
        const feature = data.features[0];
        if (feature.geometry?.geometries?.length > 0) {
          // Combine all LineStrings into one
          const allCoords: [number, number][] = [];
          
          for (const geom of feature.geometry.geometries) {
            if (geom.type === 'LineString' && geom.coordinates) {
              // Convert Web Mercator to WGS84 [lng, lat]
              for (const coord of geom.coordinates) {
                const lng = this.mercatorXToLng(coord[0]);
                const lat = this.mercatorYToLat(coord[1]);
                allCoords.push([lng, lat]);
              }
            }
          }
          
          if (allCoords.length > 0) {
            console.log('[GeopsRealtime] Extracted', allCoords.length, 'coordinates from journey');
            return {
              type: 'LineString',
              coordinates: allCoords
            };
          }
        }
      }
      
      console.log('[GeopsRealtime] No journey geometry available');
      return null;
    } catch (error) {
      console.error('[GeopsRealtime] Error fetching train journey:', error);
      return null;
    }
  }
}

// Export singleton instance
export const geopsRealtimeService = new GeopsRealtimeService();

// Also export the class for testing
export { GeopsRealtimeService };


