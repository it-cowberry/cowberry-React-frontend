import { FormEvent, useState } from "react";
import { Plus } from "lucide-react";
import toast from "react-hot-toast";
import { dateTime, Gate, gate, isoDate, label, Page, photoUrl, Site, smallPhoto, useDebounced, useLoad } from "./lib";
import { Btn, Card, Check, Field, Input, Modal, Photo, Problem, Select, Table, Tag, useAction, useAsk } from "./ui";

// ---------- requests: one-time entries and missed scans ----------
type Request = {
  id: number; personName: string; personCode: string | null; site: string; direction: string; reason: string; status: string;
  createdAt: string; decidedByName: string | null; decisionComment: string | null;
  reasonCodes?: string; requestedByName?: string; validUntil?: string | null; usedAt?: string | null; occurredAt?: string;
};
const RequestList = ({ kind, onChanged }: { kind: "exceptions" | "corrections"; onChanged: () => void }) => {
  const entry = kind === "exceptions";
  const [status, setStatus] = useState("PENDING");
  const [page, setPage] = useState(1);
  const list = useLoad(() => gate.get<Page<Request>>(`/${kind}`, { status, page }), [status, page], 15_000);
  const { ask, dialog } = useAsk();
  const { busy, run } = useAction();
  const decide = async (r: Request, approve: boolean) => {
    const comment = await ask({
      title: `${approve ? "Approve" : "Reject"} for ${r.personName}?`,
      text: approve ? (entry ? "The guard can let this person in once, within 30 minutes unless that limit was changed." : "The missed scan is added to the register as an adjustment.") : undefined,
      reason: approve ? "optional" : "required",
      button: approve ? "Approve" : "Reject",
      danger: !approve,
    });
    if (comment === null) return;
    await run(() => gate.send("post", `/${kind}/${r.id}/decision`, { approve, comment }), approve ? "Approved" : "Rejected");
    void list.reload();
    onChanged();
  };
  return (
    <Card
      title={entry ? "Entry requests from guards" : "Missed scans reported by employees"}
      actions={
        <Select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="PENDING">Pending</option><option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option><option value="">All</option>
        </Select>
      }
    >
      <Table
        from={list}
        rows={list.data?.rows}
        rowKey={(r) => r.id}
        onPage={setPage}
        empty="No requests."
        columns={[
          ["Person", (r) => <><b className="font-medium">{r.personName}</b><div className="text-xs text-gray-500">{r.personCode}</div></>],
          ["Request", (r) => (entry ? `Entry at ${r.site}` : `${label(r.direction)} at ${r.site}, ${dateTime(r.occurredAt)}`)],
          ["Reason", (r) => <>{r.reason}{r.reasonCodes && <div className="mt-1 flex flex-wrap gap-1">{r.reasonCodes.split(",").map((c) => <Tag key={c} text={label(c)} />)}</div>}</>],
          ["Asked", (r) => <>{dateTime(r.createdAt)}<div className="text-xs text-gray-500">{r.requestedByName}</div></>],
          ["Status", (r) => <><Tag code={r.status} text={r.usedAt ? "Used" : undefined} /><div className="text-xs text-gray-500">{[r.decidedByName, r.decisionComment].filter(Boolean).join(": ")}</div></>],
          ["", (r) => r.status === "PENDING" && (
            <span className="flex gap-2">
              <Btn tone="primary" disabled={busy} onClick={() => decide(r, true)}>Approve</Btn>
              <Btn disabled={busy} onClick={() => decide(r, false)}>Reject</Btn>
            </span>
          )],
        ]}
      />
      {dialog}
    </Card>
  );
};
export const Requests = ({ onChanged }: { onChanged: () => void }) => (
  <div className="space-y-4">
    <RequestList kind="exceptions" onChanged={onChanged} />
    <RequestList kind="corrections" onChanged={onChanged} />
  </div>
);

// ---------- employee digital IDs ----------
type SiteRule = { siteId: number; siteName: string; validFrom: string | null; validTo: string | null; startTime: string | null; endTime: string | null };
type Employee = {
  id: number; name: string; employeeCode: string | null; digitalId: string | null; isActive: boolean; department: string | null;
  photo: string | null; photoVerified: boolean; canVerifyPhoto: boolean; isRestricted: boolean; restrictionNote: string | null; sites: SiteRule[];
};
type RuleForm = { siteId: number; validFrom: string; validTo: string; startTime: string; endTime: string };

const SiteAccess = ({ employee, sites, onClose, onSaved }: { employee: Employee; sites: Site[]; onClose: () => void; onSaved: () => void }) => {
  const [rules, setRules] = useState<RuleForm[]>(
    employee.sites.map((s) => ({
      siteId: s.siteId,
      validFrom: s.validFrom ? isoDate(s.validFrom) : "",
      validTo: s.validTo ? isoDate(s.validTo) : "",
      startTime: s.startTime ?? "",
      endTime: s.endTime ?? "",
    })),
  );
  const { busy, run } = useAction();
  const edit = (siteId: number, part: Partial<RuleForm>) => setRules(rules.map((r) => (r.siteId === siteId ? { ...r, ...part } : r)));
  return (
    <Modal title={`Sites for ${employee.name}`} onClose={onClose} wide>
      <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">
        Sites marked “open to all employees” need no entry here. Add one to set dates or hours for this person.
      </p>
      <div className="space-y-3">
        {sites.map((site) => {
          const rule = rules.find((r) => r.siteId === site.id);
          return (
            <div key={site.id} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
              <Check
                title={`${site.name}${site.allowAllEmployees ? " (open to all employees)" : ""}`}
                checked={!!rule}
                onChange={(e) => setRules(e.target.checked
                  ? [...rules, { siteId: site.id, validFrom: "", validTo: "", startTime: "", endTime: "" }]
                  : rules.filter((r) => r.siteId !== site.id))}
              />
              {rule && (
                <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
                  <Field title="From date"><Input type="date" value={rule.validFrom} onChange={(e) => edit(site.id, { validFrom: e.target.value })} /></Field>
                  <Field title="To date"><Input type="date" value={rule.validTo} onChange={(e) => edit(site.id, { validTo: e.target.value })} /></Field>
                  <Field title="Daily from"><Input type="time" value={rule.startTime} onChange={(e) => edit(site.id, { startTime: e.target.value })} /></Field>
                  <Field title="Daily until"><Input type="time" value={rule.endTime} onChange={(e) => edit(site.id, { endTime: e.target.value })} /></Field>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Btn onClick={onClose}>Cancel</Btn>
        <Btn
          tone="primary"
          disabled={busy}
          onClick={async () => {
            if (await run(() => gate.send("put", `/admin/employees/${employee.id}/sites`, { sites: rules }), "Site access saved")) onSaved();
          }}
        >Save</Btn>
      </div>
    </Modal>
  );
};

export const Employees = () => {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const settled = useDebounced(q);
  const list = useLoad(() => gate.get<Page<Employee>>("/admin/employees", { q: settled, filter, page }), [settled, filter, page]);
  const sites = useLoad(() => gate.get<Site[]>("/admin/sites"), []);
  const [siteFor, setSiteFor] = useState<Employee>();
  const { ask, dialog } = useAsk();
  const { busy, run } = useAction();
  const act = async (method: "post" | "put" | "delete", e: Employee, path: string, done: string, body?: unknown) => {
    if (await run(() => gate.send(method, `/admin/employees/${e.id}/${path}`, body), done)) void list.reload();
  };
  const verify = async (e: Employee) => {
    if ((await ask({ title: `Is this photo ${e.name}?`, text: "Guards will compare this photo with the person at the gate.", button: "Yes, verify photo" })) === null) return;
    // Send the picture itself: the address of a profile photo can show another face later.
    const photo = await fetch(photoUrl(e.photo)!).then((r) => (r.ok ? r.blob() : undefined)).catch(() => undefined);
    if (photo) await upload(e, photo);
    else toast.error("This photo could not be copied. Use Upload photo instead.");
  };
  const upload = async (e: Employee, file?: Blob) => {
    if (!file) return;
    const body = new FormData();
    body.append("photo", await smallPhoto(file), "photo.jpg");
    await act("post", e, "photo", "Photo saved and verified", body);
  };
  const restrict = async (e: Employee) => {
    const note = await ask({
      title: e.isRestricted ? `Allow ${e.name} again?` : `Stop gate entry for ${e.name}?`,
      text: e.isRestricted ? undefined : "The guard only sees “Refer to HR”, not your reason.",
      reason: e.isRestricted ? undefined : "required",
      button: e.isRestricted ? "Allow entry" : "Stop entry",
      danger: !e.isRestricted,
    });
    if (note !== null) await act("put", e, "restriction", "Saved", { isRestricted: !e.isRestricted, note });
  };
  const reissue = async (e: Employee) => {
    if ((await ask({ title: `Issue a new digital ID for ${e.name}?`, text: "The old ID stops working, including any printed barcode of it.", button: "Issue new ID", danger: true })) !== null)
      await act("post", e, "reissue-id", "New digital ID issued");
  };

  return (
    <Card title="Employee digital IDs">
      <div className="mb-4 grid gap-3 sm:max-w-xl sm:grid-cols-2">
        <Input aria-label="Search" placeholder="Name, employee code, digital ID" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <Select aria-label="Show" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}>
          <option value="">All active employees</option>
          <option value="no-photo">Photo not verified</option>
          <option value="restricted">Entry stopped</option>
        </Select>
      </div>
      <Table
        from={list}
        rows={list.data?.rows}
        rowKey={(e) => e.id}
        onPage={setPage}
        empty="No employees match."
        columns={[
          ["Employee", (e) => (
            <div className="flex min-w-44 items-center gap-3">
              <Photo src={e.photo} name={e.name} size="h-14 w-14" />
              <div><b className="font-medium">{e.name}</b><div className="text-xs text-gray-500">{[e.employeeCode, e.department].filter(Boolean).join(", ")}</div></div>
            </div>
          )],
          ["Digital ID", (e) => <code className="text-xs">{e.digitalId ?? "Created at first use"}</code>],
          ["Photo", (e) => <Tag colour={e.photoVerified ? "green" : "amber"} text={e.photoVerified ? "Verified" : "Not verified"} />],
          ["Entry", (e) => <><Tag colour={e.isRestricted ? "red" : "green"} text={e.isRestricted ? "Stopped" : "Allowed"} /><div className="max-w-48 text-xs text-gray-500">{e.restrictionNote}</div></>],
          ["Sites", (e) => e.sites.map((s) => s.siteName).join(", ") || "Default"],
          ["", (e) => (
            <div className="flex min-w-72 flex-wrap gap-2">
              {e.canVerifyPhoto && <Btn tone="primary" disabled={busy} onClick={() => verify(e)}>Verify photo</Btn>}
              {e.photoVerified && <Btn disabled={busy} onClick={() => act("delete", e, "photo", "Photo needs a new check")}>Undo photo</Btn>}
              <label className={`inline-flex cursor-pointer items-center whitespace-nowrap rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 ${busy ? "pointer-events-none opacity-50" : ""}`}>
                Upload photo
                <input type="file" accept="image/*" className="sr-only" onChange={(ev) => { void upload(e, ev.target.files?.[0]); ev.target.value = ""; }} />
              </label>
              <Btn disabled={!sites.data} onClick={() => setSiteFor(e)}>Sites</Btn>
              <Btn disabled={busy} onClick={() => restrict(e)}>{e.isRestricted ? "Allow entry" : "Stop entry"}</Btn>
              <Btn disabled={busy} onClick={() => reissue(e)}>New ID</Btn>
            </div>
          )],
        ]}
      />
      {siteFor && sites.data && (
        <SiteAccess employee={siteFor} sites={sites.data} onClose={() => setSiteFor(undefined)} onSaved={() => { setSiteFor(undefined); void list.reload(); }} />
      )}
      {dialog}
    </Card>
  );
};

// ---------- watchman and receptionist logins ----------
type Staff = {
  id: number; name: string; email: string; mobileNo: string | null; employeeCode: string | null; isActiveEmployee: boolean;
  role: string; gates: { id: number; name: string }[];
};
const StaffForm = ({ staff, sites, onClose, onSaved }: { staff?: Staff; sites: Site[]; onClose: () => void; onSaved: () => void }) => {
  const [form, setForm] = useState({
    role: staff?.role ?? "watchman", name: staff?.name ?? "", email: staff?.email ?? "", mobileNo: staff?.mobileNo ?? "",
    employeeCode: staff?.employeeCode ?? "", password: "",
  });
  const [gateIds, setGateIds] = useState<number[]>(staff?.gates.map((g) => g.id) ?? []);
  const { busy, run } = useAction();
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const watchman = form.role === "watchman";
  const gates = sites.flatMap((s) => s.gates.map((g) => ({ ...g, title: `${g.name}, ${s.name}` })));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = { ...form, gateIds: watchman ? gateIds : [] };
    const saved = await run(
      () => (staff ? gate.send("put", `/admin/staff/${staff.id}`, body) : gate.send("post", "/admin/staff", body)),
      staff ? "Login updated" : "Login created",
    );
    if (saved) onSaved();
  };
  return (
    <Modal title={staff ? `Edit ${staff.name}` : "New gate login"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" autoComplete="off">
        {!staff && (
          <Field title="Role">
            <Select value={form.role} onChange={set("role")}>
              <option value="watchman">Watchman (mobile app)</option>
              <option value="receptionist">Receptionist (this website)</option>
            </Select>
          </Field>
        )}
        <Field title="Name"><Input required maxLength={120} value={form.name} onChange={set("name")} /></Field>
        <Field title="Email (used to log in)"><Input required type="email" disabled={!!staff} value={form.email} onChange={set("email")} /></Field>
        <Field title={staff ? "New password (leave empty to keep)" : "Password"} hint="At least 8 characters. Changing it signs the person out.">
          <Input type="password" autoComplete="new-password" required={!staff} minLength={8} value={form.password} onChange={set("password")} />
        </Field>
        <Field title="Mobile (optional)"><Input type="tel" value={form.mobileNo} onChange={set("mobileNo")} /></Field>
        {!staff && <Field title="Employee code (optional)"><Input value={form.employeeCode} onChange={set("employeeCode")} /></Field>}
        {watchman && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-300">Gates this watchman works at</legend>
            <div className="space-y-2">
              {gates.map((g) => (
                <Check key={g.id} title={g.title} checked={gateIds.includes(g.id)}
                  onChange={(e) => setGateIds(e.target.checked ? [...gateIds, g.id] : gateIds.filter((id) => id !== g.id))} />
              ))}
              {!gates.length && <Problem text="Add a site and a gate in Setup first." />}
            </div>
          </fieldset>
        )}
        <div className="flex justify-end gap-2">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn type="submit" tone="primary" disabled={busy || (watchman && !gateIds.length)}>{staff ? "Save" : "Create login"}</Btn>
        </div>
      </form>
    </Modal>
  );
};
export const Logins = () => {
  const list = useLoad(() => gate.get<Staff[]>("/admin/staff"), []);
  const sites = useLoad(() => gate.get<Site[]>("/admin/sites"), []);
  const [form, setForm] = useState<{ staff?: Staff }>();
  const { ask, dialog } = useAsk();
  const { busy, run } = useAction();
  const toggle = async (s: Staff) => {
    const off = s.isActiveEmployee;
    if ((await ask({ title: off ? `Switch off ${s.name}'s login?` : `Switch on ${s.name}'s login?`, text: off ? "They are signed out and cannot log in. Past records stay." : undefined, button: off ? "Switch off" : "Switch on", danger: off })) === null) return;
    if (await run(() => gate.send("put", `/admin/staff/${s.id}`, { isActive: !off }), "Saved")) void list.reload();
  };
  return (
    <Card title="Watchman and receptionist logins" actions={<Btn tone="primary" disabled={!sites.data} onClick={() => setForm({})}><Plus size={16} /> New login</Btn>}>
      <Table
        from={list}
        rows={list.data}
        rowKey={(s) => s.id}
        empty="No gate logins yet. Create the first one."
        columns={[
          ["Name", (s) => <><b className="font-medium">{s.name}</b><div className="text-xs text-gray-500">{s.email}</div></>],
          ["Role", (s) => label(s.role.toUpperCase())],
          ["Gates", (s) => s.gates.map((g) => g.name).join("; ")],
          ["Mobile", (s) => s.mobileNo],
          ["Login", (s) => <Tag colour={s.isActiveEmployee ? "green" : "grey"} text={s.isActiveEmployee ? "On" : "Off"} />],
          ["", (s) => <span className="flex gap-2"><Btn disabled={!sites.data} onClick={() => setForm({ staff: s })}>Edit</Btn><Btn disabled={busy} onClick={() => toggle(s)}>{s.isActiveEmployee ? "Switch off" : "Switch on"}</Btn></span>],
        ]}
      />
      {form && sites.data && <StaffForm staff={form.staff} sites={sites.data} onClose={() => setForm(undefined)} onSaved={() => { setForm(undefined); void list.reload(); }} />}
      {dialog}
    </Card>
  );
};

// ---------- sites, gates and approval rules ----------
const SiteForm = ({ site, onClose, onSaved }: { site?: Site; onClose: () => void; onSaved: () => void }) => {
  const [form, setForm] = useState({
    name: site?.name ?? "", code: site?.code ?? "", address: site?.address ?? "", isActive: site?.isActive ?? true,
    allowAllEmployees: site?.allowAllEmployees ?? true, requireVerifiedPhoto: site?.requireVerifiedPhoto ?? true,
  });
  const { busy, run } = useAction();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(() => gate.send(site ? "put" : "post", `/admin/sites${site ? `/${site.id}` : ""}`, form), "Site saved")) onSaved();
  };
  return (
    <Modal title={site ? `Edit ${site.name}` : "New site"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field title="Name"><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field title="Short code"><Input required maxLength={20} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
        <Field title="Address (optional)"><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
        <Check title="Open to all active employees" checked={form.allowAllEmployees} onChange={(e) => setForm({ ...form, allowAllEmployees: e.target.checked })} />
        <Check title="Employee photo must be verified by HR before entry" checked={form.requireVerifiedPhoto} onChange={(e) => setForm({ ...form, requireVerifiedPhoto: e.target.checked })} />
        <Check title="Site is in use" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
        <div className="flex justify-end gap-2"><Btn onClick={onClose}>Cancel</Btn><Btn type="submit" tone="primary" disabled={busy}>Save</Btn></div>
      </form>
    </Modal>
  );
};
const GateForm = ({ site, item, onClose, onSaved }: { site: Site; item?: Gate; onClose: () => void; onSaved: () => void }) => {
  const [form, setForm] = useState({ name: item?.name ?? "", code: item?.code ?? "", isActive: item?.isActive ?? true, allowStaticId: item?.allowStaticId ?? false });
  const { busy, run } = useAction();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(() => gate.send(item ? "put" : "post", `/admin/gates${item ? `/${item.id}` : ""}`, { ...form, siteId: site.id }), "Gate saved")) onSaved();
  };
  return (
    <Modal title={item ? `Edit ${item.name}` : `New gate at ${site.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field title="Name"><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field title="Short code"><Input required maxLength={20} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
        <Check
          title="Accept printed ID card barcodes without approval. Less safe: a copied card also works, so the photo check is the only protection."
          checked={form.allowStaticId}
          onChange={(e) => setForm({ ...form, allowStaticId: e.target.checked })}
        />
        <Check title="Gate is in use" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
        <div className="flex justify-end gap-2"><Btn onClick={onClose}>Cancel</Btn><Btn type="submit" tone="primary" disabled={busy}>Save</Btn></div>
      </form>
    </Modal>
  );
};

type Policy = { category: string; hostCanApprove: boolean; approverRoles: string; maxValidityDays: number; requirePhoto: boolean; requireSafetyAck: boolean };
const APPROVERS: Record<string, string> = {
  hr: "HR", hrmanager: "HR manager", admin: "Admin", superadmin: "Super admin",
  headofdepartment: "Head of department", zonalmanager: "Zonal manager", manager: "Manager",
};
const PolicyForm = ({ policy, onClose, onSaved }: { policy: Policy; onClose: () => void; onSaved: () => void }) => {
  const [form, setForm] = useState({ ...policy, maxValidityDays: String(policy.maxValidityDays) });
  const [roles, setRoles] = useState(policy.approverRoles.split(",").filter(Boolean));
  const { busy, run } = useAction();
  const options = [...new Set([...Object.keys(APPROVERS), ...roles])];
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = { ...form, maxValidityDays: Number(form.maxValidityDays), approverRoles: roles };
    if (await run(() => gate.send("put", `/admin/policies/${policy.category}`, body), "Rule saved")) onSaved();
  };
  return (
    <Modal title={`Rule for ${label(policy.category).toLowerCase()} passes`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Check title="The employee being visited can approve" checked={form.hostCanApprove} onChange={(e) => setForm({ ...form, hostCanApprove: e.target.checked })} />
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-300">Roles that can approve</legend>
          <div className="grid grid-cols-2 gap-2">
            {options.map((r) => (
              <Check key={r} title={APPROVERS[r] ?? r} checked={roles.includes(r)} onChange={(e) => setRoles(e.target.checked ? [...roles, r] : roles.filter((x) => x !== r))} />
            ))}
          </div>
        </fieldset>
        <Field title="Longest pass, in days"><Input required type="number" min={1} max={730} value={form.maxValidityDays} onChange={(e) => setForm({ ...form, maxValidityDays: e.target.value })} /></Field>
        <Check title="Visitor photo is needed" checked={form.requirePhoto} onChange={(e) => setForm({ ...form, requirePhoto: e.target.checked })} />
        <Check title="Visitor must accept safety instructions at the gate" checked={form.requireSafetyAck} onChange={(e) => setForm({ ...form, requireSafetyAck: e.target.checked })} />
        <div className="flex justify-end gap-2"><Btn onClick={onClose}>Cancel</Btn><Btn type="submit" tone="primary" disabled={busy || !roles.length}>Save</Btn></div>
      </form>
    </Modal>
  );
};

export const Setup = () => {
  const sites = useLoad(() => gate.get<Site[]>("/admin/sites"), []);
  const policies = useLoad(() => gate.get<Policy[]>("/admin/policies"), []);
  const [siteForm, setSiteForm] = useState<{ site?: Site }>();
  const [gateForm, setGateForm] = useState<{ site: Site; item?: Gate }>();
  const [policyForm, setPolicyForm] = useState<Policy>();
  const saved = () => { setSiteForm(undefined); setGateForm(undefined); setPolicyForm(undefined); void sites.reload(); void policies.reload(); };
  return (
    <div className="space-y-4">
      <Card title="Sites and gates" actions={<Btn tone="primary" onClick={() => setSiteForm({})}><Plus size={16} /> New site</Btn>}>
        <Table
          from={sites}
          rows={sites.data}
          rowKey={(s) => s.id}
          empty="Start here: add your first site, then its gates."
          columns={[
            ["Site", (s) => <><b className="font-medium">{s.name}</b><div className="text-xs text-gray-500">{[s.code, s.address].filter(Boolean).join(", ")}</div></>],
            ["Gates", (s) => (
              <div className="flex flex-wrap gap-2">
                {s.gates.map((g) => <Btn key={g.id} onClick={() => setGateForm({ site: s, item: g })}>{g.name}{!g.isActive && " (off)"}</Btn>)}
                <Btn onClick={() => setGateForm({ site: s })}><Plus size={14} /> Gate</Btn>
              </div>
            )],
            ["Employees", (s) => (s.allowAllEmployees ? "All active" : "Only those added")],
            ["Photo check", (s) => (s.requireVerifiedPhoto ? "Verified photo needed" : "Not needed")],
            ["Status", (s) => <Tag colour={s.isActive ? "green" : "grey"} text={s.isActive ? "In use" : "Off"} />],
            ["", (s) => <Btn onClick={() => setSiteForm({ site: s })}>Edit</Btn>],
          ]}
        />
      </Card>
      <Card title="Visitor approval rules">
        <Table
          from={policies}
          rows={policies.data}
          rowKey={(p) => p.category}
          empty="No rules found."
          columns={[
            ["Category", (p) => <b className="font-medium">{label(p.category)}</b>],
            ["Who approves", (p) => [p.hostCanApprove && "Host", ...p.approverRoles.split(",").map((r) => APPROVERS[r] ?? r)].filter(Boolean).join(", ")],
            ["Longest pass", (p) => `${p.maxValidityDays} day(s)`],
            ["Photo", (p) => (p.requirePhoto ? "Needed" : "Optional")],
            ["Safety", (p) => (p.requireSafetyAck ? "Must accept" : "")],
            ["", (p) => <Btn onClick={() => setPolicyForm(p)}>Edit</Btn>],
          ]}
        />
      </Card>
      {siteForm && <SiteForm site={siteForm.site} onClose={() => setSiteForm(undefined)} onSaved={saved} />}
      {gateForm && <GateForm {...gateForm} onClose={() => setGateForm(undefined)} onSaved={saved} />}
      {policyForm && <PolicyForm policy={policyForm} onClose={() => setPolicyForm(undefined)} onSaved={saved} />}
    </div>
  );
};
