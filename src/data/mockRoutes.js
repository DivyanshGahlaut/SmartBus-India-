// Pre-configured bus routes with coordinates and stops
export const BUS_ROUTES = {
  "route_33a": {
    id: "route_33a",
    number: "33A",
    name: "Dyal Bagh to Agra Cantt",
    description: "Agra Transit Service (Heritage Line)",
    color: "#4f46e5", // Indigo
    stops: [
      { id: "33a_s1", name: "Dyal Bagh (Pooja Clinic)", lat: 27.2274, lng: 78.0125 },
      { id: "33a_s2", name: "Dayalbagh Educational Inst (DEI)", lat: 27.2198, lng: 78.0145 },
      { id: "33a_s3", name: "Bhagwan Talkies Crossing", lat: 27.2062, lng: 78.0076 },
      { id: "33a_s4", name: "Sanjay Place Finance Hub", lat: 27.1983, lng: 78.0094 },
      { id: "33a_s5", name: "Agra Fort Ticket Gate", lat: 27.1795, lng: 78.0211 },
      { id: "33a_s6", name: "Agra Cantt Railway Station", lat: 27.1587, lng: 77.9942 }
    ]
  },
  "route_102": {
    id: "route_102",
    number: "102",
    name: "Majestic to Bellandur (EcoSpace)",
    description: "Bengaluru IT Corridor Express",
    color: "#059669", // Emerald
    stops: [
      { id: "102_s1", name: "Majestic (KSR Station)", lat: 12.9784, lng: 77.5694 },
      { id: "102_s2", name: "Corporation Circle", lat: 12.9644, lng: 77.5898 },
      { id: "102_s3", name: "Domlur Flyover Bus Stop", lat: 12.9616, lng: 77.6385 },
      { id: "102_s4", name: "Indiranagar Metro Station", lat: 12.9783, lng: 77.6408 },
      { id: "102_s5", name: "HAL Museum Road", lat: 12.9546, lng: 77.6727 },
      { id: "102_s6", name: "Bellandur EcoSpace Main Gate", lat: 12.9279, lng: 77.6811 }
    ]
  }
};

// Popular landmarks for Indian autocomplete landmark search
export const LANDMARKS = [
  // Agra Landmarks
  { name: "Dyal Bagh Temple", lat: 27.2291, lng: 78.0118, routeId: "route_33a", city: "Agra" },
  { name: "Radhasoami Satsang Hall", lat: 27.2285, lng: 78.0130, routeId: "route_33a", city: "Agra" },
  { name: "DEI Central Library", lat: 27.2185, lng: 78.0150, routeId: "route_33a", city: "Agra" },
  { name: "DEI Science Faculty", lat: 27.2205, lng: 78.0140, routeId: "route_33a", city: "Agra" },
  { name: "Bhagwan Talkies Cinema", lat: 27.2065, lng: 78.0068, routeId: "route_33a", city: "Agra" },
  { name: "Sanjay Place SBI Branch", lat: 27.1990, lng: 78.0090, routeId: "route_33a", city: "Agra" },
  { name: "Agra Fort Entry", lat: 27.1788, lng: 78.0218, routeId: "route_33a", city: "Agra" },
  { name: "Agra Cantt Platform 1", lat: 27.1582, lng: 77.9938, routeId: "route_33a", city: "Agra" },
  { name: "Sadhar Bazar Market", lat: 27.1620, lng: 78.0020, routeId: "route_33a", city: "Agra" },

  // Bengaluru Landmarks
  { name: "KSR Bengaluru Station Gate", lat: 12.9780, lng: 77.5685, routeId: "route_102", city: "Bengaluru" },
  { name: "Kempegowda Bus Station", lat: 12.9790, lng: 77.5700, routeId: "route_102", city: "Bengaluru" },
  { name: "Hudson Memorial Church", lat: 12.9640, lng: 77.5880, routeId: "route_102", city: "Bengaluru" },
  { name: "Domlur Tech Park (EGL)", lat: 12.9590, lng: 77.6410, routeId: "route_102", city: "Bengaluru" },
  { name: "Toit Brewpub Indiranagar", lat: 12.9791, lng: 77.6402, routeId: "route_102", city: "Bengaluru" },
  { name: "HAL Aerospace Museum", lat: 12.9548, lng: 77.6738, routeId: "route_102", city: "Bengaluru" },
  { name: "Intel Bellandur Campus", lat: 12.9285, lng: 77.6795, routeId: "route_102", city: "Bengaluru" },
  { name: "EcoSpace Block 3B", lat: 12.9270, lng: 77.6820, routeId: "route_102", city: "Bengaluru" }
];
