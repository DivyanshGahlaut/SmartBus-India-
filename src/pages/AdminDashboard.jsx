import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, LayoutDashboard, Bus, Navigation, Activity, Users, Map, RefreshCw, Trash2, Calendar, Clock, Gauge } from "lucide-react";
import { BUS_ROUTES } from "../data/mockRoutes";
import { subscribeToAllBuses, updateBusTelemetry, getTripHistory } from "../firebase";
import { classifyAccuracy } from "../utils/geo";
import CustomMapContainer from "../components/MapContainer";

export default function AdminDashboard() {
  const [buses, setBuses] = useState({});
  const [selectedBusId, setSelectedBusId] = useState("bus_33a_1");
  const [tripHistory, setTripHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [newBusNumber, setNewBusNumber] = useState("");
  const [newBusRoute, setNewBusRoute] = useState("route_33a");

  // Subscribe to live bus list
  useEffect(() => {
    const unsubscribe = subscribeToAllBuses((allBuses) => {
      setBuses(allBuses || {});
    });
    return () => unsubscribe();
  }, []);

  // Fetch trip history when selecting a bus
  useEffect(() => {
    const fetchHistory = async () => {
      setLoadingHistory(true);
      const history = await getTripHistory(selectedBusId);
      setTripHistory(history || []);
      setLoadingHistory(false);
    };
    fetchHistory();
  }, [selectedBusId, buses[selectedBusId]?.lastUpdated]);

  // Aggregated Metrics
  const activeBuses = Object.values(buses).filter(b => b.status === "active");
  const totalBuses = Object.keys(buses).length;
  
  const avgSpeed = activeBuses.length > 0
    ? Math.round(activeBuses.reduce((acc, b) => acc + (b.speed || 0), 0) / activeBuses.length)
    : 0;

  const getOccupancyPercentage = (occ) => {
    switch (occ) {
      case "empty": return 0;
      case "seats_available": return 30;
      case "standing_room_only": return 75;
      case "full": return 100;
      default: return 0;
    }
  };

  const avgOccupancy = activeBuses.length > 0
    ? Math.round(activeBuses.reduce((acc, b) => acc + getOccupancyPercentage(b.occupancy), 0) / activeBuses.length)
    : 0;

  // Add a new bus telemetry node
  const handleCreateBus = (e) => {
    e.preventDefault();
    if (!newBusNumber.trim()) return;
    
    const cleanId = `bus_custom_${Date.now()}`;
    const startStop = BUS_ROUTES[newBusRoute].stops[0];
    
    updateBusTelemetry(cleanId, {
      busId: cleanId,
      busNumber: newBusNumber.toUpperCase(),
      routeId: newBusRoute,
      driverId: "driver_unassigned",
      lat: startStop.lat,
      lng: startStop.lng,
      speed: 0,
      heading: 0,
      occupancy: "empty",
      status: "inactive"
    });
    setNewBusNumber("");
  };

  // Reset or delete a bus telemetry node
  const handleDeleteBus = (busId) => {
    updateBusTelemetry(busId, {
      status: "inactive",
      speed: 0,
      heading: 0
    });
    // For local storage simulator, we can delete the key if it is custom
    if (busId.startsWith("bus_custom_")) {
      const currentBuses = JSON.parse(localStorage.getItem("smartbus_buses") || "{}");
      delete currentBuses[busId];
      localStorage.setItem("smartbus_buses", JSON.stringify(currentBuses));
      window.dispatchEvent(new Event("storage_local_update"));
    }
  };

  const selectedBus = buses[selectedBusId];
  const activeRoute = selectedBus ? BUS_ROUTES[selectedBus.routeId] : BUS_ROUTES["route_33a"];

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col font-sans selection:bg-brand-500">
      
      {/* Top Header */}
      <header className="px-6 py-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link to="/" className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div className="flex items-center gap-2">
            <LayoutDashboard className="w-5 h-5 text-emerald-400" />
            <h1 className="text-lg font-bold text-white font-display">SmartBus Operations Hub</h1>
          </div>
        </div>
        <div className="text-xs font-semibold text-slate-500 bg-slate-950 border border-slate-850 px-3 py-1.5 rounded-full">
          Refreshes Automatically
        </div>
      </header>

      {/* Metrics Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 p-6 shrink-0">
        
        {/* Metric 1 */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-brand-500/10 text-brand-400 flex items-center justify-center">
            <Bus className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Active Fleet</p>
            <p className="text-2xl font-extrabold text-white">{activeBuses.length} <span className="text-xs text-slate-500 font-normal">/ {totalBuses} buses</span></p>
          </div>
        </div>

        {/* Metric 2 */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-sky-500/10 text-sky-400 flex items-center justify-center">
            <Navigation className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Active Routes</p>
            <p className="text-2xl font-extrabold text-white">{Object.keys(BUS_ROUTES).length} <span className="text-xs text-slate-500 font-normal">Registered</span></p>
          </div>
        </div>

        {/* Metric 3 */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center">
            <Gauge className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Fleet Avg Speed</p>
            <p className="text-2xl font-extrabold text-white">{avgSpeed} <span className="text-xs text-slate-500 font-normal">km/h</span></p>
          </div>
        </div>

        {/* Metric 4 */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Passenger Load</p>
            <p className="text-2xl font-extrabold text-white">{avgOccupancy}% <span className="text-xs text-slate-500 font-normal">avg occupancy</span></p>
          </div>
        </div>

      </section>

      {/* Main Workspace: Map on Left, Analytics/Fleet List on Right */}
      <div className="flex-grow flex flex-col lg:flex-row p-6 pt-0 gap-6 overflow-hidden">
        
        {/* Left Side: Live Operations Map */}
        <section className="flex-grow relative rounded-2xl border border-slate-850 overflow-hidden h-[45vh] lg:h-auto min-h-[400px]">
          <div className="absolute top-4 left-4 z-[1000] bg-slate-900/90 border border-slate-800 px-3.5 py-2 rounded-xl flex items-center gap-2 shadow-lg backdrop-blur-md">
            <Activity className="w-4 h-4 text-emerald-400 animate-pulse" />
            <span className="text-xs font-bold text-slate-200 uppercase tracking-wide">Live Telemetry Map</span>
          </div>
          <CustomMapContainer
            route={activeRoute}
            bus={selectedBus && selectedBus.status === "active" ? selectedBus : null}
            center={selectedBus ? { lat: selectedBus.lat, lng: selectedBus.lng } : null}
            zoom={13}
          />
        </section>

        {/* Right Side: Manage & Trip Logs Panels */}
        <aside className="w-full lg:w-[480px] shrink-0 flex flex-col gap-6 overflow-y-auto max-h-[60vh] lg:max-h-none">
          
          {/* Fleet Manager Grid */}
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-sm flex flex-col gap-4">
            <div className="flex justify-between items-center">
              <h2 className="text-sm font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                <Bus className="w-4.5 h-4.5 text-brand-400" />
                Fleet Control Panel
              </h2>
            </div>

            {/* Buses List Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-semibold">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-500">
                    <th className="py-2">Vehicle ID</th>
                    <th>Route</th>
                    <th>Telemetry</th>
                    <th>Driver</th>
                    <th>Accuracy</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/40 text-slate-350">
                  {Object.values(buses).map((bus) => (
                    <tr 
                      key={bus.busId}
                      onClick={() => setSelectedBusId(bus.busId)}
                      className={`cursor-pointer transition-colors hover:text-white ${
                        selectedBusId === bus.busId ? "text-brand-300 bg-brand-500/5 font-bold" : ""
                      }`}
                    >
                      <td className="py-2.5">{bus.busNumber}</td>
                      <td>{BUS_ROUTES[bus.routeId]?.number}</td>
                      <td>
                        {bus.status === "active" ? (
                          <span>{Math.round(bus.speed)} km/h • {getOccupancyPercentage(bus.occupancy)}%</span>
                        ) : (
                          <span className="text-slate-500">Offline</span>
                        )}
                      </td>
                      <td>
                        <span className="text-xs truncate max-w-[100px] block font-mono">
                          {bus.driverId && bus.driverId !== "driver_unassigned"
                            ? (bus.driverId === "mock_driver_rajesh" ? "Rajesh (Mock)" : bus.driverId.substring(0, 7))
                            : "Unassigned"}
                        </span>
                      </td>
                      <td>
                        {bus.status === "active" && bus.accuracy !== undefined && bus.accuracy !== null ? (() => {
                          const info = classifyAccuracy(bus.accuracy);
                          const colorClasses = {
                            emerald: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
                            sky: "text-sky-400 bg-sky-500/10 border-sky-500/20",
                            amber: "text-amber-400 bg-amber-500/10 border-amber-500/20",
                            rose: "text-rose-400 bg-rose-500/10 border-rose-500/20",
                            slate: "text-slate-400 bg-slate-500/10 border-slate-700/20"
                          }[info.color];
                          return (
                            <span className={`px-1.5 py-0.5 rounded-[4px] text-[10px] font-bold border ${colorClasses}`}>
                              ±{Math.round(bus.accuracy)}m
                            </span>
                          );
                        })() : (
                          <span className="text-slate-600 font-mono text-[10px]">N/A</span>
                        )}
                      </td>
                      <td>
                        <span className={`px-1.5 py-0.5 rounded-[4px] text-[10px] font-bold ${
                          bus.status === "active" 
                            ? "bg-green-500/10 text-green-400 border border-green-500/20" 
                            : "bg-slate-800 text-slate-500"
                        }`}>
                          {bus.status}
                        </span>
                      </td>
                      <td className="text-right">
                        {(bus.status === "active" || bus.busId.startsWith("bus_custom_")) && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteBus(bus.busId);
                            }}
                            className="p-1 rounded text-slate-500 hover:text-red-400 hover:bg-slate-800 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Quick Add Custom Bus Node */}
            <form onSubmit={handleCreateBus} className="flex gap-2 border-t border-slate-800 pt-4 mt-2">
              <input
                type="text"
                value={newBusNumber}
                onChange={(e) => setNewBusNumber(e.target.value)}
                placeholder="New Vehicle ID (e.g. KA-03-XX-9999)"
                className="flex-grow bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-medium focus:outline-none focus:border-brand-500"
              />
              <select
                value={newBusRoute}
                onChange={(e) => setNewBusRoute(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 text-xs font-semibold text-white focus:outline-none"
              >
                {Object.values(BUS_ROUTES).map(r => (
                  <option key={r.id} value={r.id}>{r.number}</option>
                ))}
              </select>
              <button 
                type="submit"
                className="bg-brand-600 hover:bg-brand-500 text-white text-xs font-bold px-4 py-2 rounded-xl cursor-pointer shadow-md shadow-brand-500/20 active:scale-[0.98] transition-all"
              >
                Add Bus
              </button>
            </form>
          </div>

          {/* Historical Trip Logs Analyzer */}
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-sm flex flex-col gap-4">
            <h2 className="text-sm font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
              <Calendar className="w-4.5 h-4.5 text-brand-400" />
              Trip History & Telemetry Logs
            </h2>

            {selectedBus ? (
              <div>
                <div className="flex justify-between items-center mb-3">
                  <p className="text-xs text-slate-350">
                    Selected Vehicle: <strong className="text-white">{selectedBus.busNumber}</strong>
                  </p>
                  <span className="text-[10px] text-slate-500 font-medium">Capped to last 200 checkpoints</span>
                </div>

                {loadingHistory ? (
                  <div className="py-6 text-center text-xs text-slate-500 font-semibold animate-pulse">
                    Querying trip logs...
                  </div>
                ) : tripHistory.length > 0 ? (
                  <div className="max-h-48 overflow-y-auto border border-slate-850 rounded-xl">
                    <table className="w-full text-left text-[11px] font-semibold">
                      <thead className="bg-slate-950 text-slate-500 sticky top-0">
                        <tr>
                          <th className="p-2">Timestamp</th>
                          <th>Latitude</th>
                          <th>Longitude</th>
                          <th>Speed</th>
                          <th>Load</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/30 text-slate-400">
                        {tripHistory.slice().reverse().map((log, idx) => (
                          <tr key={idx} className="hover:bg-slate-850/50 hover:text-white transition-colors">
                            <td className="p-2 flex items-center gap-1">
                              <Clock className="w-3 h-3 text-slate-500" />
                              {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                            </td>
                            <td>{log.lat.toFixed(5)}</td>
                            <td>{log.lng.toFixed(5)}</td>
                            <td className="text-white font-bold">{Math.round(log.speed)} km/h</td>
                            <td>
                              <span className={`text-[10px] uppercase font-extrabold ${
                                log.occupancy === "empty" ? "text-green-400" :
                                log.occupancy === "seats_available" ? "text-blue-400" :
                                log.occupancy === "standing_room_only" ? "text-amber-400" : "text-red-400"
                              }`}>
                                {log.occupancy?.substring(0, 5)}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="py-8 text-center text-xs text-slate-500 font-semibold border border-dashed border-slate-800 rounded-xl">
                    No active trip history found. Start the trip in the Driver App to generate GPS logs.
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 text-center py-4 font-semibold">
                Select a vehicle from the fleet panel above to inspect coordinates logs.
              </p>
            )}
          </div>

        </aside>

      </div>
    </div>
  );
}
