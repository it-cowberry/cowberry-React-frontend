import axios from "axios";
import { useCallback, useEffect, useRef, useState } from "react";
import API from "../api/axios";
import { onLive } from "./live";

// ---------- roles ----------
/** "Super_Admin", "super admin" and "superadmin" are the same role. */
export const normalizeRole = (role?: string | null) =>
  (role || "").toLowerCase().replace(/[\s_-]/g, "");
const GATE_ADMIN = ["hr", "hrmanager", "admin", "superadmin"];
/** Spellings accepted by the menus, which compare role names as they are stored. */
export const GATE_MENU_ROLES = [
  "admin", "superadmin", "super_admin", "super admin", "hr", "hrmanager", "hr_manager", "hr manager",
  "receptionist", "manager", "zonalmanager", "headofdepartment",
];
export const isGateAdmin = (role?: string | null) => GATE_ADMIN.includes(normalizeRole(role));
export const isReceptionist = (role?: string | null) => normalizeRole(role) === "receptionist";
export const currentRole = () => normalizeRole(localStorage.getItem("userRole"));
export const homePathFor = (role?: string | null) =>
  isReceptionist(role) ? "/gate-access" : "/home";

// ---------- requests ----------
export type Params = Record<string, string | number | boolean | undefined>;
export const errorText = (error: unknown) => {
  if (axios.isAxiosError(error)) {
    if (error.response?.data?.message) return String(error.response.data.message);
    if (!error.response) return "Cannot reach the server. Check your connection.";
  }
  return "Something went wrong. Please try again.";
};
const clean = (params?: Params) =>
  params && Object.fromEntries(Object.entries(params).filter(([, v]) => v !== "" && v !== undefined));
// Without this header the shared client would turn a photo upload into JSON.
const headersFor = (body: unknown) =>
  body instanceof FormData ? { "Content-Type": "multipart/form-data" } : undefined;

export const gate = {
  get: async <T>(url: string, params?: Params): Promise<T> =>
    (await API.get(`/gate${url}`, { params: clean(params) })).data.data,
  send: async <T>(method: "post" | "put" | "delete", url: string, body?: unknown): Promise<T> =>
    (await API.request({ method, url: `/gate${url}`, data: body, headers: headersFor(body) })).data.data,
  download: async (url: string, name: string, params?: Params) => {
    const { data } = await API.get(`/gate${url}`, { params: clean(params), responseType: "blob" }).catch(
      async (error) => {
        // An error also arrives as a file here, so read its message.
        const body = error?.response?.data;
        if (body instanceof Blob)
          error.response.data = await body.text().then(JSON.parse).catch(() => undefined);
        throw error;
      },
    );
    const link = document.createElement("a");
    link.href = URL.createObjectURL(data);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  },
};

// Guests have no login, so they must not go through the client that redirects to sign-in.
const guestClient = axios.create({ baseURL: import.meta.env.VITE_BASE_URL });
export const guest = async <T>(method: "get" | "post", url: string, body?: unknown): Promise<T> =>
  (await guestClient.request({ method, url: `/gate/guest/${url}`, data: body, headers: headersFor(body) }))
    .data.data;

const SERVER = String(import.meta.env.VITE_BASE_URL || "").replace(/\/api\/?$/, "");
export const photoUrl = (photo?: string | null) =>
  photo ? (photo.startsWith("/") ? SERVER + photo : photo) : undefined;

/** Makes a small JPEG. Phone photos can be over the upload limit, or in Apple's HEIC format. */
export const smallPhoto = async (photo: Blob): Promise<Blob> => {
  try {
    const image = await createImageBitmap(photo, { imageOrientation: "from-image" });
    const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return jpeg ?? photo;
  } catch {
    return photo; // the server checks it and explains what is wrong
  }
};

/** Loads data, keeps the old rows on screen while refreshing, and ignores late answers. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[], everyMs = 0) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(load, deps);
  const reload = useCallback(async () => {
    const call = ++latest.current;
    setLoading(true);
    try {
      const result = await run();
      if (call !== latest.current) return;
      setData(result);
      setError("");
    } catch (e) {
      if (call === latest.current) setError(errorText(e));
    } finally {
      if (call === latest.current) setLoading(false);
    }
  }, [run]);
  useEffect(() => {
    void reload();
    const timer = everyMs
      ? setInterval(() => document.visibilityState === "visible" && void reload(), everyMs)
      : undefined;
    // Reload as soon as something changes at a gate. Several changes at once need one reload.
    let soon: ReturnType<typeof setTimeout> | undefined;
    const stop = onLive({
      changed: () => {
        clearTimeout(soon);
        soon = setTimeout(() => void reload(), 250);
      },
    });
    return () => {
      latest.current++;
      clearInterval(timer);
      clearTimeout(soon);
      stop();
    };
  }, [reload, everyMs]);
  return { data, error, loading, reload };
}
export type Loaded<T> = ReturnType<typeof useLoad<T>>;

export function useDebounced<T>(value: T, ms = 350) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

// ---------- dates: always India time, wherever the browser is ----------
const zone = { timeZone: "Asia/Kolkata" } as const;
type When = string | Date | null | undefined;
export const dateTime = (at: When) =>
  at
    ? new Date(at).toLocaleString("en-IN", { ...zone, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : "";
export const timeOnly = (at: When) =>
  at ? new Date(at).toLocaleTimeString("en-IN", { ...zone, hour: "2-digit", minute: "2-digit" }) : "";
export const isoDate = (at: Date | string = new Date()) => new Date(at).toLocaleDateString("en-CA", zone);
export const toInput = (at: Date | string) =>
  `${isoDate(at)}T${new Date(at).toLocaleTimeString("en-GB", { ...zone, hour: "2-digit", minute: "2-digit" })}`;
export const fromInput = (value: string) => (value ? new Date(`${value}:00+05:30`).toISOString() : "");

export const label = (code?: string | null) =>
  code ? code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, " ") : "";
export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// ---------- shapes ----------
export type Page<T> = { page: number; pageSize: number; total: number; rows: T[] };
export type Named = { id: number; name: string };
export type Category = {
  category: string;
  maxValidityDays: number;
  hostCanApprove: boolean;
  requirePhoto: boolean;
  requireSafetyAck: boolean;
};
export type Gate = Named & { code: string; siteId: number; isActive: boolean; allowStaticId: boolean };
export type Site = Named & {
  code: string;
  address: string | null;
  isActive: boolean;
  allowAllEmployees: boolean;
  requireVerifiedPhoto: boolean;
  gates: Gate[];
};
export type Visit = {
  id: number;
  passNo: string;
  name: string;
  mobile: string;
  email: string | null;
  organisation: string | null;
  category: string;
  purpose: string;
  area: string | null;
  site: Named;
  hostUserId: number | null;
  hostName: string;
  source: string;
  passType: string;
  status: string;
  validFrom: string;
  validTo: string;
  days: string | null;
  startTime: string | null;
  endTime: string | null;
  photo: string | null;
  idType: string | null;
  idLast4: string | null;
  contactVerified: boolean;
  escortRequired: boolean;
  createdByName: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionComment: string | null;
  createdAt: string;
  isBlocked?: boolean;
  canDecide: boolean;
  canManage: boolean;
};
