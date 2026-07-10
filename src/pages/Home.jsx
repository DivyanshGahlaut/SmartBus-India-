import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Bus, User, LayoutDashboard, Compass, Activity, Shield } from "lucide-react";
import { subscribeToAllBuses } from "../firebase";
import { BUS_ROUTES } from "../data/mockRoutes";

export default function Home() {
  const [buses, setBuses] = useState({});
  const [activeCount, setActiveCount] = useState(0);

  useEffect(() => {
    const unsubscribe = subscribeToAllBuses((allBuses) => {
      setBuses(allBuses || {});
      const active = Object.values(allBuses || {}).filter(b => b.status === "active").length;
      setActiveCount(active);
    });
    return () => unsubscribe();
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-between selection:bg-brand-500 selection:text-white relative overflow-hidden">
      {/* Background glowing effects */}
      <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] rounded-full bg-brand-500/10 blur-[120px] pointer-events-none"></div>
      <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] rounded-full bg-emerald-500/10 blur-[120px] pointer-events-none"></div>

      {/* Header */}
      <header className="container mx-auto px-6 py-6 flex items-center justify-between border-b border-slate-900/60 relative z-10">
        <div className="flex items-center gap-3">
          <div className="bg-brand-600 p-2 rounded-xl shadow-lg shadow-brand-500/20">
            <Bus className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold font-display tracking-tight text-white flex items-center gap-1.5">
              SmartBus <span className="text-brand-500 font-extrabold text-sm px-1.5 py-0.5 rounded bg-brand-500/10">India</span>
            </h1>
            <p className="text-[10px] text-slate-400 font-medium tracking-wide">INTELLIGENT TRANSIT ASSISTANT</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-400">
            <span className={`w-2 h-2 rounded-full ${activeCount > 0 ? 'bg-green-500 animate-pulse' : 'bg-amber-500'}`}></span>
            {activeCount} {activeCount === 1 ? 'Bus' : 'Buses'} Active
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="container mx-auto px-6 py-12 flex-grow flex flex-col justify-center items-center relative z-10">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <h2 className="text-4xl md:text-6xl font-extrabold font-display tracking-tight text-white mb-6 leading-tight">
            Intelligent Public Transport <br/>
            <span className="bg-gradient-to-r from-brand-400 via-indigo-400 to-emerald-400 bg-clip-text text-transparent">
              Assistance Platform
            </span>
          </h2>
          <p className="text-slate-400 text-lg md:text-xl font-normal leading-relaxed max-w-2xl mx-auto">
            A real-time transit telemetry suite for Indian commuters, drivers, and operators. Built with React, Tailwind CSS, Leaflet maps, and synchronized Firebase state.
          </p>
        </div>

        {/* Portal Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 w-full max-w-6xl">
          {/* Passenger App */}
          <Link
            to="/passenger"
            className="group relative flex flex-col justify-between p-8 rounded-3xl glass-panel hover:bg-slate-900/80 transition-all duration-300 hover:-translate-y-1 hover:border-slate-800 cursor-pointer overflow-hidden"
          >
            <div className="absolute top-0 right-0 w-24 h-24 bg-sky-500/5 rounded-bl-full group-hover:bg-sky-500/10 transition-colors"></div>
            <div>
              <div className="w-12 h-12 rounded-2xl bg-sky-500/10 border border-sky-500/20 text-sky-400 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                <Compass className="w-6 h-6" />
              </div>
              <h3 className="text-2xl font-bold font-display text-white mb-2 group-hover:text-sky-300 transition-colors">Commuter Portal</h3>
              <p className="text-slate-400 text-sm leading-relaxed mb-6 font-normal">
                Passenger app to locate buses in real-time, search using Indian landmark auto-complete, matching stops, and get "Leave Home Now" advice.
              </p>
            </div>
            <div className="text-sky-400 text-sm font-bold flex items-center gap-1">
              Open App View &rarr;
            </div>
          </Link>

          {/* Driver App */}
          <Link
            to="/driver"
            className="group relative flex flex-col justify-between p-8 rounded-3xl glass-panel hover:bg-slate-900/80 transition-all duration-300 hover:-translate-y-1 hover:border-slate-800 cursor-pointer overflow-hidden"
          >
            <div className="absolute top-0 right-0 w-24 h-24 bg-brand-500/5 rounded-bl-full group-hover:bg-brand-500/10 transition-colors"></div>
            <div>
              <div className="w-12 h-12 rounded-2xl bg-brand-500/10 border border-brand-500/20 text-brand-400 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                <User className="w-6 h-6" />
              </div>
              <h3 className="text-2xl font-bold font-display text-white mb-2 group-hover:text-brand-300 transition-colors">Driver Console</h3>
              <p className="text-slate-400 text-sm leading-relaxed mb-6 font-normal">
                Mobile-first bus dashboard to initiate routes, update speeds, occupancy levels, delay conditions, and simulate active telemetry.
              </p>
            </div>
            <div className="text-brand-400 text-sm font-bold flex items-center gap-1">
              Launch Console &rarr;
            </div>
          </Link>

          {/* Admin Dashboard */}
          <Link
            to="/admin"
            className="group relative flex flex-col justify-between p-8 rounded-3xl glass-panel hover:bg-slate-900/80 transition-all duration-300 hover:-translate-y-1 hover:border-slate-800 cursor-pointer overflow-hidden"
          >
            <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/5 rounded-bl-full group-hover:bg-emerald-500/10 transition-colors"></div>
            <div>
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                <LayoutDashboard className="w-6 h-6" />
              </div>
              <h3 className="text-2xl font-bold font-display text-white mb-2 group-hover:text-emerald-300 transition-colors">Admin Dashboard</h3>
              <p className="text-slate-400 text-sm leading-relaxed mb-6 font-normal">
                Desktop administration platform to monitor the live fleet, review trip history, manage routes and stops, and check delay statistics.
              </p>
            </div>
            <div className="text-emerald-400 text-sm font-bold flex items-center gap-1">
              Enter Admin Portal &rarr;
            </div>
          </Link>
        </div>
      </main>

      {/* Footer Info Ticker */}
      <footer className="border-t border-slate-900/60 bg-slate-950 py-8 relative z-10">
        <div className="container mx-auto px-6 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex flex-wrap gap-8 items-center text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-brand-400" />
              <span>Real-Time Engine: <strong className="text-slate-400 font-semibold">{Object.keys(buses).length > 0 ? "Dual-Mode (Active)" : "Idle"}</strong></span>
            </div>
            <div>
              <span>Configured Routes: <strong className="text-slate-400 font-semibold">{Object.keys(BUS_ROUTES).length}</strong></span>
            </div>
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-500" />
              <span>Database Sync: <strong className="text-slate-400 font-semibold">Ready (Firebase Fallback Enabled)</strong></span>
            </div>
          </div>
          <div className="text-xs text-slate-600 font-normal">
            &copy; {new Date().getFullYear()} SmartBus India. Designed with premium HSL themes.
          </div>
        </div>
      </footer>
    </div>
  );
}
