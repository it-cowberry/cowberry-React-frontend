import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import toast from "react-hot-toast";
import { Badge, Button, Field, Meta, Modal, Table, api, inputClass, showError, useLoad } from "./shared";

interface Geofence {
  id: number;
  name: string;
  address: string | null;
  branchId: number | null;
  branch: { name: string } | null;
  latitude: string;
  longitude: string;
  radiusMeters: number;
  activeFrom: string | null;
  activeTo: string | null;
  isActive: boolean;
  _count: { employees: number };
}

export default function LocationsTab({ meta, onChange }: { meta: Meta; onChange: () => void }) {
  const { data, error, loading, reload } = useLoad<Geofence[]>("/geofences");
  const [editing, setEditing] = useState<Partial<Geofence> | null>(null);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-600 dark:text-gray-400">Employees with a location can check in or out on mobile only inside it. Assign locations in Employee access.</p>
        <Button variant="primary" onClick={() => setEditing({})}>Add location</Button>
      </div>
      <Table
        rows={data ?? undefined}
        rowKey={(g) => g.id}
        loading={loading}
        error={error}
        empty="No locations yet."
        columns={[
          { title: "Location", cell: (g) => <><b className="font-medium">{g.name}</b><div className="text-xs text-gray-500">{g.address}</div></> },
          { title: "Branch", cell: (g) => g.branch?.name ?? "-" },
          { title: "Radius", cell: (g) => `${g.radiusMeters} m` },
          { title: "Active dates", cell: (g) => (g.activeFrom || g.activeTo ? `${g.activeFrom ?? "..."} to ${g.activeTo ?? "..."}` : "Always") },
          { title: "Employees", cell: (g) => g._count.employees },
          { title: "Status", cell: (g) => (g.isActive ? <Badge tone="green">Active</Badge> : <Badge>Switched off</Badge>) },
          { title: "", cell: (g) => <Button onClick={() => setEditing(g)}>Edit</Button> },
        ]}
      />
      {editing && <LocationForm meta={meta} geofence={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); onChange(); }} />}
    </>
  );
}

const LocationForm = ({ meta, geofence, onClose, onSaved }: { meta: Meta; geofence: Partial<Geofence>; onClose: () => void; onSaved: () => void }) => {
  const [form, setForm] = useState({
    name: geofence.name ?? "",
    address: geofence.address ?? "",
    branchId: geofence.branchId ? String(geofence.branchId) : "",
    latitude: geofence.latitude ? String(Number(geofence.latitude)) : "",
    longitude: geofence.longitude ? String(Number(geofence.longitude)) : "",
    radiusMeters: String(geofence.radiusMeters ?? 150),
    activeFrom: geofence.activeFrom ?? "",
    activeTo: geofence.activeTo ?? "",
    isActive: geofence.isActive ?? true,
  });
  const [saving, setSaving] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const circle = useRef<L.Circle | null>(null);
  const set = (field: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [field]: e.target.value }));

  useEffect(() => {
    if (!box.current) return;
    const created = L.map(box.current).setView([22.5, 78.9], 4);
    map.current = created;
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "&copy; OpenStreetMap contributors", maxZoom: 19 }).addTo(created);
    created.on("click", ({ latlng }) =>
      setForm((f) => ({ ...f, latitude: latlng.lat.toFixed(6), longitude: latlng.wrap().lng.toFixed(6) })),
    );
    return () => {
      created.remove();
      map.current = null;
      circle.current = null;
    };
  }, []);

  useEffect(() => {
    const lat = Number(form.latitude), lng = Number(form.longitude), radius = Number(form.radiusMeters);
    const valid = form.latitude !== "" && form.longitude !== "" && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && radius > 0;
    if (!map.current || !valid) return;
    const isFirst = !circle.current;
    circle.current?.remove();
    circle.current = L.circle([lat, lng], { radius, color: "#2563eb" }).addTo(map.current);
    if (isFirst || !map.current.getBounds().contains([lat, lng])) map.current.fitBounds(circle.current.getBounds(), { maxZoom: 17 });
  }, [form.latitude, form.longitude, form.radiusMeters]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api(geofence.id ? "put" : "post", geofence.id ? `/geofences/${geofence.id}` : "/geofences", form);
      toast.success("Location saved");
      onSaved();
    } catch (err) {
      showError(err);
      setSaving(false);
    }
  };
  return (
    <Modal title={geofence.id ? `Edit ${geofence.name}` : "Add location"} wide onClose={onClose}>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <div ref={box} className="h-64 w-full rounded-lg" style={{ zIndex: 0 }} />
          <p className="mt-1 text-xs text-gray-500">Click on the map to set the centre, or type the coordinates.</p>
        </div>
        <Field label="Name"><input className={inputClass} required value={form.name} onChange={set("name")} placeholder="Surat office" /></Field>
        <Field label="Address"><input className={inputClass} value={form.address} onChange={set("address")} /></Field>
        <Field label="Latitude"><input className={inputClass} required inputMode="decimal" value={form.latitude} onChange={set("latitude")} /></Field>
        <Field label="Longitude"><input className={inputClass} required inputMode="decimal" value={form.longitude} onChange={set("longitude")} /></Field>
        <Field label="Radius in metres" hint="20 to 20,000"><input type="number" min={20} max={20000} className={inputClass} required value={form.radiusMeters} onChange={set("radiusMeters")} /></Field>
        <Field label="Branch">
          <select className={inputClass} value={form.branchId} onChange={set("branchId")}>
            <option value="">No branch</option>
            {meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </Field>
        <Field label="Active from (optional)"><input type="date" className={inputClass} value={form.activeFrom} onChange={set("activeFrom")} /></Field>
        <Field label="Active to (optional)"><input type="date" className={inputClass} value={form.activeTo} onChange={set("activeTo")} /></Field>
        <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
          <input type="checkbox" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} /> Location is active
        </label>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
        </div>
      </form>
    </Modal>
  );
};
