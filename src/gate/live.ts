import { io, Socket } from "socket.io-client";
import API from "../api/axios";

export type LiveAlert = {
  id?: number;
  type: string;
  title: string;
  body: string;
  visitId?: number | null;
  exceptionId?: number | null;
  ring?: boolean;
  popup?: boolean;
};
type Listener = { alert?: (alert: LiveAlert) => void; changed?: () => void; joined?: () => void };

const listeners = new Set<Listener>();
let socket: Socket | undefined;
let retry: ReturnType<typeof setTimeout> | undefined;

/** Listens to live gate updates. Returns the function that stops listening. */
export const onLive = (listener: Listener) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const tell = (name: keyof Listener, ...args: unknown[]) =>
  listeners.forEach((l) => (l[name] as ((...a: unknown[]) => void) | undefined)?.(...args));

const server =
  import.meta.env.VITE_SOCKET_URL || String(import.meta.env.VITE_BASE_URL || "").replace(/\/api\/?$/, "");

/** The server closes the connection when the login gets old. Any request gets a new token. */
const signInAgain = (current: Socket, wait: number) => {
  clearTimeout(retry);
  retry = setTimeout(async () => {
    await API.get("/gate/notifications").catch(() => undefined);
    if (current === socket) current.connect();
  }, wait);
};

export const startLive = () => {
  if (socket) return;
  const current = io(`${server}/gate`, {
    transports: ["websocket", "polling"],
    tryAllTransports: true, // plain requests when a proxy on the way refuses WebSocket
    forceNew: true, // never share the connection with the chat
    auth: (send) => send({ token: localStorage.getItem("accessToken") }),
  });
  socket = current;
  current.on("connect", () => {
    tell("joined");
    tell("changed"); // something may have happened while the connection was down
  });
  current.on("alert", (alert: LiveAlert) => tell("alert", alert));
  current.on("changed", () => tell("changed"));
  current.on("disconnect", (reason) => {
    if (reason === "io server disconnect") signInAgain(current, 500);
  });
  current.on("connect_error", (error) => {
    // "active" means that it tries again by itself. FORBIDDEN will not change until the next login.
    if (!current.active && error.message !== "FORBIDDEN") signInAgain(current, 5000);
  });
};
export const stopLive = () => {
  clearTimeout(retry);
  socket?.disconnect();
  socket = undefined;
};

// ---------- sound ----------
const MUTE = "gateSoundOff";
export const soundOn = () => localStorage.getItem(MUTE) !== "1";
export const setSoundOn = (on: boolean) => {
  if (on) localStorage.removeItem(MUTE);
  else localStorage.setItem(MUTE, "1");
  if (!on) stopRing();
};
let ringing: HTMLAudioElement | undefined;
const chimeAudio = () => new Audio("/gate_chime.wav");

/** Answers false when the browser blocks sound, which it does until the first click on the page. */
export const chime = async () => {
  if (!soundOn()) return true;
  return chimeAudio().play().then(() => true, () => false);
};
export const startRing = async () => {
  if (!soundOn()) return true;
  if (!ringing) {
    ringing = new Audio("/gate_ring.wav");
    ringing.loop = true;
  }
  const mine = ringing;
  return mine.play().then(() => true, () => mine !== ringing);
};
export const stopRing = () => {
  ringing?.pause();
  ringing = undefined;
};
