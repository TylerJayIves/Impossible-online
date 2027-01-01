import { io } from "socket.io-client";

/**
 * Server location:
 *  - REACT_APP_SERVER_URL if set at build time
 *  - port 5000 on the same host when running the CRA dev server (port 3000)
 *  - otherwise the same origin (the Express server serves the built app)
 */
export function serverUrl() {
  if (process.env.REACT_APP_SERVER_URL) return process.env.REACT_APP_SERVER_URL;
  const { protocol, hostname, port } = window.location;
  if (port === "3000") return `${protocol}//${hostname}:5000`;
  return undefined;
}

export const socket = io(serverUrl(), { autoConnect: true, transports: ["websocket", "polling"] });

const store = {
  get(storage, key) {
    try {
      return window[storage].getItem(key);
    } catch {
      return null;
    }
  },
  set(storage, key, value) {
    try {
      if (value === null) window[storage].removeItem(key);
      else window[storage].setItem(key, value);
    } catch {
      /* storage unavailable */
    }
  },
};

function randomToken() {
  const bytes = new Uint8Array(16);
  (window.crypto || {}).getRandomValues?.(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("") || String(Math.random()).slice(2);
}

/** Per-tab secret identity: survives refreshes, but two tabs are two players. */
export function getToken() {
  let t = store.get("sessionStorage", "impossible:token");
  if (!t) {
    t = randomToken();
    store.set("sessionStorage", "impossible:token", t);
  }
  return t;
}

export const session = {
  room: () => store.get("sessionStorage", "impossible:room"),
  setRoom: (code) => store.set("sessionStorage", "impossible:room", code),
  name: () => store.get("localStorage", "impossible:name") || "",
  setName: (name) => store.set("localStorage", "impossible:name", name),
  muted: () => store.get("localStorage", "impossible:muted") === "1",
  tutorialSeen: () => store.get("localStorage", "impossible:tutorialSeen") === "1",
  setTutorialSeen: () => store.set("localStorage", "impossible:tutorialSeen", "1"),
  setMuted: (m) => store.set("localStorage", "impossible:muted", m ? "1" : "0"),
};

export function emit(event, payload = {}) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ error: "The server didn't respond. Check your connection." }), 8000);
    socket.emit(event, payload, (res) => {
      clearTimeout(timer);
      resolve(res || {});
    });
  });
}
