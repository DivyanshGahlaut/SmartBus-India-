import { initializeApp, getApps } from "firebase/app";
import { getDatabase, ref, onValue, set, update, get } from "firebase/database";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword } from "firebase/auth";

// Firebase Config from environment variables (optional for testing)
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

// Check if we have valid Firebase credentials
const isFirebaseConfigured =
  firebaseConfig.apiKey &&
  firebaseConfig.databaseURL &&
  firebaseConfig.databaseURL !== "YOUR_DATABASE_URL";

let db = null;
let auth = null;
let firebaseApp = null;

if (isFirebaseConfigured) {
  try {
    if (!getApps().length) {
      firebaseApp = initializeApp(firebaseConfig);
    }
    db = getDatabase(firebaseApp);
    auth = getAuth(firebaseApp);
    console.log("🔥 SmartBus India: Connected to Firebase Realtime Database and Auth!");
  } catch (error) {
    console.error("Firebase initialization failed, falling back to local simulation:", error);
  }
} else {
  console.log("🔌 SmartBus India: Firebase credentials missing. Using Local Tab-Sync Simulation mode!");
}

/* ==========================================
   SIMULATED LOCAL STORAGE BROADCAST BACKEND
   ========================================== */

// Initialize default mock databases in localStorage if empty
const DEFAULT_BUSES = {
  "bus_33a_1": {
    busId: "bus_33a_1",
    busNumber: "UP-80-EF-1234",
    routeId: "route_33a",
    driverId: "driver_unassigned",
    lat: 27.2274,
    lng: 78.0125,
    speed: 0,
    heading: 0,
    occupancy: "empty",
    status: "inactive",
    lastUpdated: Date.now()
  },
  "bus_102_1": {
    busId: "bus_102_1",
    busNumber: "KA-01-MJ-5678",
    routeId: "route_102",
    driverId: "driver_unassigned",
    lat: 12.9784,
    lng: 77.5694,
    speed: 0,
    heading: 0,
    occupancy: "empty",
    status: "inactive",
    lastUpdated: Date.now()
  }
};

const getLocalBuses = () => {
  const data = localStorage.getItem("smartbus_buses");
  if (!data) {
    localStorage.setItem("smartbus_buses", JSON.stringify(DEFAULT_BUSES));
    return DEFAULT_BUSES;
  }
  return JSON.parse(data);
};

const updateLocalBus = (busId, telemetry) => {
  const buses = getLocalBuses();
  buses[busId] = {
    ...buses[busId],
    ...telemetry,
    lastUpdated: Date.now()
  };
  localStorage.setItem("smartbus_buses", JSON.stringify(buses));

  // Dispatch a local storage change event so the current tab also updates
  window.dispatchEvent(new Event("storage_local_update"));
  
  // Append to Trip History logs
  if (telemetry.status === "active" && telemetry.speed !== undefined) {
    logTripHistoryLocal(busId, {
      lat: telemetry.lat,
      lng: telemetry.lng,
      speed: telemetry.speed,
      occupancy: telemetry.occupancy,
      timestamp: Date.now()
    });
  }
};

const logTripHistoryLocal = (busId, logEntry) => {
  const historyKey = `smartbus_history_${busId}`;
  const history = JSON.parse(localStorage.getItem(historyKey) || "[]");
  history.push(logEntry);
  if (history.length > 200) history.shift();
  localStorage.setItem(historyKey, JSON.stringify(history));
};

/* ==========================================
   EXPORTED UNIFIED DATABASE INTERFACE
   ========================================== */

// 1. Update bus coordinates and telemetry
export const updateBusTelemetry = async (busId, telemetry) => {
  if (db) {
    try {
      const busRef = ref(db, `buses/${busId}`);
      await update(busRef, {
        ...telemetry,
        lastUpdated: Date.now()
      });
      if (telemetry.status === "active" && telemetry.speed !== undefined) {
        const tripHistoryRef = ref(db, `trips/${busId}`);
        const snapshot = await get(tripHistoryRef);
        let history = snapshot.exists() ? snapshot.val() : [];
        if (!Array.isArray(history)) history = [];
        history.push({
          lat: telemetry.lat,
          lng: telemetry.lng,
          speed: telemetry.speed,
          occupancy: telemetry.occupancy,
          timestamp: Date.now()
        });
        if (history.length > 200) history.shift();
        await set(tripHistoryRef, history);
      }
    } catch (e) {
      console.error("Firebase update failed:", e);
    }
  } else {
    updateLocalBus(busId, telemetry);
  }
};

// 2. Subscribe to updates for a specific Bus
export const subscribeToBus = (busId, callback) => {
  if (db) {
    const busRef = ref(db, `buses/${busId}`);
    return onValue(busRef, (snapshot) => {
      if (snapshot.exists()) {
        callback(snapshot.val());
      } else {
        callback(null);
      }
    });
  } else {
    const handleUpdate = () => {
      const buses = getLocalBuses();
      callback(buses[busId] || null);
    };

    window.addEventListener("storage", handleUpdate);
    window.addEventListener("storage_local_update", handleUpdate);

    handleUpdate();

    return () => {
      window.removeEventListener("storage", handleUpdate);
      window.removeEventListener("storage_local_update", handleUpdate);
    };
  }
};

// 3. Subscribe to updates for ALL Buses
export const subscribeToAllBuses = (callback) => {
  if (db) {
    const busesRef = ref(db, "buses");
    return onValue(busesRef, (snapshot) => {
      if (snapshot.exists()) {
        callback(snapshot.val());
      } else {
        callback({});
      }
    });
  } else {
    const handleUpdate = () => {
      callback(getLocalBuses());
    };

    window.addEventListener("storage", handleUpdate);
    window.addEventListener("storage_local_update", handleUpdate);
    handleUpdate();

    return () => {
      window.removeEventListener("storage", handleUpdate);
      window.removeEventListener("storage_local_update", handleUpdate);
    };
  }
};

// 4. Retrieve trip logs/history for a bus (for analytics and speed averages)
export const getTripHistory = async (busId) => {
  if (db) {
    try {
      const tripHistoryRef = ref(db, `trips/${busId}`);
      const snapshot = await get(tripHistoryRef);
      return snapshot.exists() ? snapshot.val() : [];
    } catch (e) {
      console.error("Firebase read failed:", e);
      return [];
    }
  } else {
    const historyKey = `smartbus_history_${busId}`;
    return JSON.parse(localStorage.getItem(historyKey) || "[]");
  }
};

/* ==========================================
   PHASE 6: UNIFIED AUTHENTICATION INTERFACE (DRIVERS)
   ========================================== */

// 1. Log in the driver using Email & Password
export const loginDriver = async (email, password) => {
  if (auth) {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    return {
      uid: userCredential.user.uid,
      email: userCredential.user.email
    };
  } else {
    // Local Simulation login logic
    if (email === "driver@smartbus.in" && password === "driver123") {
      const mockUser = {
        uid: "mock_driver_rajesh",
        email: email
      };
      localStorage.setItem("smartbus_auth_user", JSON.stringify(mockUser));
      // Broadcast update across tabs
      window.dispatchEvent(new Event("storage_local_auth_update"));
      return mockUser;
    } else {
      throw new Error("Invalid mock credentials. Please use 'driver@smartbus.in' and 'driver123'.");
    }
  }
};

// 2. Log out the driver
export const logoutDriver = async () => {
  if (auth) {
    await signOut(auth);
  } else {
    localStorage.removeItem("smartbus_auth_user");
    window.dispatchEvent(new Event("storage_local_auth_update"));
  }
};

// 3. Subscribe to real-time authentication changes (Drivers)
export const subscribeToAuth = (callback) => {
  if (auth) {
    return onAuthStateChanged(auth, (user) => {
      if (user) {
        callback({
          uid: user.uid,
          email: user.email
        });
      } else {
        callback(null);
      }
    });
  } else {
    const handleAuthChange = () => {
      const userJSON = localStorage.getItem("smartbus_auth_user");
      callback(userJSON ? JSON.parse(userJSON) : null);
    };

    window.addEventListener("storage", handleAuthChange);
    window.addEventListener("storage_local_auth_update", handleAuthChange);
    
    // Initial fetch
    handleAuthChange();

    return () => {
      window.removeEventListener("storage", handleAuthChange);
      window.removeEventListener("storage_local_auth_update", handleAuthChange);
    };
  }
};

/* ==========================================
   PHASE 6.5: PASSENGER AUTH & PROFILES SYNC
   ========================================== */

// 1. Register a new passenger account
export const registerPassenger = async (email, password) => {
  if (auth) {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    return {
      uid: userCredential.user.uid,
      email: userCredential.user.email
    };
  } else {
    const mockUser = {
      uid: `mock_user_${Date.now()}`,
      email: email
    };
    localStorage.setItem("smartbus_auth_passenger", JSON.stringify(mockUser));
    window.dispatchEvent(new Event("storage_local_passenger_auth_update"));
    return mockUser;
  }
};

// 2. Log in passenger using Email & Password
export const loginPassenger = async (email, password) => {
  if (auth) {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    return {
      uid: userCredential.user.uid,
      email: userCredential.user.email
    };
  } else {
    // Simulated passenger validation (any email works with simulated login)
    const mockUser = {
      uid: "mock_passenger_amit",
      email: email
    };
    localStorage.setItem("smartbus_auth_passenger", JSON.stringify(mockUser));
    window.dispatchEvent(new Event("storage_local_passenger_auth_update"));
    return mockUser;
  }
};

// 3. Log out passenger
export const logoutPassenger = async () => {
  if (auth) {
    await signOut(auth);
  } else {
    localStorage.removeItem("smartbus_auth_passenger");
    window.dispatchEvent(new Event("storage_local_passenger_auth_update"));
  }
};

// 4. Subscribe to passenger authentication state
export const subscribeToPassengerAuth = (callback) => {
  if (auth) {
    return onAuthStateChanged(auth, (user) => {
      if (user) {
        callback({
          uid: user.uid,
          email: user.email
        });
      } else {
        callback(null);
      }
    });
  } else {
    const handleAuthChange = () => {
      const userJSON = localStorage.getItem("smartbus_auth_passenger");
      callback(userJSON ? JSON.parse(userJSON) : null);
    };

    window.addEventListener("storage", handleAuthChange);
    window.addEventListener("storage_local_passenger_auth_update", handleAuthChange);
    
    handleAuthChange();

    return () => {
      window.removeEventListener("storage", handleAuthChange);
      window.removeEventListener("storage_local_passenger_auth_update", handleAuthChange);
    };
  }
};

// 5. Save commuter profiles to Firebase/localStorage
export const saveUserProfile = async (uid, profiles) => {
  if (db) {
    try {
      const userRef = ref(db, `users/${uid}/profiles`);
      await set(userRef, profiles);
    } catch (e) {
      console.error("Firebase write profiles failed:", e);
    }
  } else {
    localStorage.setItem(`smartbus_user_profiles_${uid}`, JSON.stringify(profiles));
    window.dispatchEvent(new Event("storage_local_profiles_update"));
  }
};

// 6. Subscribe to real-time commuter profile sync
export const subscribeToUserProfile = (uid, callback) => {
  if (db) {
    const userRef = ref(db, `users/${uid}/profiles`);
    return onValue(userRef, (snapshot) => {
      if (snapshot.exists()) {
        callback(snapshot.val());
      } else {
        callback(null);
      }
    });
  } else {
    const handleUpdate = () => {
      const data = localStorage.getItem(`smartbus_user_profiles_${uid}`);
      callback(data ? JSON.parse(data) : null);
    };

    window.addEventListener("storage", handleUpdate);
    window.addEventListener("storage_local_profiles_update", handleUpdate);
    
    handleUpdate();

    return () => {
      window.removeEventListener("storage", handleUpdate);
      window.removeEventListener("storage_local_profiles_update", handleUpdate);
    };
  }
};

// Helper to check what mode is currently operating
export const isSimulationMode = () => !db;
export const firebaseAppInstance = firebaseApp;
export const firebaseDbInstance = db;
export const firebaseAuthInstance = auth;
