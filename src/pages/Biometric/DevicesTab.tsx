import { useState } from "react";
import toast from "react-hot-toast";
import { Badge, Button, Direction, Field, Meta, Modal, Table, api, bioText, dateTime, directionLabel, inputClass, popup, showError, useLoad } from "./shared";

interface Device {
  id: number;
  name: string;
  vendor: string;
  model: string | null;
  serialNumber: string;
  branchId: number;
  branch: { name: string };
  direction: Direction;
  allowedIps: string | null;
  timezoneMinutes: number;
  importFrom: string;
  isActive: boolean;
  autoSync: boolean;
  online: boolean;
  enrolled: number;
  pendingCommands: number;
  lastSeenAt: string | null;
  lastPunchAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
}
interface DeviceList {
  devices: Device[];
  waiting: { serialNumber: string; ip: string; lastSeenAt: string }[];
}

export default function DevicesTab({ meta, onChange }: { meta: Meta; onChange: () => void }) {
  const { data, error, loading, reload } = useLoad<DeviceList>("/devices", {}, 20000);
  const [editing, setEditing] = useState<Partial<Device> | null>(null);
  const [viewing, setViewing] = useState<Device | null>(null);
  const [busy, setBusy] = useState(0);

  const test = async (device: Device) => {
    setBusy(device.id);
    try {
      const result = await api<{ online: boolean; lastSeenAt: string | null }>("get", `/devices/${device.id}/status`);
      void popup({
        tone: result.online ? "success" : "error",
        title: `${device.name} is ${result.online ? "connected" : "offline"}`,
        message: result.online
          ? `Last call: ${dateTime(result.lastSeenAt)}`
          : result.lastSeenAt
            ? `Offline since ${dateTime(result.lastSeenAt)}. Check its power and internet.`
            : "It has never called Lantern. Check the server address on the device.",
      });
      reload();
    } catch (err) {
      showError(err);
    } finally {
      setBusy(0);
    }
  };

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button variant="primary" onClick={() => setEditing({})}>Add device</Button>
      </div>
      {!!data?.waiting.length && (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
          <p className="mb-2 font-medium">New devices are calling Lantern but are not added yet</p>
          {data.waiting.map((w) => (
            <div key={w.serialNumber} className="flex flex-wrap items-center gap-3 py-1">
              <span className="font-mono">{w.serialNumber}</span>
              <span>from {w.ip}, {dateTime(w.lastSeenAt)}</span>
              <Button onClick={() => setEditing({ serialNumber: w.serialNumber })}>Add this device</Button>
            </div>
          ))}
        </div>
      )}
      <Table
        rows={data?.devices}
        rowKey={(d) => d.id}
        loading={loading}
        error={error}
        empty="No devices yet. Set the Lantern server address on a device, then add it here."
        columns={[
          { title: "Device", cell: (d) => <><b className="font-medium">{d.name}</b><div className="text-xs text-gray-500">{[d.vendor, d.model].filter(Boolean).join(" ")} · {d.serialNumber}</div></> },
          { title: "Branch", cell: (d) => d.branch.name },
          { title: "Used for", cell: (d) => directionLabel[d.direction] },
          {
            title: "Status",
            cell: (d) => (
              <>
                {!d.isActive ? <Badge>Switched off</Badge> : d.online ? <Badge tone="green">Online</Badge> : <Badge tone="red">Offline</Badge>}
                {d.lastError && d.lastErrorAt && Date.now() - Date.parse(d.lastErrorAt) < 86_400_000 && <div className="mt-1 max-w-52 text-xs text-red-600">{d.lastError}</div>}
              </>
            ),
          },
          { title: "Last call", cell: (d) => dateTime(d.lastSeenAt) },
          { title: "Last punch", cell: (d) => dateTime(d.lastPunchAt) },
          { title: "Enrolled", cell: (d) => <>{d.enrolled}{!d.autoSync && <div className="text-xs text-gray-500">Automatic sync off</div>}</> },
          {
            title: "",
            cell: (d) => (
              <div className="flex gap-2">
                <Button disabled={busy === d.id} onClick={() => test(d)}>Test</Button>
                <Button onClick={() => setViewing(d)}>Details</Button>
                <Button onClick={() => setEditing(d)}>Edit</Button>
              </div>
            ),
          },
        ]}
      />
      {editing && (
        <DeviceForm
          meta={meta}
          device={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
            onChange();
          }}
        />
      )}
      {viewing && <DeviceDetails device={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

const DeviceForm = ({ meta, device, onClose, onSaved }: { meta: Meta; device: Partial<Device>; onClose: () => void; onSaved: () => void }) => {
  const [form, setForm] = useState({
    name: device.name ?? "",
    vendor: device.vendor ?? "ESSL",
    model: device.model ?? "",
    serialNumber: device.serialNumber ?? "",
    branchId: device.branchId ? String(device.branchId) : "",
    direction: device.direction ?? "",
    allowedIps: device.allowedIps ?? "",
    timezoneMinutes: device.timezoneMinutes ?? 330,
    importFrom: device.importFrom
      ? new Date(Date.parse(device.importFrom) + (device.timezoneMinutes ?? 330) * 60_000).toISOString().slice(0, 10)
      : meta.today,
    isActive: device.isActive ?? true,
    autoSync: device.autoSync ?? true,
  });
  const [saving, setSaving] = useState(false);
  const set = (field: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api(device.id ? "put" : "post", device.id ? `/devices/${device.id}` : "/devices", form);
      toast.success("Device saved");
      onSaved();
    } catch (err) {
      showError(err);
      setSaving(false);
    }
  };
  return (
    <Modal title={device.id ? `Edit ${device.name}` : "Add device"} onClose={onClose}>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <Field label="Device name" hint="Each device needs its own name. You can change it any time."><input className={inputClass} required value={form.name} onChange={set("name")} placeholder="Surat main gate" /></Field>
        <Field label="Serial number" hint="On the device: Menu > System Info > Device Info"><input className={inputClass} required value={form.serialNumber} onChange={set("serialNumber")} /></Field>
        <Field label="Branch">
          <select className={inputClass} required value={form.branchId} onChange={set("branchId")}>
            <option value="">Choose a branch</option>
            {meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}{b.company ? ` (${b.company})` : ""}</option>)}
          </select>
        </Field>
        <Field label="Used for" hint="Choose 'In and out' if the branch has only one device">
          <select className={inputClass} required value={form.direction} onChange={set("direction")}>
            <option value="">Choose</option>
            <option value="IN">Check-in only</option>
            <option value="OUT">Check-out only</option>
            <option value="BOTH">In and out (first and last punch)</option>
          </select>
        </Field>
        <Field label="Manufacturer"><input className={inputClass} value={form.vendor} onChange={set("vendor")} /></Field>
        <Field label="Model"><input className={inputClass} value={form.model} onChange={set("model")} /></Field>
        <Field label="Import punches from" hint="Older punches on the device are not imported"><input type="date" className={inputClass} required value={form.importFrom} onChange={set("importFrom")} /></Field>
        <Field label="Time zone (minutes)" hint="India is 330"><input type="number" className={inputClass} required value={form.timezoneMinutes} onChange={set("timezoneMinutes")} /></Field>
        <Field label="Allowed IPs (optional)" hint="Fixed public IP of the branch. Blocks calls from anywhere else."><input className={inputClass} value={form.allowedIps} onChange={set("allowedIps")} /></Field>
        <label className="flex items-center gap-2 self-center text-sm text-gray-700 dark:text-gray-300">
          <input type="checkbox" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} /> Device is active
        </label>
        <label className="flex items-start gap-2 text-sm text-gray-700 sm:col-span-2 dark:text-gray-300">
          <input type="checkbox" className="mt-1" checked={form.autoSync} onChange={(e) => setForm((f) => ({ ...f, autoSync: e.target.checked }))} />
          <span>Keep all employees on this device<span className="block text-xs text-gray-500">Everyone enrolled on any device is copied here automatically and may punch at this branch.</span></span>
        </label>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
        </div>
      </form>
    </Modal>
  );
};

interface Details {
  users: { id: number; pin: string; nameOnDevice: string | null; isDeviceAdmin: boolean; fingers: number; face: boolean; palm: boolean; employee: { name: string } | null }[];
  uploads: { id: number; createdAt: string; fetched: number; inserted: number; duplicates: number; skippedOld: number; errors: number }[];
}
const DeviceDetails = ({ device, onClose }: { device: Device; onClose: () => void }) => {
  const { data, error, loading } = useLoad<Details>(`/devices/${device.id}`);
  const run = async (action: string, question?: string) => {
    if (question && !(await popup({ tone: "warning", title: "Please confirm", message: question, confirm: "Yes, continue", danger: true }))) return;
    try {
      const { online } = await api<{ online: boolean }>("post", `/devices/${device.id}/command`, { action });
      void popup({
        tone: online ? "success" : "warning",
        title: online ? "Sent to the device" : "The device is offline",
        message: online ? "The device answers within a minute." : "The request is saved and runs when the device is online again.",
      });
    } catch (err) {
      showError(err);
    }
  };
  return (
    <Modal title={device.name} wide onClose={onClose}>
      <div className="mb-5 flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => run("SYNC_NOW")}>Sync now</Button>
        <Button onClick={() => run("REFETCH_PUNCHES")}>Fetch all punches again</Button>
        <Button onClick={() => run("REFETCH_USERS")}>Refresh enrolled users</Button>
        <Button variant="danger" onClick={() => run("REBOOT", `Restart ${device.name}? Nobody can punch for about a minute.`)}>Restart</Button>
      </div>
      <h3 className="mb-2 font-medium text-gray-900 dark:text-white">Enrolled users</h3>
      <div className="mb-5 max-h-72 overflow-y-auto">
        <Table
          rows={data?.users}
          rowKey={(u) => u.id}
          loading={loading}
          error={error}
          empty="No users received from this device yet."
          columns={[
            { title: "User ID", cell: (u) => u.pin },
            { title: "Employee", cell: (u) => u.employee?.name ?? <Badge tone="amber">No matching employee</Badge> },
            { title: "Name on device", cell: (u) => <>{u.nameOnDevice || "-"} {u.isDeviceAdmin && <Badge tone="blue">Device admin</Badge>}</> },
            { title: "Enrolled", cell: bioText },
          ]}
        />
      </div>
      <h3 className="mb-2 font-medium text-gray-900 dark:text-white">Recent uploads</h3>
      <div className="max-h-60 overflow-y-auto">
        <Table
          rows={data?.uploads}
          rowKey={(u) => u.id}
          loading={loading}
          error={error}
          empty="No punches received yet."
          columns={[
            { title: "Received", cell: (u) => dateTime(u.createdAt) },
            { title: "Records", cell: (u) => u.fetched },
            { title: "New", cell: (u) => u.inserted },
            { title: "Duplicates", cell: (u) => u.duplicates },
            { title: "Too old", cell: (u) => u.skippedOld },
            { title: "Unreadable", cell: (u) => u.errors },
          ]}
        />
      </div>
    </Modal>
  );
};
