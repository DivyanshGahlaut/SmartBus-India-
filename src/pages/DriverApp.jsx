import React, { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Bus, Play, Square, Users, Gauge, Compass, AlertTriangle, Navigation, LogIn, Lock } from "lucide-react";
import { BUS_ROUTES } from "../data/mockRoutes";
import { updateBusTelemetry, subscribeToBus, subscribeToAuth, loginDriver, logoutDriver } from "../firebase";
import { interpolateRoute, getHeading, getDistance, smoothCoordinates, getNearestStop, snapToPolyline, fetchRouteRoadGeometry, classifyAccuracy } from "../utils/geo";
import CustomMapContainer from "../components/MapContainer";

export default function DriverApp() {
  const [currentUser, setCurrentUser] = useState(null);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  const [selectedRouteId, setSelectedRouteId] = useState("route_33a");
  const [selectedBusId, setSelectedBusId] = useState("bus_33a_1");
  const [tripActive, setTripActive] = useState(false);
  
  // Telemetry state
  const [gpsMode, setGpsMode] = useState("simulated"); // simulated vs real
  const [gpsSignal, setGpsSignal] = useState("strong"); // strong, weak, lost
  const [gpsAccuracy, setGpsAccuracy] = useState(null);
  const [speed, setSpeed] = useState(25); // km/h
  const [occupancy, setOccupancy] = useState("seats_available"); // empty, seats_available, standing_room_only, full
  const [status, setStatus] = useState("inactive"); // active, delayed, inactive
  const [heading, setHeading] = useState(0);
  const [lat, setLat] = useState(0);
  const [lng, setLng] = useState(0);
  const [progress, setProgress] = useState(0); // 0 to 1
  const [nextStop, setNextStop] = useState("");
  const [approachingStop, setApproachingStop] = useState(null);

  const timerRef = useRef(null);
  const watchIdRef = useRef(null);
  const gpsBufferRef = useRef([]);
  const lastSmoothedRef = useRef(null);
  const activeRoute = BUS_ROUTES[selectedRouteId];

  const [roadGeometry, setRoadGeometry] = useState([]);

  // Subscribe to driver authentication state changes
  useEffect(() => {
    const unsubscribe = subscribeToAuth((user) => {
      setCurrentUser(user);
    });
    return () => unsubscribe();
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError("");
    if (!loginEmail.trim() || !loginPassword.trim()) {
      setLoginError("Please enter both email and password.");
      return;
    }

    setLoginLoading(true);
    try {
      await loginDriver(loginEmail.trim(), loginPassword.trim());
      setLoginEmail("");
      setLoginPassword("");
    } catch (err) {
      setLoginError(err.message || "Failed to authenticate.");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    if (confirm("Are you sure you want to log out and terminate any active telemetry?")) {
      if (tripActive) {
        handleEndTrip();
      }
      await logoutDriver();
    }
  };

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
  
  // Set initial location on route change
  useEffect(() => {
    if (activeRoute && activeRoute.stops.length > 0 && !tripActive) {
      setLat(activeRoute.stops[0].lat);
      setLng(activeRoute.stops[0].lng);
      setNextStop(activeRoute.stops[1]?.name || "");
      setProgress(0);
    }
  }, [selectedRouteId, tripActive]);

  // Synchronize state with db on selection
  useEffect(() => {
    const unsubscribe = subscribeToBus(selectedBusId, (busData) => {
      if (busData && !tripActive) {
        setOccupancy(busData.occupancy || "empty");
        setStatus(busData.status || "inactive");
        if (busData.status === "active") {
          setTripActive(true);
        }
      }
    });
    return () => unsubscribe();
  }, [selectedBusId, tripActive]);

  // Simulation/GPS loop for driving
  useEffect(() => {
    if (tripActive) {
      setStatus("active");
      
      if (gpsMode === "simulated") {
        const intervalMs = 1000;
        timerRef.current = setInterval(() => {
          setProgress((prevProgress) => {
            const routeStops = activeRoute.stops;
            const speedMPS = (speed * 1000) / 3600; // convert to m/s
            
            let totalEstLength = 0;
            for (let i = 0; i < routeStops.length - 1; i++) {
              totalEstLength += getDistance(
                routeStops[i].lat, routeStops[i].lng,
                routeStops[i+1].lat, routeStops[i+1].lng
              );
            }
            
            const increment = (speedMPS * (intervalMs / 1000)) / totalEstLength;
            let nextProgress = prevProgress + increment;
            
            if (nextProgress >= 1) {
              nextProgress = 1;
              setTripActive(false);
              setStatus("inactive");
              clearInterval(timerRef.current);
              
              updateBusTelemetry(selectedBusId, {
                status: "inactive",
                speed: 0,
                heading: 0,
                lat: routeStops[routeStops.length - 1].lat,
                lng: routeStops[routeStops.length - 1].lng,
                driverId: "driver_unassigned",
                accuracy: null
              });
              alert("Trip completed! You reached the final stop.");
              return 0;
            }

            const interpolated = interpolateRoute(routeStops, nextProgress);
            if (interpolated) {
              const currentLat = interpolated.lat;
              const currentLng = interpolated.lng;
              
              const nextStopObj = routeStops[interpolated.nextStopIndex];
              setNextStop(nextStopObj?.name || "");

              const calculatedHeading = getHeading(currentLat, currentLng, nextStopObj.lat, nextStopObj.lng);
              setHeading(calculatedHeading);

              const distToNext = getDistance(currentLat, currentLng, nextStopObj.lat, nextStopObj.lng);
              if (distToNext < 120) {
                setApproachingStop(nextStopObj.name);
              } else {
                setApproachingStop(null);
              }

              setLat(currentLat);
              setLng(currentLng);

              updateBusTelemetry(selectedBusId, {
                lat: currentLat,
                lng: currentLng,
                speed: speed,
                heading: calculatedHeading,
                occupancy: occupancy,
                status: "active",
                routeId: selectedRouteId,
                driverId: currentUser?.uid || "driver_unassigned",
                accuracy: 5
              });
            }

            return nextProgress;
          });
        }, intervalMs);
      } else if (gpsMode === "real") {
        gpsBufferRef.current = [];
        lastSmoothedRef.current = null;

        if (!navigator.geolocation) {
          alert("Geolocation is not supported by your browser. Reverting to simulation.");
          setGpsMode("simulated");
          return;
        }

        watchIdRef.current = navigator.geolocation.watchPosition(
          (position) => {
            const { latitude, longitude, speed: rawSpeed, heading: rawHeading, accuracy } = position.coords;
            const newReading = { lat: latitude, lng: longitude, timestamp: Date.now() };

            gpsBufferRef.current.push(newReading);
            if (gpsBufferRef.current.length > 5) {
              gpsBufferRef.current.shift();
            }

            const smoothed = smoothCoordinates(gpsBufferRef.current, lastSmoothedRef.current);

            if (smoothed) {
              setGpsSignal("strong");
              setGpsAccuracy(accuracy);
              let calculatedHeading = rawHeading;
              if (calculatedHeading === null || calculatedHeading === undefined || isNaN(calculatedHeading)) {
                if (lastSmoothedRef.current) {
                  calculatedHeading = getHeading(
                    lastSmoothedRef.current.lat, lastSmoothedRef.current.lng,
                    smoothed.lat, smoothed.lng
                  );
                } else {
                  calculatedHeading = 0;
                }
              }

              let calculatedSpeed = 0;
              if (rawSpeed !== null && rawSpeed !== undefined && !isNaN(rawSpeed)) {
                calculatedSpeed = rawSpeed * 3.6; // convert m/s to km/h
              } else if (lastSmoothedRef.current) {
                const dist = getDistance(
                  lastSmoothedRef.current.lat, lastSmoothedRef.current.lng,
                  smoothed.lat, smoothed.lng
                );
                const timeDelta = (Date.now() - lastSmoothedRef.current.timestamp) / 1000;
                if (timeDelta > 0.5) {
                  calculatedSpeed = (dist / timeDelta) * 3.6;
                }
              }

              lastSmoothedRef.current = {
                lat: smoothed.lat,
                lng: smoothed.lng,
                timestamp: Date.now()
              };

              const routeStops = activeRoute.stops;
              const matchedStop = getNearestStop(smoothed.lat, smoothed.lng, routeStops);
              if (matchedStop) {
                const idx = routeStops.findIndex(s => s.id === matchedStop.stop.id);
                const nextIdx = Math.min(idx + 1, routeStops.length - 1);
                setNextStop(routeStops[nextIdx]?.name || "Destination");

                if (matchedStop.distance < 120) {
                  setApproachingStop(matchedStop.stop.name);
                } else {
                  setApproachingStop(null);
                }

                setProgress(idx / (routeStops.length - 1));
              }

              // Snap position to the road geometry if available
              const snapped = snapToPolyline(smoothed.lat, smoothed.lng, roadGeometry);

              setLat(snapped.lat);
              setLng(snapped.lng);
              setSpeed(Math.round(calculatedSpeed));
              setHeading(calculatedHeading);

              // Write snapped coords for display, raw/smoothed coords for diagnostics
              updateBusTelemetry(selectedBusId, {
                lat: snapped.lat,
                lng: snapped.lng,
                rawLat: smoothed.lat,
                rawLng: smoothed.lng,
                speed: Math.round(calculatedSpeed),
                heading: calculatedHeading,
                occupancy: occupancy,
                status: "active",
                routeId: selectedRouteId,
                driverId: currentUser?.uid || "driver_unassigned",
                accuracy: accuracy
              });
            }
          },
          (error) => {
            console.warn("⚠️ GPS Watch error:", error.message);
            if (error.code === error.PERMISSION_DENIED) {
              alert(`GPS Access Denied: Please allow location access in your browser to run real device tracking.`);
              setGpsMode("simulated");
              handleEndTrip();
            } else if (error.code === error.TIMEOUT) {
              setGpsSignal("weak"); // Weak signal, timeout triggered
            } else {
              setGpsSignal("lost"); // Position unavailable
            }
          },
          {
            enableHighAccuracy: true,
            maximumAge: 3000, // Allow cached positions up to 3s to save battery/reduce timing pressure
            timeout: 25000 // Relax timeout window to 25 seconds for slow hardware GPS cold-starts
          }
        );
      }
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (watchIdRef.current) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (watchIdRef.current) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [tripActive, gpsMode, speed, occupancy, selectedRouteId, selectedBusId]);

  const handleStartTrip = () => {
    setTripActive(true);
    setStatus("active");
    if (gpsMode === "simulated") {
      setGpsAccuracy(5);
      updateBusTelemetry(selectedBusId, {
        status: "active",
        routeId: selectedRouteId,
        lat: activeRoute.stops[0].lat,
        lng: activeRoute.stops[0].lng,
        speed: speed,
        heading: 0,
        occupancy: occupancy,
        driverId: currentUser?.uid || "driver_unassigned",
        accuracy: 5
      });
    } else {
      updateBusTelemetry(selectedBusId, {
        status: "active",
        routeId: selectedRouteId,
        occupancy: occupancy,
        driverId: currentUser?.uid || "driver_unassigned"
      });
    }
  };

  const handleEndTrip = () => {
    setTripActive(false);
    setStatus("inactive");
    setProgress(0);
    setApproachingStop(null);
    setGpsAccuracy(null);
    if (watchIdRef.current) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    updateBusTelemetry(selectedBusId, {
      status: "inactive",
      speed: 0,
      heading: 0,
      driverId: "driver_unassigned",
      accuracy: null
    });
  };

  // Adjust bus mapping based on route selection
  const handleRouteChange = (e) => {
    const routeId = e.target.value;
    setSelectedRouteId(routeId);
    if (routeId === "route_33a") {
      setSelectedBusId("bus_33a_1");
    } else {
      setSelectedBusId("bus_102_1");
    }
  };

  if (!currentUser) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col justify-center items-center p-6 relative overflow-hidden font-sans selection:bg-brand-500">
        <div className="absolute top-[-20%] left-[-20%] w-[60%] h-[60%] rounded-full bg-brand-500/10 blur-[130px] pointer-events-none"></div>
        
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-8 relative z-10 shadow-2xl">
          <div className="text-center mb-8">
            <div className="bg-brand-600 p-2.5 rounded-2xl w-fit mx-auto mb-4 shadow-lg shadow-brand-500/20">
              <Bus className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-2xl font-extrabold font-display text-white tracking-tight">SmartBus India</h1>
            <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider mt-1">Driver Verification Cockpit</p>
          </div>

          {loginError && (
            <div className="mb-6 p-4 rounded-xl border border-red-500/20 bg-red-500/5 text-red-400 text-xs font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="flex flex-col gap-5">
            <div>
              <label className="text-xs text-slate-400 font-medium block mb-1.5">Driver Email</label>
              <input
                type="email"
                placeholder="driver@smartbus.in"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 focus:border-brand-500 focus:outline-none rounded-xl px-4 py-2.5 text-sm text-white font-medium transition-colors"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400 font-medium block mb-1.5">Password</label>
              <input
                type="password"
                placeholder="••••••••"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 focus:border-brand-500 focus:outline-none rounded-xl px-4 py-2.5 text-sm text-white font-medium transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full bg-gradient-to-r from-brand-600 to-indigo-650 hover:from-brand-500 hover:to-indigo-550 text-white font-bold py-3 px-4 rounded-xl shadow-lg shadow-brand-500/20 active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-2 mt-2 disabled:opacity-50"
            >
              {loginLoading ? "Authenticating..." : "Log In as Verified Driver"}
            </button>
          </form>

          <div className="mt-8 pt-6 border-t border-slate-800 text-center">
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">Developer Sandbox Access</p>
            <div className="mt-2.5 p-3 rounded-xl bg-slate-950 border border-slate-850 text-xs font-semibold text-slate-400 text-left">
              <p>Evaluate offline using these credentials:</p>
              <div className="mt-1.5 font-mono text-[11px] text-brand-400">
                <p>Email: <span className="text-slate-200 font-bold">driver@smartbus.in</span></p>
                <p>Password: <span className="text-slate-200 font-bold">driver123</span></p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col font-sans selection:bg-brand-500">
      {/* Top Navigation */}
      <header className="px-4 py-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link to="/" className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-base font-bold text-white font-display">Driver Console</h1>
            <div className="flex items-center flex-wrap gap-2 mt-0.5">
              <p className={`text-[10px] font-semibold tracking-wide flex items-center gap-1 ${
                gpsMode === 'real' 
                  ? (gpsSignal === 'strong' ? 'text-sky-400' : gpsSignal === 'weak' ? 'text-amber-400 animate-pulse' : 'text-red-400 animate-pulse') 
                  : 'text-emerald-400'
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${
                  gpsMode === 'real' 
                    ? (gpsSignal === 'strong' ? 'bg-sky-500 animate-pulse' : gpsSignal === 'weak' ? 'bg-amber-500' : 'bg-red-500') 
                    : 'bg-emerald-500 animate-ping'
                }`}></span>
                {gpsMode === 'real' 
                  ? (gpsSignal === 'strong' ? 'Live Device GPS Active' : gpsSignal === 'weak' ? 'Searching/Weak GPS...' : 'GPS Connection Lost') 
                  : 'Telemetry Simulator Mode'}
              </p>
              
              {gpsMode === 'real' && gpsAccuracy !== null && (() => {
                const info = classifyAccuracy(gpsAccuracy);
                const colorClasses = {
                  emerald: "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20",
                  sky: "bg-sky-500/10 text-sky-400 border border-sky-500/20",
                  amber: "bg-amber-500/10 text-amber-400 border border-amber-500/20",
                  rose: "bg-rose-500/10 text-rose-400 border border-rose-500/20",
                  slate: "bg-slate-800 text-slate-500 border border-slate-700"
                }[info.color];
                return (
                  <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${colorClasses}`}>
                    Accuracy: {info.label} (±{Math.round(gpsAccuracy)}m)
                  </span>
                );
              })()}
            </div>
          </div>
        </div>

        {/* User Info & Logout */}
        {currentUser && (
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-slate-400 hidden sm:inline">
              Driver: <strong className="text-slate-200">{currentUser.email}</strong>
            </span>
            <button
              onClick={handleLogout}
              className="bg-slate-850 hover:bg-red-950/40 border border-slate-800 text-xs font-bold px-3 py-1.5 rounded-xl cursor-pointer transition-colors"
            >
              Logout
            </button>
          </div>
        )}
      </header>

      {/* Main Panel Content */}
      <div className="flex-grow flex flex-col lg:flex-row overflow-hidden">
        
        {/* Left Side Controls (Mobile Scrollable) */}
        <main className="w-full lg:w-96 bg-slate-900/40 border-r border-slate-900 p-4 flex flex-col gap-6 overflow-y-auto max-h-[50vh] lg:max-h-none">
          
          {/* Vehicle Setup */}
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4 flex items-center gap-2">
              <Bus className="w-4 h-4 text-brand-400" />
              Vehicle Configuration
            </h2>
            
            <div className="flex flex-col gap-4">
              <div>
                <label className="text-xs text-slate-400 font-medium block mb-1.5">GPS Tracking Mode</label>
                <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800">
                  <button
                    onClick={() => setGpsMode("simulated")}
                    disabled={tripActive}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      gpsMode === "simulated" ? "bg-brand-600 text-white" : "text-slate-400 hover:text-slate-200"
                    } disabled:opacity-50`}
                  >
                    Simulation
                  </button>
                  <button
                    onClick={() => setGpsMode("real")}
                    disabled={tripActive}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      gpsMode === "real" ? "bg-brand-600 text-white" : "text-slate-400 hover:text-slate-200"
                    } disabled:opacity-50`}
                  >
                    Real Device GPS
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-400 font-medium block mb-1">Assigned Route</label>
                <select 
                  value={selectedRouteId} 
                  onChange={handleRouteChange}
                  disabled={tripActive}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm font-medium text-white focus:outline-none focus:border-brand-500 disabled:opacity-50"
                >
                  {Object.values(BUS_ROUTES).map(r => (
                    <option key={r.id} value={r.id}>Route {r.number} - {r.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs text-slate-400 font-medium block mb-1">Vehicle Registration ID</label>
                <input 
                  type="text" 
                  value={selectedBusId === "bus_33a_1" ? "UP-80-EF-1234 (Agra)" : "KA-01-MJ-5678 (BLR)"}
                  disabled 
                  className="w-full bg-slate-950/60 border border-slate-800/40 rounded-xl px-3 py-2 text-sm font-medium text-slate-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Trip Actions */}
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4 flex items-center gap-2">
              <Navigation className="w-4 h-4 text-brand-400" />
              Trip Dispatch controls
            </h2>

            {!tripActive ? (
              <button
                onClick={handleStartTrip}
                className="w-full bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-500 hover:to-indigo-500 text-white font-bold py-3 px-4 rounded-xl shadow-lg shadow-brand-500/25 flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                Start Live Trip
              </button>
            ) : (
              <button
                onClick={handleEndTrip}
                className="w-full bg-red-600/25 hover:bg-red-600/40 border border-red-500/30 text-red-300 font-bold py-3 px-4 rounded-xl flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
              >
                <Square className="w-5 h-5 fill-current" />
                End Live Trip
              </button>
            )}

            {/* Simulated Live Ticker */}
            {tripActive && (
              <div className="mt-4 p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-col gap-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-400 font-medium">Route Progress</span>
                  <span className="text-brand-400 font-bold">{Math.round(progress * 100)}%</span>
                </div>
                <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden">
                  <div className="h-full bg-brand-500 rounded-full transition-all duration-300" style={{ width: `${progress * 100}%` }}></div>
                </div>
                <div className="text-[11px] text-slate-400 leading-tight mt-1">
                  Next Stop: <strong className="text-slate-200">{nextStop || "Destination"}</strong>
                </div>
              </div>
            )}
          </div>

          {/* Telemetry Adjusters */}
          {tripActive && (
            <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-sm flex flex-col gap-5">
              <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                <Gauge className="w-4 h-4 text-brand-400" />
                Live Telemetry Controls
              </h2>

              {/* Speed Slider */}
              <div>
                <div className="flex justify-between items-center text-xs mb-1.5">
                  <span className="text-slate-400 font-medium">Simulated Speed</span>
                  <span className="text-white font-bold">{speed} km/h</span>
                </div>
                <input 
                  type="range" 
                  min="0" 
                  max="60" 
                  value={speed} 
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  className="w-full h-1.5 bg-slate-950 rounded-lg appearance-none cursor-pointer accent-brand-500 focus:outline-none"
                />
                <div className="flex justify-between text-[10px] text-slate-500 mt-1 font-semibold">
                  <span>0 km/h (Stopped)</span>
                  <span>60 km/h (Max)</span>
                </div>
              </div>

              {/* Occupancy Selector */}
              <div>
                <label className="text-xs text-slate-400 font-medium block mb-1.5 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-brand-400" />
                  Live Passenger Load
                </label>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {[
                    { id: "empty", label: "Empty", col: "border-green-500/20 text-green-400 bg-green-500/5 hover:bg-green-500/10" },
                    { id: "seats_available", label: "Seats Available", col: "border-blue-500/20 text-blue-400 bg-blue-500/5 hover:bg-blue-500/10" },
                    { id: "standing_room_only", label: "Crowded", col: "border-amber-500/20 text-amber-400 bg-amber-500/5 hover:bg-amber-500/10" },
                    { id: "full", label: "Bus Full", col: "border-red-500/20 text-red-400 bg-red-500/5 hover:bg-red-500/10" }
                  ].map((item) => (
                    <button
                      key={item.id}
                      onClick={() => setOccupancy(item.id)}
                      className={`p-2.5 rounded-xl border text-center font-bold tracking-wide transition-all cursor-pointer ${
                        occupancy === item.id 
                          ? 'border-brand-500 text-white bg-brand-600/20' 
                          : item.col
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Safety Warnings / Approaching overlay */}
          {tripActive && approachingStop && (
            <div className="p-4 rounded-xl border border-sky-500/20 bg-sky-500/5 text-sky-400 flex gap-3 animate-pulse">
              <Compass className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider">Approaching Stop</h4>
                <p className="text-xs text-slate-300 font-medium">Entering stop zone for <strong className="text-white">{approachingStop}</strong>. Prepare to pick up passengers.</p>
              </div>
            </div>
          )}

        </main>

        {/* Right Side Map Container (Takes remaining space) */}
        <section className="flex-grow relative h-[50vh] lg:h-auto min-h-[300px]">
          {activeRoute && (
            <CustomMapContainer
              route={activeRoute}
              bus={tripActive ? {
                lat,
                lng,
                speed,
                heading,
                occupancy,
                status: "active",
                busNumber: selectedBusId === "bus_33a_1" ? "UP-80-EF-1234" : "KA-01-MJ-5678"
              } : null}
              center={tripActive ? { lat, lng } : { lat: activeRoute.stops[0].lat, lng: activeRoute.stops[0].lng }}
              zoom={14}
              roadGeometry={roadGeometry}
            />
          )}
        </section>
      </div>
    </div>
  );
}
