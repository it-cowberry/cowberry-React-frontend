import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import type { AxiosError } from "axios";
import { X } from "lucide-react";
import toast from "react-hot-toast";
import API from "../../api/axios";

export const BIOMETRIC_ROLES = [
  "hr",
  "hrmanager",
  "hr_manager",
  "admin",
  "superadmin",
  "super_admin",
  "super admin",
];

// ---------- data ----------
export type Direction = "IN" | "OUT" | "BOTH";
export interface Branch {
  id: number;
  name: string;
  company: string | null;
}
export interface Meta {
  today: string;
  branches: Branch[];
  devices: { id: number; name: string; branchId: number; direction: Direction; isActive: boolean; connectedAt: string | null }[];
  geofences: { id: number; name: string; isActive: boolean }[];
}

export class ApiError extends Error {
  code?: string;
  details?: unknown;
}

/** Calls the biometric API and returns its data, or throws a readable error. */
export const api = async <T,>(method: "get" | "post" | "put", path: string, payload?: object): Promise<T> => {
  try {
    const res = await API.request({
      method,
      url: `/biometric${path}`,
      ...(method === "get" ? { params: payload } : { data: payload }),
    });
    return res.data.data as T;
  } catch (err) {
    const body = (err as AxiosError<{ message?: string; code?: string; details?: unknown }>).response?.data;
    const error = new ApiError(body?.message || "Could not reach the server. Please try again.");
    error.code = body?.code;
    error.details = body?.details;
    throw error;
  }
};
export const showError = (error: unknown) =>
  toast.error(error instanceof Error ? error.message : "Something went wrong.");

/** Loads data, keeps only the latest answer, and can refresh by itself. */
export const useLoad = <T,>(path: string, params: Record<string, unknown> = {}, refreshMs = 0) => {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);
  const key = JSON.stringify(params);
  const reload = useCallback(async () => {
    const run = ++latest.current;
    setLoading(true);
    try {
      const result = await api<T>("get", path, JSON.parse(key));
      if (run !== latest.current) return;
      setData(result);
      setError("");
    } catch (err) {
      if (run === latest.current) setError((err as Error).message);
    } finally {
      if (run === latest.current) setLoading(false);
    }
  }, [path, key]);
  useEffect(() => {
    reload();
    if (!refreshMs) return;
    const timer = setInterval(() => !document.hidden && reload(), refreshMs);
    return () => clearInterval(timer);
  }, [reload, refreshMs]);
  return { data, error, loading, reload };
};

export const useDebounced = <T,>(value: T, ms = 350) => {
  const [result, setResult] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setResult(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return result;
};

// ---------- text ----------
const zone = { timeZone: "Asia/Kolkata" } as const;
export const dateTime = (value?: string | null) =>
  value ? new Date(value).toLocaleString("en-IN", { ...zone, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "-";
export const time = (value?: string | null) =>
  value ? new Date(value).toLocaleTimeString("en-IN", { ...zone, hour: "2-digit", minute: "2-digit" }) : "-";
export const hours = (minutes?: number | null) =>
  minutes === null || minutes === undefined ? "-" : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
export const directionLabel: Record<Direction, string> = { IN: "Check-in", OUT: "Check-out", BOTH: "In and out" };
export const readable = (value: string) =>
  ({
    UNMAPPED: "Unknown User ID",
    BRANCH_NOT_ALLOWED: "Branch not allowed",
    INACTIVE_EMPLOYEE: "Inactive employee",
    CLOCK_ERROR: "Device clock wrong",
    MISSING_IN: "No check-in",
    MISSING_OUT: "No check-out",
    MULTI_LOCATION: "Several locations",
    NO_PUNCH: "No punch",
    MANUAL_REQUIRED: "Manual enrolment needed",
  })[value] ?? value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, " ");
export const bioText = (d: { fingers: number; face: boolean; palm: boolean }) =>
  [d.fingers && `${d.fingers} finger${d.fingers > 1 ? "s" : ""}`, d.face && "face", d.palm && "palm"]
    .filter(Boolean)
    .join(", ") || "No fingerprint or face";

// ---------- building blocks ----------
export const inputClass =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-lantern-blue-600 focus:outline-none focus:ring-1 focus:ring-lantern-blue-600 dark:border-gray-700 dark:bg-gray-900 dark:text-white";

export const Button = ({
  variant = "secondary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" }) => (
  <button
    type="button"
    {...props}
    className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
      {
        primary: "bg-lantern-blue-600 text-white hover:opacity-90",
        secondary:
          "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200",
        danger: "border border-red-300 bg-white text-red-700 hover:bg-red-50 dark:bg-gray-800 dark:text-red-400",
      }[variant]
    } ${className}`}
  />
);

export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <label className="block">
    <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">{hint}</span>}
  </label>
);

export const Badge = ({ tone = "gray", children }: { tone?: "gray" | "green" | "amber" | "red" | "blue"; children: ReactNode }) => (
  <span
    className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${
      {
        gray: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
        green: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
        amber: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
        red: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
        blue: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300",
      }[tone]
    }`}
  >
    {children}
  </span>
);

export const Modal = ({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[99999] flex items-start justify-center overflow-y-auto bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`my-6 w-full rounded-xl bg-white p-5 shadow-xl dark:bg-gray-900 ${wide ? "max-w-4xl" : "max-w-xl"}`}>
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

/** Table with loading, error and empty states. */
export const Table = <T,>({
  columns,
  rows,
  rowKey,
  loading,
  error,
  empty,
}: {
  columns: { title: string; cell: (row: T) => ReactNode }[];
  rows: T[] | undefined;
  rowKey: (row: T) => string | number;
  loading?: boolean;
  error?: string;
  empty: string;
}) => (
  <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
    <table className="min-w-full text-left text-sm">
      <thead className="border-b border-gray-200 bg-gray-50 text-xs text-gray-600 dark:border-gray-800 dark:bg-gray-800/50 dark:text-gray-400">
        <tr>
          {columns.map((c) => (
            <th key={c.title} className="whitespace-nowrap px-4 py-3 font-medium">
              {c.title}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-gray-100 text-gray-800 dark:divide-gray-800 dark:text-gray-200">
        {rows?.map((row) => (
          <tr key={rowKey(row)} className="align-top">
            {columns.map((c) => (
              <td key={c.title} className="px-4 py-3">
                {c.cell(row)}
              </td>
            ))}
          </tr>
        ))}
        {!rows?.length && (
          <tr>
            <td colSpan={columns.length} className={`px-4 py-10 text-center ${error ? "text-red-600" : "text-gray-500"}`}>
              {error || (loading ? "Loading..." : empty)}
            </td>
          </tr>
        )}
      </tbody>
    </table>
  </div>
);

export const Pager = ({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) => {
  const pages = Math.max(Math.ceil(total / pageSize), 1);
  return (
    <div className="mt-3 flex items-center justify-between text-sm text-gray-600 dark:text-gray-400">
      <span>{total} total</span>
      <div className="flex items-center gap-2">
        <Button disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
        <span>Page {page} of {pages}</span>
        <Button disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </div>
  );
};
