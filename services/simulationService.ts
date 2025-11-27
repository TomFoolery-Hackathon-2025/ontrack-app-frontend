import { Route, Station, LiveVehicle } from '../types';

// Configuration
const MINUTES_PER_SEGMENT = 3; // Time between stations
const FREQUENCY_MINUTES = 15; // How often a vehicle starts

export const simulateVehicles = (route: Route, path: Station[]): LiveVehicle[] => {
  if (!path || path.length < 2) return [];

  const now = Date.now();
  const segmentDurationMs = MINUTES_PER_SEGMENT * 60 * 1000;
  const totalDurationMs = (path.length - 1) * segmentDurationMs;
  const frequencyMs = FREQUENCY_MINUTES * 60 * 1000;

  const vehicles: LiveVehicle[] = [];

  // Calculate how many vehicles fit on the route at once
  // We want vehicles spaced by FREQUENCY_MINUTES
  // We can base the "start time" of the first vehicle on a global clock to keep them synced
  
  // Find a "base time" (e.g., midnight)
  const baseTime = new Date().setHours(0, 0, 0, 0);
  const timeSinceBase = now - baseTime;

  // Determine the start time of the most recent vehicle that could have started
  // and go back in time to find all active vehicles
  let vehicleStartTime = Math.floor(timeSinceBase / frequencyMs) * frequencyMs;

  // We check vehicles that started up to 'totalDurationMs' ago
  // Because if they started longer ago than that, they have already finished the route
  const earliestRelevantStartTime = timeSinceBase - totalDurationMs;

  while (vehicleStartTime > earliestRelevantStartTime) {
    // Calculate progress for this vehicle
    const timeOnRoute = timeSinceBase - vehicleStartTime;
    const progress = timeOnRoute / totalDurationMs; // 0 to 1

    if (progress >= 0 && progress <= 1) {
        // Find which segment the vehicle is on
        const totalSegments = path.length - 1;
        const currentSegmentFloat = progress * totalSegments;
        const segmentIndex = Math.floor(currentSegmentFloat);
        const segmentProgress = currentSegmentFloat - segmentIndex;

        // Get stations for this segment
        const startStation = path[segmentIndex];
        const endStation = path[segmentIndex + 1];

        if (startStation && endStation) {
            // Interpolate position
            const lat = startStation.lat + (endStation.lat - startStation.lat) * segmentProgress;
            const lng = startStation.lng + (endStation.lng - startStation.lng) * segmentProgress;

            // Calculate heading (bearing)
            const y = Math.sin(endStation.lng - startStation.lng) * Math.cos(endStation.lat);
            const x = Math.cos(startStation.lat) * Math.sin(endStation.lat) -
                    Math.sin(startStation.lat) * Math.cos(endStation.lat) * Math.cos(endStation.lng - startStation.lng);
            const brng = Math.atan2(y, x) * 180 / Math.PI;
            
            vehicles.push({
                id: `veh-${route.id}-${vehicleStartTime}`,
                routeId: route.id,
                lat: lat,
                lng: lng,
                heading: (brng + 360) % 360,
                status: 'On Time'
            });
        }
    }

    // Move to the previous vehicle
    vehicleStartTime -= frequencyMs;
  }

  return vehicles;
};
