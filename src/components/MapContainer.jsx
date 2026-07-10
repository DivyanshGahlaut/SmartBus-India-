import React, { useEffect } from "react";
import { MapContainer as LeafletMap, TileLayer, Marker, Popup, Polyline, useMap } from "react-leaflet";
import L from "leaflet";

// Helper component to handle dynamic center panning
function MapRecenter({ center, zoom }) {
  const map = useMap();
  useEffect(() => {
    if (center) {
      map.setView(center, zoom || map.getZoom());
    }
  }, [center, zoom, map]);
  return null;
}

// Custom stop marker icon generator
const createStopIcon = (name, isSelected) => {
  const size = isSelected ? "w-6 h-6 border-4 border-indigo-500 scale-125" : "w-4 h-4 border-2 border-slate-300";
  const bg = isSelected ? "bg-white" : "bg-slate-800";
  
  return L.divIcon({
    className: "stop-marker-icon",
    html: `
      <div class="flex items-center justify-center">
        <div class="rounded-full shadow-lg ${size} ${bg} transition-all duration-300"></div>
      </div>
    `,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
};

// Custom passenger user marker
const createUserIcon = () => {
  return L.divIcon({
    className: "user-marker-icon",
    html: `
      <div class="relative flex items-center justify-center w-8 h-8">
        <div class="pulse-ring bg-sky-500 rounded-full"></div>
        <div class="w-4 h-4 bg-sky-500 border-2 border-white rounded-full shadow-lg relative z-10 animate-pulse"></div>
      </div>
    `,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  });
};

// Custom animated bus marker with heading rotation (Uber-style)
const createBusIcon = (heading = 0, occupancy = "empty", status = "inactive") => {
  // Determine color matching occupancy state
  let color = "bg-green-500";
  let ring = "bg-green-500";
  let border = "border-green-200";

  if (status === "inactive") {
    color = "bg-slate-500";
    ring = "bg-slate-500";
    border = "border-slate-300";
  } else {
    switch (occupancy) {
      case "seats_available":
        color = "bg-blue-500";
        ring = "bg-blue-500";
        border = "border-blue-200";
        break;
      case "standing_room_only":
        color = "bg-amber-500";
        ring = "bg-amber-500";
        border = "border-amber-200";
        break;
      case "full":
        color = "bg-red-500";
        ring = "bg-red-500";
        border = "border-red-200";
        break;
    }
  }

  // Heading rotation (pointing north is 0 degrees)
  // Inside the marker:
  // - A central circle with a bus icon
  // - An absolute outer pointer arrow rotating to heading
  return L.divIcon({
    className: "bus-marker-icon",
    html: `
      <div class="relative flex items-center justify-center w-12 h-12">
        <!-- Pulse ring if active -->
        ${status === "active" ? `<div class="pulse-ring absolute ${ring} rounded-full"></div>` : ""}
        
        <!-- Rotating Pointer Arrow -->
        <div class="absolute w-full h-full flex items-start justify-center" style="transform: rotate(${heading}deg); transition: transform 0.3s ease-out;">
          <div class="w-0 h-0 border-l-4 border-r-4 border-b-8 border-l-transparent border-r-transparent border-b-sky-400 -mt-1 drop-shadow-md"></div>
        </div>
        
        <!-- Stationary Bus Icon -->
        <div class="relative w-8 h-8 rounded-full border-2 ${border} ${color} flex items-center justify-center shadow-lg text-white z-10 transition-colors duration-300">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <rect x="4" y="6" width="16" height="10" rx="2" />
            <path d="M12 6V4M8 6V4M16 6V4M19 16v2a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-2" />
            <circle cx="8" cy="16" r="1.5" />
            <circle cx="16" cy="16" r="1.5" />
          </svg>
        </div>
      </div>
    `,
    iconSize: [48, 48],
    iconAnchor: [24, 24],
  });
};

export default function CustomMapContainer({
  route,
  bus,
  userLocation,
  selectedStop,
  center,
  zoom = 13,
  roadGeometry,
}) {
  // Determine standard default center if not passed
  // Agra defaults: [27.18, 78.01], Bengaluru defaults: [12.96, 77.63]
  const defaultCenter = route?.stops?.[0]
    ? [route.stops[0].lat, route.stops[0].lng]
    : [27.18, 78.01];

  const mapCenter = center ? [center.lat, center.lng] : defaultCenter;

  // Extract stops list
  const stops = route?.stops || [];
  const routeCoords = stops.map((s) => [s.lat, s.lng]);
  
  // Use roadGeometry if provided, otherwise fallback to straight stop-to-stop lines
  const polylineCoords = roadGeometry && roadGeometry.length > 0
    ? roadGeometry.map((c) => [c.lat, c.lng])
    : routeCoords;

  return (
    <LeafletMap
      center={mapCenter}
      zoom={zoom}
      scrollWheelZoom={true}
      className="dark-tiles rounded-xl overflow-hidden shadow-inner border border-slate-800"
    >
      {/* Premium Dark Mode Map Layer */}
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
        url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
      />

      {/* Recenter Map dynamically */}
      <MapRecenter center={center ? [center.lat, center.lng] : null} zoom={zoom} />

      {/* Draw route polyline */}
      {polylineCoords.length > 1 && (
        <Polyline
          positions={polylineCoords}
          color={route.color || "#4f46e5"}
          weight={4}
          opacity={0.8}
        />
      )}

      {/* Render Stops */}
      {stops.map((stop) => {
        const isSelected = selectedStop?.id === stop.id;
        return (
          <Marker
            key={stop.id}
            position={[stop.lat, stop.lng]}
            icon={createStopIcon(stop.name, isSelected)}
          >
            <Popup>
              <div className="text-slate-100 text-xs font-semibold p-1">
                <p className="text-brand-400 font-bold uppercase tracking-wider text-[10px]">Bus Stop</p>
                <p className="text-sm">{stop.name}</p>
                <p className="text-slate-400 font-normal mt-1">Coordinates: {stop.lat.toFixed(4)}, {stop.lng.toFixed(4)}</p>
              </div>
            </Popup>
          </Marker>
        );
      })}

      {/* Render Active Bus */}
      {bus && bus.lat && bus.lng && (
        <Marker
          position={[bus.lat, bus.lng]}
          icon={createBusIcon(bus.heading, bus.occupancy, bus.status)}
        >
          <Popup>
            <div className="text-slate-100 text-xs font-semibold p-1">
              <div className="flex items-center justify-between gap-4 mb-2">
                <span className="bg-brand-500/20 text-brand-300 border border-brand-500/30 px-2 py-0.5 rounded text-[10px] uppercase font-bold">
                  {route?.number || "Route"}
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold ${
                    bus.status === "active"
                      ? "bg-green-500/20 text-green-400 border border-green-500/30"
                      : "bg-slate-500/20 text-slate-400 border border-slate-500/30"
                  }`}
                >
                  {bus.status}
                </span>
              </div>
              <p className="text-sm text-slate-100 mb-1">
                Vehicle: <span className="font-bold">{bus.busNumber || "N/A"}</span>
              </p>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 mt-2 pt-2 border-t border-slate-800 text-slate-300 font-normal">
                <p>Speed: <span className="font-semibold text-white">{Math.round(bus.speed)} km/h</span></p>
                <p>Heading: <span className="font-semibold text-white">{Math.round(bus.heading)}°</span></p>
                <p className="col-span-2">
                  Occupancy:{" "}
                  <span
                    className={`font-semibold capitalize ${
                      bus.occupancy === "empty"
                        ? "text-green-400"
                        : bus.occupancy === "seats_available"
                        ? "text-blue-400"
                        : bus.occupancy === "standing_room_only"
                        ? "text-amber-400"
                        : "text-red-400"
                    }`}
                  >
                    {bus.occupancy?.replace(/_/g, " ")}
                  </span>
                </p>
              </div>
            </div>
          </Popup>
        </Marker>
      )}

      {/* Render User GPS Location */}
      {userLocation && userLocation.lat && userLocation.lng && (
        <Marker position={[userLocation.lat, userLocation.lng]} icon={createUserIcon()}>
          <Popup>
            <div className="text-slate-100 text-xs font-semibold p-1">
              <p className="text-sky-400 font-bold uppercase tracking-wider text-[10px]">Your Location</p>
              <p className="text-sm">You are here</p>
            </div>
          </Popup>
        </Marker>
      )}
    </LeafletMap>
  );
}
