// Calculate distance in meters using Haversine formula
export function getDistance(lat1, lon1, lat2, lon2) {
  const R = 6371e3; // Earth radius in meters
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c; // in meters
}

// Calculate bearing/heading in degrees (0 to 360) from point 1 to point 2
export function getHeading(lat1, lon1, lat2, lon2) {
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const lat1Rad = (lat1 * Math.PI) / 180;
  const lat2Rad = (lat2 * Math.PI) / 180;

  const y = Math.sin(dLon) * Math.cos(lat2Rad);
  const x =
    Math.cos(lat1Rad) * Math.sin(lat2Rad) -
    Math.sin(lat1Rad) * Math.cos(lat2Rad) * Math.cos(dLon);

  const brng = Math.atan2(y, x);
  return (((brng * 180) / Math.PI + 360) % 360);
}

// Find nearest stop from a given coordinate
export function getNearestStop(lat, lng, stops) {
  if (!stops || stops.length === 0) return null;

  let nearest = null;
  let minDistance = Infinity;

  stops.forEach((stop) => {
    const dist = getDistance(lat, lng, stop.lat, stop.lng);
    if (dist < minDistance) {
      minDistance = dist;
      nearest = stop;
    }
  });

  return { stop: nearest, distance: minDistance }; // distance in meters
}

// Calculate ETA in minutes based on distance and speed (km/h)
export function calculateETA(distanceMeters, speedKmH) {
  const operationalSpeed = speedKmH > 2 ? speedKmH : 15;
  const speedMPS = (operationalSpeed * 1000) / 3600; // convert to m/s
  const seconds = distanceMeters / speedMPS;
  return Math.ceil(seconds / 60); // round up to nearest minute
}

// Interpolate positions along stops to simulate smooth route movement
export function interpolateRoute(stops, fraction) {
  if (!stops || stops.length === 0) return null;
  if (stops.length === 1) return { lat: stops[0].lat, lng: stops[0].lng, nextStopIndex: 0 };

  const t = Math.max(0, Math.min(1, fraction));
  const totalSegments = stops.length - 1;
  const scaledT = t * totalSegments;
  const segmentIndex = Math.min(Math.floor(scaledT), totalSegments - 1);
  const segmentFraction = scaledT - segmentIndex;

  const startStop = stops[segmentIndex];
  const endStop = stops[segmentIndex + 1];

  const lat = startStop.lat + (endStop.lat - startStop.lat) * segmentFraction;
  const lng = startStop.lng + (endStop.lng - startStop.lng) * segmentFraction;

  return {
    lat,
    lng,
    prevStopIndex: segmentIndex,
    nextStopIndex: segmentIndex + 1
  };
}

/* ==========================================
   PHASE 3: GPS SMOOTHING & OSRM ROAD ROUTING
   ========================================== */

/**
 * Filter out outliers (impossible speed > 100 km/h) and perform
 * a simple moving average (SMA) on the buffered GPS readings.
 */
export function smoothCoordinates(readings, previousSmoothed = null) {
  if (!readings || readings.length === 0) return null;
  if (readings.length === 1) return { lat: readings[0].lat, lng: readings[0].lng };

  let validReadings = [...readings];

  if (previousSmoothed) {
    const latestRaw = readings[readings.length - 1];
    const distanceMeters = getDistance(
      previousSmoothed.lat,
      previousSmoothed.lng,
      latestRaw.lat,
      latestRaw.lng
    );
    const timeDeltaSeconds = (latestRaw.timestamp - previousSmoothed.timestamp) / 1000;

    if (timeDeltaSeconds > 0.5) {
      const speedMPS = distanceMeters / timeDeltaSeconds;
      const speedKmH = speedMPS * 3.6;

      if (speedKmH > 100) {
        console.warn(`⚠️ GPS Outlier Rejected: Jump of ${Math.round(distanceMeters)}m implying speed of ${Math.round(speedKmH)} km/h.`);
        validReadings = readings.slice(0, readings.length - 1);
        if (validReadings.length === 0) {
          return { lat: previousSmoothed.lat, lng: previousSmoothed.lng };
        }
      }
    }
  }

  const sumLat = validReadings.reduce((sum, r) => sum + r.lat, 0);
  const sumLng = validReadings.reduce((sum, r) => sum + r.lng, 0);
  
  return {
    lat: sumLat / validReadings.length,
    lng: sumLng / validReadings.length
  };
}

/**
 * Asynchronously fetch routing distance (meters) and travel duration (seconds)
 * along actual road networks using the free public OSRM Driving routing API.
 */
export async function fetchRoadDistanceAndETA(lat1, lng1, lat2, lng2) {
  const url = `https://router.project-osrm.org/route/v1/driving/${lng1},${lat1};${lng2},${lat2}?overview=false`;
  
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error("OSRM API response error");
    
    const data = await response.json();
    if (data.code !== "Ok" || !data.routes || data.routes.length === 0) {
      throw new Error("No OSRM routes found");
    }

    const route = data.routes[0];
    return {
      distance: route.distance, // in meters
      duration: Math.ceil(route.duration / 60), // convert seconds to minutes
      isFallback: false
    };
  } catch (error) {
    console.warn("⚠️ OSRM API failed, falling back to Haversine calculation:", error.message);
    const lineDistance = getDistance(lat1, lng1, lat2, lng2);
    const fallbackETA = calculateETA(lineDistance, 20); 
    return {
      distance: lineDistance,
      duration: fallbackETA,
      isFallback: true
    };
  }
}

/* ==========================================
   PHASE 3.5: OSRM ROAD GEOMETRY & GPS SNAPPING
   ========================================== */

/**
 * Fetch detailed street-by-street path coordinates (lat/lng) between a sequence of stops.
 * @param {Array} stops - Array of stop objects containing { lat, lng }
 * @returns {Promise<Array>} Array of { lat, lng } coordinates tracing the roads
 */
export async function fetchRouteRoadGeometry(stops) {
  if (!stops || stops.length < 2) return [];

  // Build coordinate query parameter for OSRM: "lng1,lat1;lng2,lat2;..."
  const coordinates = stops.map(s => `${s.lng},${s.lat}`).join(";");
  const url = `https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson`;

  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error("OSRM route geometry fetch failed");
    
    const data = await response.json();
    if (data.code !== "Ok" || !data.routes || data.routes.length === 0) {
      throw new Error("No geometry routes resolved");
    }

    const geojsonCoords = data.routes[0].geometry.coordinates; // Array of [lng, lat]
    return geojsonCoords.map(c => ({ lat: c[1], lng: c[0] }));
  } catch (error) {
    console.warn("⚠️ Failed to load street geometry from OSRM. Falling back to straight lines:", error.message);
    // Fallback: draw straight lines between stops
    return stops.map(s => ({ lat: s.lat, lng: s.lng }));
  }
}

/**
 * Snaps a GPS point onto the closest point on a polyline.
 * @param {number} lat - Raw/Smoothed GPS Latitude
 * @param {number} lng - Raw/Smoothed GPS Longitude
 * @param {Array} polylineCoords - Array of { lat, lng } tracing the route path
 * @returns {Object} Snapped coordinate: { lat, lng, snapped: boolean }
 */
export function snapToPolyline(lat, lng, polylineCoords) {
  if (!polylineCoords || polylineCoords.length === 0) {
    return { lat, lng, snapped: false };
  }
  if (polylineCoords.length === 1) {
    return { lat: polylineCoords[0].lat, lng: polylineCoords[0].lng, snapped: true };
  }

  let minDistance = Infinity;
  let snappedLat = lat;
  let snappedLng = lng;

  // Loop through all segmented lines of the polyline
  for (let i = 0; i < polylineCoords.length - 1; i++) {
    const A = polylineCoords[i];
    const B = polylineCoords[i + 1];

    // Vector AB
    const abLat = B.lat - A.lat;
    const abLng = B.lng - A.lng;

    // Vector AP
    const apLat = lat - A.lat;
    const apLng = lng - A.lng;

    // Calculate projection factor t (clamped to [0, 1] segment range)
    const abLenSq = abLat * abLat + abLng * abLng;
    let t = 0;
    if (abLenSq > 0) {
      t = (apLat * abLat + apLng * abLng) / abLenSq;
      t = Math.max(0, Math.min(1, t)); // Clamp to segment
    }

    // Projected point coordinate
    const projLat = A.lat + t * abLat;
    const projLng = A.lng + t * abLng;

    // Check distance from target P to projected point on segment
    // Using simple Euclidean approximation for micro-scale comparisons (faster and fits local grid)
    const distanceSq = (lat - projLat) * (lat - projLat) + (lng - projLng) * (lng - projLng);

    if (distanceSq < minDistance) {
      minDistance = distanceSq;
      snappedLat = projLat;
      snappedLng = projLng;
    }
  }

  // Double check snapping distance. If the user walks more than 200 meters off-route, 
  // do not snap the coordinate (they might have taken a major detour)
  const snapDistMeters = getDistance(lat, lng, snappedLat, snappedLng);
  if (snapDistMeters > 200) {
    return { lat, lng, snapped: false };
  }

  return { lat: snappedLat, lng: snappedLng, snapped: true };
}

/**
 * Classify raw GPS accuracy in meters into descriptive labels, percentage scores, and colors.
 * @param {number} meters - GPS accuracy in meters
 * @returns {Object} { label, percent, color }
 */
export function classifyAccuracy(meters) {
  if (meters === null || meters === undefined || isNaN(meters) || meters <= 0) {
    return { label: "Unknown", percent: 0, color: "slate" };
  }
  if (meters <= 15) {
    return { label: "Excellent", percent: 95, color: "emerald" };
  }
  if (meters <= 30) {
    return { label: "Good", percent: 80, color: "sky" };
  }
  if (meters <= 60) {
    return { label: "Fair", percent: 60, color: "amber" };
  }
  return { label: "Poor", percent: 30, color: "rose" };
}

