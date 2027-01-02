import { useState } from "react";
import { ApiError, Badge, Button, Field, Meta, Modal, Pager, Table, api, bioText, dateTime, inputClass, popup, readable, showError, useDebounced, useLoad } from "./shared";
import { syncTone } from "./SyncTab";

interface Access {
  validFrom: string | null;
  validTo: string | null;
}
interface Employee {
  id: number;
  name: string;
  employeeCode: string | null;
  branchId: number | null;
  branch: { name: string } | null;
  branchAccess: (Access & { branchId: number; branch: { name: string } })[];
  geofenceAccess: (Access & { geofenceId: number; allowCheckIn: boolean; allowCheckOut: boolean; geofence: { name: string } })[];
  devices: { deviceId: number; pin: string; fingers: number; face: boolean; palm: boolean }[];
  mainDeviceId: number | null;
  /** Where this person punched in the last 30 days, most used first. */
  punchDevices: { deviceId: number; punches: number; lastPunchAt: string | null }[];
  lastSync: { status: string; message: string | null } | null;
}
interface EmployeeList {
  total: number;
  page: number;
  pageSize: number;
  employees: Employee[];
}

/** The device HR chose, otherwise the one the person really uses. */
const mainDeviceOf = (e: Employee) => e.mainDeviceId ?? e.punchDevices[0]?.deviceId ?? null;

/** Fingerprints are only known once the device itself has connected to Lantern. */
const templateText = (meta: Meta, d: Employee["devices"][number]) =>
  !d.fingers && !d.face && !d.palm && !meta.devices.find((x) => x.id === d.deviceId)?.connectedAt
    ? "fingerprints not read yet"
    : bioText(d);

export default function EmployeesTab({ meta }: { meta: Meta }) {
  const [search, setSearch] = useState("");
  const [branchId, setBranchId] = useState("");
  const [page, setPage] = useState(1);
  const query = useDebounced(search);
  const { data, error, loading, reload } = useLoad<EmployeeList>("/employees", { search: query, branchId, page });
  const [access, setAccess] = useState<Employee | null>(null);
  const [syncing, setSyncing] = useState<Employee | null>(null);
  const deviceName = (id: number) => meta.devices.find((d) => d.id === id)?.name ?? `Device ${id}`;
  const enrolText = (d: Employee["devices"][number]) => templateText(meta, d);
  const done = () => {
    setAccess(null);
    setSyncing(null);
    reload();
  };
  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <input className={inputClass} aria-label="Search employee" placeholder="Search name or employee code" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select className={inputClass} aria-label="Branch" value={branchId} onChange={(e) => { setBranchId(e.target.value); setPage(1); }}>
          <option value="">All branches</option>
          {meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>
      <Table
        rows={data?.employees}
        rowKey={(e) => e.id}
        loading={loading}
        error={error}
        empty="No employees found."
        columns={[
          { title: "Employee", cell: (e) => <><b className="font-medium">{e.name}</b><div className="text-xs text-gray-500">User ID {e.employeeCode ?? "missing"}</div></> },
          {
            title: "Allowed branches",
            cell: (e) => (
              <div className="flex flex-wrap gap-1">
                {e.branch && <Badge tone="blue">{e.branch.name} (home)</Badge>}
                {e.branchAccess.filter((b) => b.branchId !== e.branchId).map((b) => (
                  <Badge key={b.branchId}>{b.branch.name}{b.validTo ? ` until ${b.validTo}` : ""}</Badge>
                ))}
                {!e.branch && !e.branchAccess.length && "-"}
              </div>
            ),
          },
          {
            title: "Enrolled on",
            cell: (e) => e.devices.length ? e.devices.map((d) => <div key={d.deviceId}>{deviceName(d.deviceId)} <span className="text-xs text-gray-500">({enrolText(d)})</span></div>) : "-",
          },
          {
            title: "Main device",
            cell: (e) => {
              const id = mainDeviceOf(e);
              return id ? <>{deviceName(id)}<div className="text-xs text-gray-500">{e.mainDeviceId ? "Set by HR" : "From punches"}</div></> : "-";
            },
          },
          { title: "Mobile locations", cell: (e) => e.geofenceAccess.map((g) => g.geofence.name).join(", ") || "Anywhere" },
          { title: "Last sync", cell: (e) => e.lastSync ? <span title={e.lastSync.message ?? ""}><Badge tone={syncTone(e.lastSync.status)}>{readable(e.lastSync.status)}</Badge></span> : "-" },
          {
            title: "",
            cell: (e) => (
              <div className="flex gap-2">
                <Button onClick={() => setAccess(e)}>Edit access</Button>
                <Button variant="primary" onClick={() => setSyncing(e)}>Sync to devices</Button>
              </div>
            ),
          },
        ]}
      />
      {data && <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      {access && <AccessForm meta={meta} employee={access} onClose={() => setAccess(null)} onSaved={done} />}
      {syncing && <SyncForm meta={meta} employee={syncing} onClose={() => setSyncing(null)} onSaved={done} />}
    </>
  );
}

const Dates = ({ value, onChange }: { value: Access; onChange: (value: Access) => void }) => (
  <span className="flex items-center gap-1 text-xs text-gray-500">
    <input type="date" aria-label="Valid from" className="rounded border border-gray-300 bg-transparent px-1 py-0.5 dark:border-gray-700" value={value.validFrom ?? ""} onChange={(e) => onChange({ ...value, validFrom: e.target.value || null })} />
    to
    <input type="date" aria-label="Valid to" className="rounded border border-gray-300 bg-transparent px-1 py-0.5 dark:border-gray-700" value={value.validTo ?? ""} onChange={(e) => onChange({ ...value, validTo: e.target.value || null })} />
  </span>
);

const AccessForm = ({ meta, employee, onClose, onSaved }: { meta: Meta; employee: Employee; onClose: () => void; onSaved: () => void }) => {
  type Place = Access & { allowCheckIn: boolean; allowCheckOut: boolean };
  const [branches, setBranches] = useState<Record<number, Access>>(
    Object.fromEntries(employee.branchAccess.map((b) => [b.branchId, { validFrom: b.validFrom, validTo: b.validTo }])),
  );
  const [places, setPlaces] = useState<Record<number, Place>>(
    Object.fromEntries(employee.geofenceAccess.map(({ geofenceId, allowCheckIn, allowCheckOut, validFrom, validTo }) => [geofenceId, { allowCheckIn, allowCheckOut, validFrom, validTo }])),
  );
  const [mainDevice, setMainDevice] = useState(employee.mainDeviceId ? String(employee.mainDeviceId) : "");
  const [saving, setSaving] = useState(false);
  const usual = employee.punchDevices[0];
  const deviceName = (id: number) => meta.devices.find((d) => d.id === id)?.name ?? `Device ${id}`;
  const toggle = <T,>(map: Record<number, T>, id: number, value: T) => {
    const next = { ...map };
    if (id in next) delete next[id];
    else next[id] = value;
    return next;
  };
  const save = async () => {
    setSaving(true);
    try {
      const { devicesToRemove } = await api<{ devicesToRemove: { id: number; name: string }[] }>("put", `/employees/${employee.id}/access`, {
        branches: Object.entries(branches).map(([branchId, v]) => ({ branchId: Number(branchId), ...v })),
        geofences: Object.entries(places).map(([geofenceId, v]) => ({ geofenceId: Number(geofenceId), ...v })),
        mainDeviceId: mainDevice ? Number(mainDevice) : null,
      });
      onSaved();
      if (!devicesToRemove.length)
        return void popup({ tone: "success", title: "Access saved", message: `The access of ${employee.name} is updated.` });
      const remove = await popup({
        tone: "warning",
        title: "Access saved. Remove from devices too?",
        message: `${employee.name} is still enrolled on ${devicesToRemove.map((d) => d.name).join(", ")}, where they are no longer allowed.`,
        confirm: "Remove from devices",
        cancel: "Keep enrolled",
        danger: true,
      });
      if (!remove) return;
      await api("post", "/sync/remove", { userId: employee.id, deviceIds: devicesToRemove.map((d) => d.id) });
      void popup({ tone: "success", title: "Removal started", message: "Follow it in the Sync jobs tab." });
    } catch (err) {
      showError(err);
      setSaving(false);
    }
  };
  return (
    <Modal title={`Access for ${employee.name}`} wide onClose={onClose}>
      <section className="mb-6 rounded-lg border border-gray-200 p-4 dark:border-gray-800">
        <Field label="Main device" hint="The device this employee's attendance normally comes from. Punches on other allowed devices still count.">
          <select className={inputClass} value={mainDevice} onChange={(e) => setMainDevice(e.target.value)}>
            <option value="">{usual ? `Automatic (${deviceName(usual.deviceId)}, from punches)` : "Not set"}</option>
            {meta.devices.filter((d) => d.isActive || d.id === employee.mainDeviceId).map((d) => (
              <option key={d.id} value={d.id}>{d.name}{employee.devices.some((x) => x.deviceId === d.id) ? " (enrolled)" : ""}</option>
            ))}
          </select>
        </Field>
        <p className="mt-2 text-xs text-gray-500">
          {employee.punchDevices.length
            ? `Punches in the last 30 days: ${employee.punchDevices.map((p) => `${deviceName(p.deviceId)} ${p.punches} (last ${dateTime(p.lastPunchAt)})`).join(", ")}`
            : "No device punches in the last 30 days."}
        </p>
      </section>
      <div className="grid gap-6 text-sm text-gray-800 md:grid-cols-2 dark:text-gray-200">
        <section>
          <h3 className="font-medium">Branches for biometric punches</h3>
          <p className="mb-3 text-xs text-gray-500">Dates are optional. Leave them empty for permanent access.</p>
          {meta.branches.map((b) => (
            <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 py-2 dark:border-gray-800">
              <label className="flex items-center gap-2">
                <input type="checkbox" disabled={b.id === employee.branchId} checked={b.id === employee.branchId || b.id in branches} onChange={() => setBranches((m) => toggle(m, b.id, { validFrom: null, validTo: null }))} />
                {b.name}{b.id === employee.branchId && " (home)"}
              </label>
              {b.id in branches && b.id !== employee.branchId && <Dates value={branches[b.id]} onChange={(v) => setBranches((m) => ({ ...m, [b.id]: v }))} />}
            </div>
          ))}
        </section>
        <section>
          <h3 className="font-medium">Locations for mobile punches</h3>
          <p className="mb-3 text-xs text-gray-500">With no location chosen, the employee can punch on mobile from anywhere.</p>
          {!meta.geofences.length && <p className="text-gray-500">Add a location in the Mobile locations tab first.</p>}
          {meta.geofences.map((g) => (
            <div key={g.id} className="border-b border-gray-100 py-2 dark:border-gray-800">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={g.id in places} onChange={() => setPlaces((m) => toggle(m, g.id, { allowCheckIn: true, allowCheckOut: true, validFrom: null, validTo: null }))} />
                {g.name}{!g.isActive && " (switched off)"}
              </label>
              {places[g.id] && (
                <div className="ml-6 mt-2 flex flex-wrap items-center gap-3">
                  {(["allowCheckIn", "allowCheckOut"] as const).map((key) => (
                    <label key={key} className="flex items-center gap-1 text-xs">
                      <input type="checkbox" checked={places[g.id][key]} onChange={(e) => setPlaces((m) => ({ ...m, [g.id]: { ...m[g.id], [key]: e.target.checked } }))} />
                      {key === "allowCheckIn" ? "Check-in" : "Check-out"}
                    </label>
                  ))}
                  <Dates value={places[g.id]} onChange={(v) => setPlaces((m) => ({ ...m, [g.id]: { ...m[g.id], ...v } }))} />
                </div>
              )}
            </div>
          ))}
        </section>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={saving} onClick={save}>{saving ? "Saving..." : "Save"}</Button>
      </div>
    </Modal>
  );
};

const SyncForm = ({ meta, employee, onClose, onSaved }: { meta: Meta; employee: Employee; onClose: () => void; onSaved: () => void }) => {
  const active = (id: number) => meta.devices.find((d) => d.id === id)?.isActive;
  const hasBio = (d: Employee["devices"][number]) => d.fingers > 0 || d.face || d.palm;
  // A device that never connected may hold fingerprints Lantern has not read yet
  const sources = employee.devices.filter((d) => active(d.deviceId) && (hasBio(d) || !meta.devices.find((x) => x.id === d.deviceId)?.connectedAt));
  const main = mainDeviceOf(employee);
  const best = [...sources].sort((a, b) => Number(hasBio(b)) - Number(hasBio(a)) || Number(b.deviceId === main) - Number(a.deviceId === main) || b.fingers - a.fingers)[0];
  /** 0 = nothing to copy, the finger is scanned on the target device */
  const [source, setSource] = useState(best?.deviceId ?? 0);
  const [targets, setTargets] = useState<number[]>([]);
  const [question, setQuestion] = useState<{ code: string; message: string } | null>(null);
  const [choices, setChoices] = useState<{ allowBranches?: boolean; onConflict?: "SKIP" | "REPLACE" }>({});
  const [saving, setSaving] = useState(false);
  const others = meta.devices.filter((d) => d.isActive && d.id !== source && (source || !employee.devices.some((x) => x.deviceId === d.id && hasBio(x))));
  const branchName = (id: number) => meta.branches.find((b) => b.id === id)?.name ?? "";
  const start = async (extra: typeof choices = {}) => {
    const all = { ...choices, ...extra };
    setChoices(all);
    setSaving(true);
    try {
      const { jobs } = await api<{ jobs: number }>("post", "/sync", { userId: employee.id, sourceDeviceId: source || undefined, targetDeviceIds: targets, ...all });
      onSaved();
      const offline = meta.devices.filter((d) => (targets.includes(d.id) || d.id === source) && !d.online).map((d) => d.name);
      void popup(
        !jobs
          ? { tone: "info", title: "Nothing to do", message: `${employee.name} is already on these devices.` }
          : {
              tone: offline.length ? "warning" : "success",
              title: "Sync started",
              message: (
                <>
                  <p>{source ? `The fingerprint of ${employee.name} is being copied.` : `${employee.name} is being created on the device. Then open Sync jobs, press Enrol on device and let the employee scan the finger.`}</p>
                  {offline.length > 0 && <p className="mt-2">Offline now: {offline.join(", ")}. The sync continues when it is online, within 24 hours.</p>}
                  <p className="mt-2">Follow it in the Sync jobs tab.</p>
                </>
              ),
            },
      );
    } catch (err) {
      const { code, message } = err as ApiError;
      if (code === "ALREADY_ON_DEVICE" || code === "BRANCH_NOT_ALLOWED") setQuestion({ code, message });
      else showError(err);
      setSaving(false);
    }
  };
  const change = (fn: () => void) => {
    fn();
    setQuestion(null);
    setChoices({});
  };
  return (
    <Modal title={`Sync ${employee.name} to devices`} onClose={onClose}>
      <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">{source
        ? "The fingerprint and face are copied from one device to the others. No new enrolment is needed when the models are compatible."
        : "There is no fingerprint to copy. The employee is created on the device, and then scans the finger there once."}</p>
      <Field label="Copy from">
        <select className={inputClass} value={source} disabled={!sources.length} onChange={(e) => change(() => { setSource(Number(e.target.value)); setTargets([]); })}>
          {sources.map((d) => <option key={d.deviceId} value={d.deviceId}>{meta.devices.find((x) => x.id === d.deviceId)?.name} ({templateText(meta, d)}){d.deviceId === main ? " - main device" : ""}</option>)}
          <option value={0}>No copy, scan the finger on the device</option>
        </select>
      </Field>
      <fieldset className="my-4 max-h-64 overflow-y-auto text-sm text-gray-800 dark:text-gray-200">
        <legend className="mb-1 font-medium">Copy to</legend>
        {!others.length && <p className="text-gray-500">There is no other device to sync to. Add one in the Devices tab.</p>}
        {others.map((d) => (
          <label key={d.id} className="flex items-center gap-2 py-1.5">
            <input type="checkbox" checked={targets.includes(d.id)} onChange={() => change(() => setTargets((t) => (t.includes(d.id) ? t.filter((x) => x !== d.id) : [...t, d.id])))} />
            {d.name} <span className="text-gray-500">{branchName(d.branchId)}</span>
            <Badge tone={d.online ? "green" : "red"}>{d.online ? "Online" : "Offline"}</Badge>
            {employee.devices.some((x) => x.deviceId === d.id) && <Badge>Already enrolled</Badge>}
          </label>
        ))}
      </fieldset>
      {question ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
          <p className="mb-3">{question.message}</p>
          <div className="flex flex-wrap gap-2">
            {question.code === "BRANCH_NOT_ALLOWED" ? (
              <Button variant="primary" disabled={saving} onClick={() => start({ allowBranches: true })}>Allow branch and sync</Button>
            ) : (
              <>
                <Button disabled={saving} onClick={() => start({ onConflict: "SKIP" })}>Skip those devices</Button>
                <Button variant="primary" disabled={saving} onClick={() => start({ onConflict: "REPLACE" })}>Replace on device</Button>
              </>
            )}
            <Button onClick={onClose}>Cancel</Button>
          </div>
        </div>
      ) : (
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={saving || !targets.length} onClick={() => start()}>{saving ? "Starting..." : "Start sync"}</Button>
        </div>
      )}
    </Modal>
  );
};
