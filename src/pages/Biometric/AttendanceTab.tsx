import { useEffect, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { Badge, Button, Direction, Field, Meta, Modal, Pager, Table, api, directionLabel, hours, inputClass, popup, readable, showError, time, useDebounced, useLoad } from "./shared";

interface Page {
  total: number;
  page: number;
  pageSize: number;
}
interface Day {
  id: number | string;
  workDate: string;
  employee: { id: number; name: string; code: string | null; branch: string | null };
  firstIn: string | null;
  firstInPlace: string | null;
  lastOut: string | null;
  lastOutPlace: string | null;
  workedMinutes: number | null;
  punchCount: number;
  exceptions: string[];
}
interface Punch {
  id: number;
  source: "DEVICE" | "MOBILE";
  deviceId: number | null;
  pin: string;
  localTime: string;
  direction: Direction;
  issue: string | null;
  employee: { id: number; name: string; code: string | null } | null;
  deviceName: string;
  branchName: string | null;
  latitude: string | null;
  longitude: string | null;
  accuracy: number | null;
}

const EXPORT_LIMIT = 5000;

interface LogSync {
  startedAt: string;
  devices: { id: number; name: string; online: boolean; importFrom: string }[];
}
interface LogSyncStatus {
  devices: { deviceId: number; fetched: number; inserted: number; duplicates: number; skippedOld: number; quietSeconds: number }[];
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Asks the devices for all punches they hold and tells HR what came in. */
const SyncLogsButton = ({ deviceId, period, onDone }: { deviceId: string; period: string; onDone: () => void }) => {
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const run = async () => {
    setBusy(true);
    try {
      const { startedAt, devices } = await api<LogSync>("post", "/devices/sync-logs", { deviceId: deviceId || undefined });
      const online = devices.filter((d) => d.online);
      let status: LogSyncStatus["devices"] = [];
      // Devices call every 30 seconds or so. A large history arrives in several parts.
      for (const end = Date.now() + 120_000; online.length && Date.now() < end && mounted.current; ) {
        await wait(5000);
        status = (await api<LogSyncStatus>("get", "/devices/sync-logs", { since: startedAt })).devices;
        if (online.every((d) => (status.find((s) => s.deviceId === d.id)?.quietSeconds ?? 0) >= 15)) break;
      }
      if (!mounted.current) return;
      onDone();
      const missing = devices.some((d) => !status.some((s) => s.deviceId === d.id));
      void popup({
        tone: missing ? "warning" : "success",
        title: missing ? "Some devices have not answered yet" : "Attendance logs synced",
        message: (
          <>
            <ul className="space-y-1">
              {devices.map((d) => {
                const s = status.find((x) => x.deviceId === d.id);
                return (
                  <li key={d.id}>
                    <b className="font-medium">{d.name}:</b>{" "}
                    {s
                      ? `${s.inserted} new, ${s.duplicates} already here${s.skippedOld ? `, ${s.skippedOld} older than the import date (${new Date(d.importFrom).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })})` : ""}`
                      : d.online
                        ? "asked, nothing received yet. New punches appear here by themselves."
                        : "offline. It sends its punches when it is online again."}
                  </li>
                );
              })}
            </ul>
            <p className="mt-3">The list shows {period}. Change the dates and press Apply filters to see other days.</p>
          </>
        ),
      });
    } catch (err) {
      if (mounted.current) showError(err);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  return <Button disabled={busy} onClick={run}>{busy ? "Syncing, up to 2 minutes..." : "Sync logs from devices"}</Button>;
};

export default function AttendanceTab({ meta }: { meta: Meta }) {
  const [view, setView] = useState<"days" | "events">("days");
  const start = { from: meta.today, to: meta.today, branchId: "", deviceId: "", exception: "", issue: "", search: "" };
  // What is typed, and what the list really shows since the last Apply
  const [draft, setDraft] = useState(start);
  const [filters, setFilters] = useState(start);
  const [page, setPage] = useState(1);
  const [mapping, setMapping] = useState<Punch | null>(null);
  const [exporting, setExporting] = useState(false);
  const changed = JSON.stringify(draft) !== JSON.stringify(filters);
  const base = { from: filters.from, to: filters.to, branchId: filters.branchId, search: filters.search };
  const params = view === "days" ? { ...base, exception: filters.exception } : { ...base, deviceId: filters.deviceId, issue: filters.issue };
  const { data, error, loading, reload } = useLoad<Page & { days?: Day[]; events?: Punch[] }>(`/${view}`, { ...params, page }, 30000);
  const set = (field: keyof typeof filters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setDraft((f) => ({ ...f, [field]: e.target.value }));
  };
  const apply = (next: typeof start) => {
    setDraft(next);
    setFilters(next);
    setPage(1);
  };
  const dayView = (d: Day) => ({
    Date: d.workDate,
    "Employee code": d.employee.code ?? "",
    Employee: d.employee.name,
    Branch: d.employee.branch ?? "",
    "First in": time(d.firstIn),
    "In at": d.firstInPlace ?? "",
    "Last out": time(d.lastOut),
    "Out at": d.lastOutPlace ?? "",
    "Working time": hours(d.workedMinutes),
    Punches: d.punchCount,
    Remarks: d.exceptions.map(readable).join(", "),
  });
  const eventView = (e: Punch) => ({
    Time: e.localTime,
    "User ID": e.pin,
    Employee: e.employee?.name ?? "",
    Device: e.deviceName,
    Branch: e.branchName ?? "",
    Type: directionLabel[e.direction],
    Issue: e.issue ? readable(e.issue) : "",
  });
  const download = async () => {
    setExporting(true);
    try {
      const all = await api<Page & { days?: Day[]; events?: Punch[] }>("get", `/${view}`, { ...params, page: 1, pageSize: EXPORT_LIMIT });
      const rows = view === "days" ? (all.days ?? []).map(dayView) : (all.events ?? []).map(eventView);
      if (!rows.length) return void popup({ tone: "info", title: "Nothing to export", message: "There is no attendance for these filters." });
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), "Attendance");
      XLSX.writeFile(book, `attendance_${filters.from}_${filters.to}.xlsx`);
      if (all.total > rows.length) void popup({ tone: "warning", title: "Not everything was exported", message: `Only the first ${rows.length} of ${all.total} rows were exported. Choose a shorter period for the rest.` });
    } catch (err) {
      showError(err);
    } finally {
      setExporting(false);
    }
  };
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Button variant={view === "days" ? "primary" : "secondary"} onClick={() => { setView("days"); setPage(1); }}>Daily summary</Button>
        <Button variant={view === "events" ? "primary" : "secondary"} onClick={() => { setView("events"); setPage(1); }}>All punches</Button>
        <div className="ml-auto" />
        <SyncLogsButton deviceId={view === "events" ? filters.deviceId : ""} period={filters.from === filters.to ? filters.from : `${filters.from} to ${filters.to}`} onDone={reload} />
        <Button disabled={exporting} onClick={download}>{exporting ? "Exporting..." : "Export to Excel"}</Button>
      </div>
      <form className="mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6" onSubmit={(e) => { e.preventDefault(); apply({ ...draft, search: draft.search.trim() }); }}>
        <input type="date" aria-label="From" className={inputClass} value={draft.from} onChange={(e) => { const from = e.target.value; if (from) setDraft((f) => ({ ...f, from, to: f.to < from ? from : f.to })); }} />
        <input type="date" aria-label="To" className={inputClass} value={draft.to} min={draft.from} onChange={(e) => e.target.value && set("to")(e)} />
        <input className={inputClass} aria-label="Search employee" placeholder="Name or code" value={draft.search} onChange={set("search")} />
        <select className={inputClass} aria-label="Branch" value={draft.branchId} onChange={set("branchId")}>
          <option value="">{view === "days" ? "All home branches" : "All branches"}</option>
          {meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        {view === "events" && (
          <select className={inputClass} aria-label="Device" value={draft.deviceId} onChange={set("deviceId")}>
            <option value="">All devices</option>
            {meta.devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        )}
        {view === "days" ? (
          <select className={inputClass} aria-label="Remarks" value={draft.exception} onChange={set("exception")}>
            <option value="">All days</option>
            {["MISSING_IN", "MISSING_OUT", "MULTI_LOCATION", "BRANCH_NOT_ALLOWED"].map((x) => <option key={x} value={x}>{readable(x)}</option>)}
            <option value="NO_PUNCH" disabled={draft.from !== draft.to}>No punch (one day only)</option>
          </select>
        ) : (
          <select className={inputClass} aria-label="Issue" value={draft.issue} onChange={set("issue")}>
            <option value="">All punches</option>
            <option value="ANY">With an issue</option>
            {["UNMAPPED", "BRANCH_NOT_ALLOWED", "INACTIVE_EMPLOYEE", "CLOCK_ERROR"].map((x) => <option key={x} value={x}>{readable(x)}</option>)}
          </select>
        )}
        <div className="flex gap-2">
          <Button type="submit" variant="primary">Apply filters</Button>
          <Button onClick={() => apply(start)}>Clear</Button>
        </div>
      </form>
      {changed && <p className="-mt-2 mb-3 text-xs text-amber-700 dark:text-amber-400">Filters changed. Press Apply filters to update the list.</p>}
      {view === "days" ? (
        <Table
          rows={data?.days}
          rowKey={(d) => d.id}
          loading={loading}
          error={error}
          empty="No attendance for these filters."
          columns={[
            { title: "Date", cell: (d) => <span className="whitespace-nowrap">{d.workDate}</span> },
            { title: "Employee", cell: (d) => <><b className="font-medium">{d.employee.name}</b><div className="text-xs text-gray-500">{[d.employee.code, d.employee.branch].filter(Boolean).join(" · ")}</div></> },
            { title: "First in", cell: (d) => <>{time(d.firstIn)}<div className="text-xs text-gray-500">{d.firstInPlace}</div></> },
            { title: "Last out", cell: (d) => <>{time(d.lastOut)}<div className="text-xs text-gray-500">{d.lastOutPlace}</div></> },
            { title: "Working time", cell: (d) => hours(d.workedMinutes) },
            { title: "Punches", cell: (d) => d.punchCount },
            { title: "Remarks", cell: (d) => <div className="flex flex-wrap gap-1">{d.exceptions.map((x) => <Badge key={x} tone={x === "MULTI_LOCATION" ? "blue" : "amber"}>{readable(x)}</Badge>)}</div> },
          ]}
        />
      ) : (
        <Table
          rows={data?.events}
          rowKey={(e) => e.id}
          loading={loading}
          error={error}
          empty="No punches for these filters."
          columns={[
            { title: "Time", cell: (e) => <span className="whitespace-nowrap">{e.localTime}</span> },
            { title: "Employee", cell: (e) => <>{e.employee?.name ?? "Unknown"}<div className="text-xs text-gray-500">User ID {e.pin}</div></> },
            { title: "Device", cell: (e) => <>{e.deviceName}<div className="text-xs text-gray-500">{e.branchName}</div></> },
            { title: "Type", cell: (e) => directionLabel[e.direction] },
            { title: "Location", cell: (e) => e.latitude && e.longitude ? <a className="text-lantern-blue-600 underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${Number(e.latitude)}&mlon=${Number(e.longitude)}#map=17/${Number(e.latitude)}/${Number(e.longitude)}`}>Show on map{e.accuracy ? ` (±${Math.round(e.accuracy)} m)` : ""}</a> : "-" },
            { title: "Issue", cell: (e) => e.issue ? <Badge tone="amber">{readable(e.issue)}</Badge> : <Badge tone="green">OK</Badge> },
            { title: "", cell: (e) => e.issue === "UNMAPPED" && e.deviceId && <Button onClick={() => setMapping(e)}>Link employee</Button> },
          ]}
        />
      )}
      {data && <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      {mapping && <MapForm punch={mapping} onClose={() => setMapping(null)} onSaved={() => { setMapping(null); reload(); }} />}
    </>
  );
}

const MapForm = ({ punch, onClose, onSaved }: { punch: Punch; onClose: () => void; onSaved: () => void }) => {
  const [search, setSearch] = useState("");
  const query = useDebounced(search);
  const { data, loading, error } = useLoad<{ employees: { id: number; name: string; employeeCode: string | null }[] }>("/employees", { search: query, pageSize: 8 });
  const link = async (userId: number) => {
    try {
      const { punches } = await api<{ punches: number }>("post", "/events/map", { deviceId: punch.deviceId, pin: punch.pin, userId });
      onSaved();
      void popup({ tone: "success", title: "Employee linked", message: `${punches} earlier punch(es) were added to this employee.` });
    } catch (err) {
      showError(err);
    }
  };
  return (
    <Modal title={`Who is User ID ${punch.pin} on ${punch.deviceName}?`} onClose={onClose}>
      <Field label="Search employee"><input autoFocus className={inputClass} value={search} onChange={(e) => setSearch(e.target.value)} /></Field>
      <div className="mt-4">
        <Table
          rows={data?.employees}
          rowKey={(e) => e.id}
          loading={loading}
          error={error}
          empty="No employees found."
          columns={[
            { title: "Employee", cell: (e) => e.name },
            { title: "Code", cell: (e) => e.employeeCode ?? "-" },
            { title: "", cell: (e) => <Button onClick={() => link(e.id)}>Link</Button> },
          ]}
        />
      </div>
    </Modal>
  );
};
