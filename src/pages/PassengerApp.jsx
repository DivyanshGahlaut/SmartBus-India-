import React, { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Compass, Search, MapPin, Bus, Clock, Footprints, AlertCircle, Heart, Star, Lock } from "lucide-react";
import { BUS_ROUTES, LANDMARKS } from "../data/mockRoutes";
import { 
  subscribeToAllBuses, 
  subscribeToPassengerAuth, 
  loginPassenger, 
  logoutPassenger, 
  registerPassenger, 
  saveUserProfile, 
  subscribeToUserProfile 
} from "../firebase";
import { getDistance, getNearestStop, calculateETA, fetchRoadDistanceAndETA, fetchRouteRoadGeometry, classifyAccuracy } from "../utils/geo";
import CustomMapContainer from "../components/MapContainer";

export default function PassengerApp() {
  // Passenger Auth & Profiles States
  const [passengerUser, setPassengerUser] = useState(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState("login"); // login vs register
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [showImportPrompt, setShowImportPrompt] = useState(false);

  const [selectedRouteId, setSelectedRouteId] = useState("route_33a");
  const [buses, setBuses] = useState({});
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [userLocation, setUserLocation] = useState(null); // {lat, lng, name}
  const [nearestStop, setNearestStop] = useState(null); // {stop, distance}
  const [walkingTime, setWalkingTime] = useState(0); // in minutes
  const [eta, setEta] = useState(null); // in minutes
  const [savedProfiles, setSavedProfiles] = useState([]);

  // Subscribe to Passenger authentication changes
  useEffect(() => {
    const unsubscribe = subscribeToPassengerAuth((user) => {
      setPassengerUser(user);
    });
    return () => unsubscribe();
  }, []);

  // Synchronize passenger profiles (Firebase database if logged in, local storage if guest)
  useEffect(() => {
    if (passengerUser) {
      const unsubscribe = subscribeToUserProfile(passengerUser.uid, (cloudProfiles) => {
        if (cloudProfiles) {
          setSavedProfiles(cloudProfiles);
        } else {
          // If cloud data is empty, check if we have local bookmarks to import
          const local = JSON.parse(localStorage.getItem("smartbus_saved_profiles") || "[]");
          if (local.length > 0) {
            setShowImportPrompt(true);
          }
        }
      });
      return () => unsubscribe();
    } else {
      // Guest fallback
      setSavedProfiles(JSON.parse(localStorage.getItem("smartbus_saved_profiles") || "[]"));
    }
  }, [passengerUser]);

  const handleSaveProfiles = async (newProfiles) => {
    setSavedProfiles(newProfiles);
    if (passengerUser) {
      await saveUserProfile(passengerUser.uid, newProfiles);
    } else {
      localStorage.setItem("smartbus_saved_profiles", JSON.stringify(newProfiles));
    }
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError("");
    if (!authEmail.trim() || !authPassword.trim()) {
      setAuthError("Email and password are required.");
      return;
    }

    setAuthLoading(true);
    try {
      if (authMode === "login") {
        await loginPassenger(authEmail.trim(), authPassword.trim());
      } else {
        await registerPassenger(authEmail.trim(), authPassword.trim());
      }
      setShowAuthModal(false);
    } catch (err) {
      setAuthError(err.message || "Failed to authenticate.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleImportProfiles = async () => {
    setShowImportPrompt(false);
    const local = JSON.parse(localStorage.getItem("smartbus_saved_profiles") || "[]");
    if (local.length > 0 && passengerUser) {
      await saveUserProfile(passengerUser.uid, local);
      setSavedProfiles(local);
      localStorage.removeItem("smartbus_saved_profiles");
    }
  };

  const activeRoute = BUS_ROUTES[selectedRouteId];
  const activeBus = Object.values(buses).find(b => b.routeId === selectedRouteId);

  const [roadGeometry, setRoadGeometry] = useState([]);

  const lastQueryTimeRef = useRef(0);
  const lastQueryCoordRef = useRef(null);

  // Fetch street-level geometry for the selected route
  useEffect(() => {
    if (activeRoute) {
      fetchRouteRoadGeometry(activeRoute.stops).then((coords) => {
        setRoadGeometry(coords);
      }).catch((err) => {
        console.warn("Failed to load road geometry:", err);
        setRoadGeometry([]);
      });
    }
  }, [selectedRouteId]);

  // Subscribe to live bus coordinates
  useEffect(() => {
    const unsubscribe = subscribeToAllBuses((allBuses) => {
      setBuses(allBuses || {});
    });
    return () => unsubscribe();
  }, []);

  // Handle autocomplete landmark search
  useEffect(() => {
    if (searchQuery.trim().length > 1) {
      const query = searchQuery.toLowerCase();
      const filtered = LANDMARKS.filter(landmark => 
        landmark.name.toLowerCase().includes(query) ||
        landmark.city.toLowerCase().includes(query)
      );
      setSearchResults(filtered);
    } else {
      setSearchResults([]);
    }
  }, [searchQuery]);

  // Recalculate nearest stop and walking ETA when user location or route changes
  useEffect(() => {
    if (userLocation && activeRoute) {
      const matched = getNearestStop(userLocation.lat, userLocation.lng, activeRoute.stops);
      setNearestStop(matched);

      if (matched) {
        // Average walking speed = 1.4 m/s (approx 5 km/h)
        const walkingMins = Math.ceil(matched.distance / (1.4 * 60));
        setWalkingTime(walkingMins);
      }
    } else {
      setNearestStop(null);
      setWalkingTime(0);
    }
  }, [userLocation, selectedRouteId]);

  // Calculate live ETA of the bus to the user's nearest stop (OSRM + Throttling)
  useEffect(() => {
    if (activeBus && activeBus.status === "active" && nearestStop?.stop) {
      const busLat = activeBus.lat;
      const busLng = activeBus.lng;
      const stopLat = nearestStop.stop.lat;
      const stopLng = nearestStop.stop.lng;

      const stopIndex = activeRoute.stops.findIndex(s => s.id === nearestStop.stop.id);
      
      let closestStopToBusIndex = 0;
      let minDistanceToBus = Infinity;
      activeRoute.stops.forEach((s, idx) => {
        const d = getDistance(busLat, busLng, s.lat, s.lng);
        if (d < minDistanceToBus) {
          minDistanceToBus = d;
          closestStopToBusIndex = idx;
        }
      });

      if (closestStopToBusIndex > stopIndex) {
        setEta("passed");
        return;
      }

      const now = Date.now();
      const timeSinceLastQuery = now - lastQueryTimeRef.current;
      const distMoved = lastQueryCoordRef.current 
        ? getDistance(busLat, busLng, lastQueryCoordRef.current.lat, lastQueryCoordRef.current.lng)
        : Infinity;

      // Query OSRM if:
      // 1. It's the first query
      // 2. The bus has moved more than 50 meters AND at least 8 seconds have passed
      // 3. Or if a long time has elapsed (e.g. 30 seconds) to ensure fresh updates
      if (!lastQueryCoordRef.current || (distMoved > 50 && timeSinceLastQuery > 8000) || timeSinceLastQuery > 30000) {
        lastQueryTimeRef.current = now;
        lastQueryCoordRef.current = { lat: busLat, lng: busLng };

        fetchRoadDistanceAndETA(busLat, busLng, stopLat, stopLng)
          .then((res) => {
            setEta(res.duration);
            console.log(`🛣️ OSRM Route Fetched: Road Distance = ${Math.round(res.distance)}m, Duration = ${res.duration} mins. (Fallback: ${res.isFallback})`);
          })
          .catch((err) => {
            console.warn("OSRM routing failed: ", err);
          });
      }
    } else {
      setEta(null);
      lastQueryTimeRef.current = 0;
      lastQueryCoordRef.current = null;
    }
  }, [activeBus, nearestStop, selectedRouteId]);

  // Select a landmark from autocomplete suggestions
  const handleSelectLandmark = (landmark) => {
    setUserLocation({
      lat: landmark.lat,
      lng: landmark.lng,
      name: landmark.name
    });
    setSearchQuery(landmark.name);
    setSearchResults([]);
    setSelectedRouteId(landmark.routeId);
  };

  // Toggle Commute profile bookmarking
  const handleSaveProfile = () => {
    if (!userLocation) return;
    
    const exists = savedProfiles.some(p => p.name === userLocation.name);
    let updated;
    if (exists) {
      updated = savedProfiles.filter(p => p.name !== userLocation.name);
    } else {
      updated = [...savedProfiles, {
        name: userLocation.name,
        lat: userLocation.lat,
        lng: userLocation.lng,
        routeId: selectedRouteId
      }];
    }
    handleSaveProfiles(updated);
  };

  // Walking Recommendations logic
  const getRecommendation = () => {
    if (!userLocation || !nearestStop) return null;
    if (!activeBus || activeBus.status !== "active") {
      return {
        text: "Bus is currently inactive. Set route in Driver App to start tracking.",
        type: "inactive",
        color: "text-slate-400 border-slate-800 bg-slate-900/40"
      };
    }
    if (eta === "passed") {
      return {
        text: "The bus has already passed your nearest stop. Wait for the next vehicle.",
        type: "passed",
        color: "text-red-400 border-red-500/20 bg-red-500/5 animate-pulse"
      };
    }
    if (eta === null) return null;

    const diff = eta - walkingTime;

    if (diff > 5) {
      return {
        text: `You have plenty of time. You can leave home in about ${diff - 2} minutes.`,
        type: "safe",
        color: "text-green-400 border-green-500/20 bg-green-500/5"
      };
    } else if (diff >= 0 && diff <= 5) {
      return {
        text: `Leave now! You will reach the stop in ${walkingTime} min, and the bus arrives in ${eta} min.`,
        type: "now",
        color: "text-amber-400 border-amber-500/20 bg-amber-500/5 animate-pulse"
      };
    } else {
      return {
        text: `The bus is arriving in ${eta} min, but walking takes ${walkingTime} min. You might miss it!`,
        type: "late",
        color: "text-red-400 border-red-500/20 bg-red-500/5"
      };
    }
  };

  const rec = getRecommendation();

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col font-sans selection:bg-brand-500">
      
      {/* Top Header */}
      <header className="px-4 py-3 bg-slate-900 border-b border-slate-800 flex items-center gap-3">
        <Link to="/" className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-base font-bold text-white font-display">Commuter Assistant</h1>
          <p className="text-[10px] text-slate-400 font-semibold tracking-wide flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-sky-400" />
            SmartBus India Real-Time Feed
          </p>
        </div>
      </header>

      {/* Main Layout */}
      <div className="flex-grow flex flex-col lg:flex-row overflow-hidden">
        
        {/* Left Control and Status Panel */}
        <main className="w-full lg:w-[420px] bg-slate-900/30 border-r border-slate-900 p-4 flex flex-col gap-5 overflow-y-auto max-h-[55vh] lg:max-h-none shrink-0">
          
          {/* Indian Landmark Search Bar */}
          <div className="relative">
            <div className="relative">
              <Search className="absolute left-3.5 top-3.5 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Enter landmark (e.g. Dyal Bagh, EcoSpace...)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 focus:border-brand-500 focus:outline-none rounded-2xl pl-10 pr-4 py-3 text-sm text-white font-medium shadow-sm transition-all"
              />
            </div>
            
            {/* Autocomplete Suggestions */}
            {searchResults.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-2 bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden z-[1000] divide-y divide-slate-800/40">
                {searchResults.map((landmark, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleSelectLandmark(landmark)}
                    className="w-full text-left px-4 py-3 text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-850 flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <MapPin className="w-4 h-4 text-sky-400 shrink-0" />
                    <div>
                      <p className="font-bold">{landmark.name}</p>
                      <p className="text-[10px] text-slate-500 font-medium">{landmark.city} • Active Route: {BUS_ROUTES[landmark.routeId]?.number}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Commuter Profiles Cloud Sync Banner */}
          {!passengerUser ? (
            <div className="p-3.5 rounded-xl bg-sky-950/20 border border-sky-900/30 flex items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-bold text-sky-400 flex items-center gap-1">
                  <Lock className="w-3 h-3" /> Sync Bookmarks
                </h4>
                <p className="text-[10px] text-slate-450 mt-0.5 font-medium">Sign in to save Home/Work profiles to the cloud.</p>
              </div>
              <button
                onClick={() => {
                  setAuthError("");
                  setAuthMode("login");
                  setAuthEmail("");
                  setAuthPassword("");
                  setShowAuthModal(true);
                }}
                className="bg-sky-650 hover:bg-sky-550 text-[10px] font-bold text-white px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors shrink-0"
              >
                Sign In
              </button>
            </div>
          ) : (
            <div className="p-2.5 rounded-xl bg-slate-900/40 border border-slate-800 flex items-center justify-between text-[10px] text-slate-450 gap-2">
              <span className="flex items-center gap-1 font-semibold truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
                Bookmarks Synced: <strong className="text-slate-350 truncate">{passengerUser.email}</strong>
              </span>
              <button
                onClick={async () => {
                  if (confirm("Sign out of your commute profile? Bookmarks will revert to local storage.")) {
                    await logoutPassenger();
                  }
                }}
                className="text-slate-500 hover:text-red-400 transition-colors cursor-pointer shrink-0 font-bold"
              >
                Sign Out
              </button>
            </div>
          )}

          {/* Saved Profiles (Quick Access) */}
          {savedProfiles.length > 0 && (
            <div className="flex flex-wrap gap-2 items-center">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Bookmarked:</span>
              {savedProfiles.map((p, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setUserLocation({ lat: p.lat, lng: p.lng, name: p.name });
                    setSelectedRouteId(p.routeId);
                    setSearchQuery(p.name);
                  }}
                  className="bg-slate-900 hover:bg-slate-850 border border-slate-800 rounded-full px-3 py-1.5 text-xs text-slate-300 font-bold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Heart className="w-3.5 h-3.5 text-rose-500 fill-current" />
                  {p.name.split(" ")[0]}
                </button>
              ))}
            </div>
          )}

          {/* Route Selector & Bus Availability */}
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
            <label className="text-xs text-slate-400 font-bold block mb-1.5 uppercase tracking-wider">Bus Route</label>
            <select
              value={selectedRouteId}
              onChange={(e) => setSelectedRouteId(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm font-semibold text-white focus:outline-none focus:border-brand-500 cursor-pointer"
            >
              {Object.values(BUS_ROUTES).map(r => (
                <option key={r.id} value={r.id}>Route {r.number} - {r.name}</option>
              ))}
            </select>
          </div>

          {/* Live Bus Tracking Info */}
          {userLocation ? (
            <div className="flex flex-col gap-4">
              
              {/* Location Card */}
              <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex justify-between items-start">
                <div>
                  <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-sky-400" />
                    Commute Location
                  </h3>
                  <p className="text-sm font-bold text-white leading-snug">{userLocation.name}</p>
                  
                  {nearestStop && (
                    <div className="mt-3.5 text-xs font-semibold text-slate-400">
                      Nearest Stop: <span className="text-white">{nearestStop.stop.name}</span>
                      <p className="text-[10px] text-slate-500 mt-0.5">({Math.round(nearestStop.distance)} meters away)</p>
                    </div>
                  )}
                </div>

                <button
                  onClick={handleSaveProfile}
                  className="p-2 rounded-xl border border-slate-800 hover:bg-slate-800 text-slate-400 hover:text-rose-500 transition-all cursor-pointer"
                >
                  <Heart className={`w-4 h-4 ${savedProfiles.some(p => p.name === userLocation.name) ? 'text-rose-500 fill-current' : ''}`} />
                </button>
              </div>

              {/* Leave-Home Recommendation Banner */}
              {rec && (
                <div className={`p-4 rounded-2xl border ${rec.color} flex gap-3 shadow-md`}>
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider">Transit Advisory</h4>
                    <p className="text-xs leading-relaxed mt-1 font-semibold">{rec.text}</p>
                  </div>
                </div>
              )}

              {/* Transit Times Grid */}
              <div className="grid grid-cols-2 gap-4">
                {/* Walking Estimate Card */}
                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-400 flex items-center justify-center shrink-0">
                    <Footprints className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-slate-500 uppercase">Walking Time</p>
                    <p className="text-base font-extrabold text-white">{walkingTime} <span className="text-xs font-normal text-slate-400">mins</span></p>
                  </div>
                </div>

                {/* Bus Arrival Card */}
                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-slate-500 uppercase">Bus Arrival ETA</p>
                    <p className="text-base font-extrabold text-white">
                      {eta === "passed" ? (
                        <span className="text-rose-500 text-sm font-extrabold">Passed</span>
                      ) : eta !== null ? (
                        `${eta} mins`
                      ) : (
                        <span className="text-slate-500 text-xs font-semibold">Offline</span>
                      )}
                    </p>
                  </div>
                </div>
              </div>

              {/* Bus Details Overlay */}
              {activeBus && activeBus.status === "active" && (
                <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800">
                  <div className="flex justify-between items-center mb-4">
                    <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                      <Bus className="w-3.5 h-3.5 text-brand-400" />
                      Live Bus Status
                    </h4>
                    <span className="bg-brand-500/20 text-brand-300 border border-brand-500/30 px-2 py-0.5 rounded text-[10px] font-bold">
                      {activeBus.busNumber}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-4 text-xs font-semibold">
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <p className="text-slate-500 text-[10px] uppercase font-bold">Speed</p>
                      <p className="text-sm font-extrabold text-white mt-0.5">{Math.round(activeBus.speed)} km/h</p>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <p className="text-slate-500 text-[10px] uppercase font-bold">Occupancy</p>
                      <p className={`text-sm font-extrabold mt-0.5 capitalize ${
                        activeBus.occupancy === "empty"
                          ? "text-green-400"
                          : activeBus.occupancy === "seats_available"
                          ? "text-blue-400"
                          : activeBus.occupancy === "standing_room_only"
                          ? "text-amber-400"
                          : "text-red-400"
                      }`}>
                        {activeBus.occupancy?.replace(/_/g, " ")}
                      </p>
                    </div>
                  </div>

                  {activeBus.accuracy !== undefined && activeBus.accuracy !== null && (() => {
                    const info = classifyAccuracy(activeBus.accuracy);
                    const colorClasses = {
                      emerald: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
                      sky: "text-sky-400 bg-sky-500/10 border-sky-500/20",
                      amber: "text-amber-400 bg-amber-500/10 border-amber-500/20",
                      rose: "text-rose-400 bg-rose-500/10 border-rose-500/20",
                      slate: "text-slate-400 bg-slate-500/10 border-slate-700/20"
                    }[info.color];
                    return (
                      <div className={`mt-4 p-3 rounded-xl border flex items-center justify-between text-xs font-bold ${colorClasses}`}>
                        <span>Location Quality</span>
                        <span className="font-mono">{info.label} (±{Math.round(activeBus.accuracy)}m)</span>
                      </div>
                    );
                  })()}
                </div>
              )}

            </div>
          ) : (
            <div className="flex-grow flex flex-col justify-center items-center p-8 rounded-2xl bg-slate-900/20 border border-dashed border-slate-800 text-center">
              <MapPin className="w-8 h-8 text-slate-600 mb-3 animate-bounce-subtle" />
              <h3 className="text-sm font-bold text-slate-350 mb-1">Set Commute Location</h3>
              <p className="text-xs text-slate-500 leading-relaxed max-w-xs">
                Search and select an Indian landmark above to calculate nearest stops, live walking times, and vehicle arrival advisories.
              </p>
            </div>
          )}

        </main>

        {/* Right Side Map Container */}
        <section className="flex-grow relative h-[45vh] lg:h-auto min-h-[300px]">
          <CustomMapContainer
            route={activeRoute}
            bus={activeBus && activeBus.status === "active" ? activeBus : null}
            userLocation={userLocation}
            selectedStop={nearestStop?.stop}
            center={userLocation ? { lat: userLocation.lat, lng: userLocation.lng } : { lat: activeRoute.stops[0].lat, lng: activeRoute.stops[0].lng }}
            zoom={14}
            roadGeometry={roadGeometry}
          />
        </section>

      </div>

      {/* Passenger Auth Modal */}
      {showAuthModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-6 relative shadow-2xl">
            <div className="text-center mb-6">
              <div className="bg-sky-600 p-2.5 rounded-2xl w-fit mx-auto mb-3 shadow-lg shadow-sky-500/20">
                <Heart className="w-5 h-5 text-white fill-current animate-pulse" />
              </div>
              <h3 className="text-lg font-extrabold text-white font-display">
                {authMode === "login" ? "Sign In to SmartBus" : "Create Passenger Account"}
              </h3>
              <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider mt-1">
                Save & Sync Commuter Bookmarks
              </p>
            </div>

            {authError && (
              <div className="mb-4 p-3 rounded-lg border border-red-500/20 bg-red-500/5 text-red-450 text-xs font-semibold">
                {authError}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="flex flex-col gap-4">
              <div>
                <label className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block mb-1">Email</label>
                <input
                  type="email"
                  required
                  placeholder="name@email.com"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 focus:outline-none rounded-xl px-3 py-2 text-xs text-white font-medium transition-colors"
                />
              </div>

              <div>
                <label className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block mb-1">Password</label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 focus:outline-none rounded-xl px-3 py-2 text-xs text-white font-medium transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full bg-gradient-to-r from-sky-600 to-indigo-650 hover:from-sky-500 hover:to-indigo-550 text-white font-bold py-2.5 px-4 rounded-xl text-xs shadow-lg shadow-sky-500/20 active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-2 mt-2 disabled:opacity-50"
              >
                {authLoading ? "Verifying..." : authMode === "login" ? "Sign In" : "Sign Up"}
              </button>
            </form>

            <div className="mt-5 text-center text-xs">
              <button
                type="button"
                onClick={() => setAuthMode(authMode === "login" ? "register" : "login")}
                className="text-sky-400 hover:underline cursor-pointer"
              >
                {authMode === "login" ? "New user? Create an account" : "Have an account? Sign in"}
              </button>
              
              <div className="mt-4 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAuthModal(false)}
                  className="text-slate-500 hover:text-slate-350 font-bold"
                >
                  Close & Continue as Guest
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Import Bookmarks Prompt Modal */}
      {showImportPrompt && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-805 rounded-3xl p-6 relative shadow-2xl">
            <div className="text-center mb-6">
              <div className="bg-emerald-600 p-2.5 rounded-2xl w-fit mx-auto mb-3 shadow-lg shadow-emerald-500/20">
                <Compass className="w-5 h-5 text-white" />
              </div>
              <h3 className="text-lg font-extrabold text-white font-display">Sync Local Bookmarks?</h3>
              <p className="text-xs text-slate-400 mt-1">We detected bookmarks on this browser. Would you like to import them to your account?</p>
            </div>
            
            <div className="flex flex-col gap-2.5">
              <button
                onClick={handleImportProfiles}
                className="w-full bg-emerald-650 hover:bg-emerald-550 text-white font-bold py-2.5 rounded-xl text-xs transition-colors cursor-pointer"
              >
                Yes, import local bookmarks
              </button>
              <button
                onClick={() => {
                  setShowImportPrompt(false);
                }}
                className="w-full bg-slate-850 hover:bg-slate-800 text-slate-300 font-bold py-2.5 rounded-xl text-xs transition-colors cursor-pointer"
              >
                No, overwrite with cloud data
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
