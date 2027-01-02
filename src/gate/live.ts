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

// Browsers keep a page silent until the first click or key press on it. One audio output for
// every sound means that a single click anywhere is enough, also in Safari.
let output: AudioContext | undefined;
const soundListeners = new Set<() => void>();
export const audioOutput = () => {
  if (!output) {
    const Context = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    output = new Context();
    output.onstatechange = () => soundListeners.forEach((listener) => listener());
  }
  return output;
};
export const soundReady = () => output?.state === "running";
/** Tells when the browser starts or stops allowing sound. */
export const onSoundChange = (listener: () => void) => {
  soundListeners.add(listener);
  return () => void soundListeners.delete(listener);
};
const unlock = () => {
  const audio = audioOutput();
  if (audio.state !== "running") void audio.resume().catch(() => undefined);
};
["pointerdown", "pointerup", "touchend", "click", "keydown"].forEach((event) =>
  window.addEventListener(event, unlock, { capture: true, passive: true }),
);

const files = new Map<string, Promise<AudioBuffer>>();
const loadSound = (url: string) => {
  let file = files.get(url);
  if (!file) {
    file = fetch(url)
      .then((r) => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); })
      .then((data) => audioOutput().decodeAudioData(data));
    file.catch(() => files.delete(url)); // try again next time
    files.set(url, file);
  }
  return file;
};
const start = async (url: string, loop: boolean) => {
  const buffer = await loadSound(url);
  const source = audioOutput().createBufferSource();
  source.buffer = buffer;
  source.loop = loop;
  source.connect(audioOutput().destination);
  return source;
};
/** Loads the sounds early, so that the first alert is not silent for a moment. */
export const prepareSound = () => {
  unlock();
  void loadSound("/gate_ring.wav").catch(() => undefined);
  void loadSound("/gate_chime.wav").catch(() => undefined);
};

export const chime = async () => {
  if (!soundOn()) return;
  unlock();
  // A chime that could not be heard must not sound much later, at the next click
  await new Promise((done) => setTimeout(done, 50));
  if (!soundReady()) return;
  await start("/gate_chime.wav", false).then((s) => s.start(), () => undefined);
};
type Ring = { source?: AudioBufferSourceNode };
let ringing: Ring | undefined;
/** Rings until stopRing. While the browser is still silent, the sound begins at the first click. */
export const startRing = async () => {
  if (!soundOn() || ringing) return;
  const mine: Ring = {};
  ringing = mine;
  unlock();
  const source = await start("/gate_ring.wav", true).catch(() => undefined);
  if (ringing !== mine || !source) return;
  mine.source = source;
  source.start();
};
export const stopRing = () => {
  ringing?.source?.stop();
  ringing = undefined;
};
