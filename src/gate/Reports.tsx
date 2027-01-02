import { ReactNode, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import {
  Category, currentRole, dateTime, gate, isGateAdmin, isoDate, label, Named, Page, Site, timeOnly, useDebounced, useLoad,
} from "./lib";
import { Btn, Card, Check, Input, Problem, Select, Table, Tag, useAction, useAsk } from "./ui";

type Count = { name: string; total: number };
type Inside = {
  personKey: string; type: string; name: string; code: string | null; category: string; department: string | null;
  hostName: string | null; site: string; gate: string | null; since: string; overstay: boolean;
};
type Occupancy = {
  updatedAt: string;
  status: { liveCheck: boolean; lastUpdatedAt: string | null; failing: boolean };
  total: number; bySite: Count[]; byCategory: Count[]; byDepartment: Count[]; people: Inside[];
};

const Breakdown = ({ title, rows }: { title: string; rows: Count[] }) => (
  <Card title={title}>
    <ul className="max-h-56 space-y-2 overflow-y-auto text-sm text-gray-800 dark:text-gray-200">
      {rows.map((r) => (
        <li key={r.name} className="flex justify-between gap-3">
          <span className="truncate">{r.name === r.name.toUpperCase() ? label(r.name) : r.name}</span>
          <b className="tabular-nums">{r.total}</b>
        </li>
      ))}
      {!rows.length && <li className="text-gray-500">Nobody inside</li>}
    </ul>
  </Card>
);

export const InsideNow = () => {
  const admin = isGateAdmin(currentRole());
  const sites = useLoad(() => gate.get<Named[]>("/sites"), []);
  const [siteId, setSiteId] = useState("");
  const [text, setText] = useState("");
  const live = useLoad(() => gate.get<Occupancy>("/occupancy", { siteId }), [siteId], 20_000);
  const { ask, dialog } = useAsk();
  const { busy, run } = useAction();
  const data = live.data;
  const q = text.trim().toLowerCase();
  const people = data?.people.filter((p) => !q || `${p.name} ${p.code} ${p.hostName} ${p.department}`.toLowerCase().includes(q));

  const close = async (p: Inside) => {
    const reason = await ask({
      title: `Mark ${p.name} as left?`,
      text: "Use this only when the exit was never scanned. No exit time is added to the register.",
      reason: "required",
      button: "Mark as left",
    });
    if (reason && (await run(() => gate.send("post", "/sessions/close", { personKey: p.personKey, reason: reason.slice(0, 50) }), "Entry closed")))
      void live.reload();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-52">
          <Select aria-label="Site" value={siteId} onChange={(e) => setSiteId(e.target.value)}>
            <option value="">All sites</option>
            {sites.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </div>
        <Btn onClick={live.reload}><RefreshCw size={16} /> Refresh</Btn>
        {data && <span className="text-sm text-gray-500">Updated {timeOnly(data.updatedAt)}</span>}
      </div>
      {admin && data?.status.failing && (
        <Problem text="ERP is not answering, so employee status cannot be checked. Entries need approval until it is back." />
      )}
      <div className={`grid gap-4 md:grid-cols-2 ${admin ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
        <Card title={admin ? "Inside now" : "Visitors inside now"}>
          <p className="text-5xl font-semibold tabular-nums text-gray-900 dark:text-white">{data?.total ?? "–"}</p>
        </Card>
        <Breakdown title="By site" rows={data?.bySite ?? []} />
        <Breakdown title="By category" rows={data?.byCategory ?? []} />
        {admin && <Breakdown title="By department" rows={data?.byDepartment ?? []} />}
      </div>
      <Card title="Who is inside" actions={<Input aria-label="Search" placeholder="Search" value={text} onChange={(e) => setText(e.target.value)} />}>
        <Table
          from={live}
          rows={people}
          rowKey={(p) => p.personKey}
          empty="Nobody is recorded as inside."
          columns={[
            ["Name", (p) => <><b className="font-medium">{p.name}</b><div className="text-xs text-gray-500">{p.code}</div></>],
            ["Type", (p) => label(p.category)],
            ["Department / host", (p) => p.department || p.hostName],
            ["Site and gate", (p) => [p.site, p.gate].filter(Boolean).join(", ")],
            ["Since", (p) => <>{dateTime(p.since)}{p.overstay && <div className="mt-1"><Tag colour="red" text="Over time" /></div>}</>],
            ...(admin ? [["", (p: Inside) => <Btn disabled={busy} onClick={() => close(p)}>Mark as left</Btn>] as [string, (p: Inside) => ReactNode]] : []),
          ]}
        />
      </Card>
      {dialog}
    </div>
  );
};

const today = () => isoDate();
/** What the guard wrote at the exit. */
const GuardNote = ({ text }: { text: string | null }) =>
  text ? <div className="min-w-40 max-w-xs whitespace-pre-wrap break-words">{text}</div> : null;
type Entry = {
  id: string | number; eventNo: string | null; at: string; outcome: string; type: string | null; category: string | null;
  name: string; code: string | null; department: string | null; hostName: string | null; site: string; gate: string | null;
  direction: string; method: string; anomaly: string | null; guard: string; reason: string | null; note: string | null;
};

export const Register = () => {
  const admin = isGateAdmin(currentRole());
  const sites = useLoad(() => (admin ? gate.get<Site[]>("/admin/sites") : gate.get<Named[]>("/sites")), []);
  const categories = useLoad(() => gate.get<Category[]>("/categories"), []);
  const [filter, setFilter] = useState({
    from: today(), to: today(), type: "", direction: "", category: "", siteId: "", gateId: "", outcome: "", anomaly: false, q: "",
  });
  const [page, setPage] = useState(1);
  const settled = useDebounced(filter);
  const list = useLoad(() => gate.get<Page<Entry>>("/register", { ...settled, page }), [settled, page], 30_000);
  const { busy, run } = useAction();
  const change = (part: Partial<typeof filter>) => { setFilter({ ...filter, ...part }); setPage(1); };
  const set = (key: keyof typeof filter) => (e: { target: { value: string } }) => change({ [key]: e.target.value });
  const gates = (sites.data as Partial<Site>[] | undefined)?.find((s) => String(s.id) === filter.siteId)?.gates;

  return (
    <Card
      title="Entry and exit register"
      actions={
        <Btn disabled={busy} onClick={() => run(() => gate.download("/register/export", `gate-register-${filter.from}.csv`, filter))}>
          <Download size={16} /> Export CSV
        </Btn>
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Input aria-label="From date" type="date" value={filter.from} onChange={set("from")} />
        <Input aria-label="To date" type="date" value={filter.to} onChange={set("to")} />
        {admin && (
          <Select aria-label="Type" value={filter.type} onChange={set("type")}>
            <option value="">Employees and visitors</option>
            <option value="EMPLOYEE">Employees</option>
            <option value="VISITOR">Visitors</option>
          </Select>
        )}
        <Select aria-label="Direction" value={filter.direction} onChange={set("direction")}>
          <option value="">In and out</option><option value="IN">In</option><option value="OUT">Out</option>
        </Select>
        <Select aria-label="Category" value={filter.category} disabled={filter.outcome === "DENIED"} onChange={set("category")}>
          <option value="">All categories</option>
          {categories.data?.map((c) => <option key={c.category} value={c.category}>{label(c.category)}</option>)}
        </Select>
        <Select aria-label="Site" value={filter.siteId} onChange={(e) => change({ siteId: e.target.value, gateId: "" })}>
          <option value="">All sites</option>
          {(sites.data as Named[] | undefined)?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        {gates && (
          <Select aria-label="Gate" value={filter.gateId} onChange={set("gateId")}>
            <option value="">All gates</option>
            {gates.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </Select>
        )}
        <Select aria-label="Outcome" value={filter.outcome} onChange={set("outcome")}>
          <option value="">Recorded entries</option><option value="DENIED">Refused scans</option>
        </Select>
        <Input aria-label="Search" placeholder="Name, ID, event, guard" value={filter.q} onChange={set("q")} />
        <div className="self-center">
          <Check title="Only flagged" checked={filter.anomaly} disabled={filter.outcome === "DENIED"} onChange={(e) => change({ anomaly: e.target.checked })} />
        </div>
      </div>
      <Table
        from={list}
        rows={list.data?.rows}
        rowKey={(r) => r.id}
        onPage={setPage}
        empty="No entries for these filters."
        columns={[
          ["Time", (r) => <span className="whitespace-nowrap">{dateTime(r.at)}</span>],
          ["", (r) => (r.outcome === "DENIED" ? <Tag code="DENIED" text={`${label(r.direction)}, refused`} /> : <Tag code={r.direction} />)],
          ["Name", (r) => <><b className="font-medium">{r.name}</b><div className="text-xs text-gray-500">{r.code}</div></>],
          ["Type", (r) => label(r.category ?? r.type)],
          ["Department / host", (r) => r.department || r.hostName],
          ["Site and gate", (r) => [r.site, r.gate].filter(Boolean).join(", ")],
          ["How", (r) => (r.method === "QR" ? "QR" : label(r.method))],
          ["Guard", (r) => r.guard],
          ["Note", (r) => <>{(r.anomaly || r.reason) && <Tag colour={r.reason ? "red" : "amber"} text={label(r.anomaly ?? r.reason)} />}<GuardNote text={r.note} /><div className="text-xs text-gray-500">{r.eventNo}</div></>],
        ]}
      />
    </Card>
  );
};

type Move = {
  id: number; date: string; code: string | null; name: string; department: string | null; site: string; gate: string | null;
  outAt: string; inAt: string | null; minutesOutside: number | null; returnedNextDay: boolean; guard: string; note: string | null;
};
const duration = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`);

export const Movement = () => {
  const sites = useLoad(() => gate.get<Named[]>("/sites"), []);
  const [filter, setFilter] = useState({ from: today(), to: today(), siteId: "", department: "", q: "" });
  const [page, setPage] = useState(1);
  const settled = useDebounced(filter);
  const list = useLoad(() => gate.get<Page<Move>>("/movement", { ...settled, page }), [settled, page]);
  const { busy, run } = useAction();
  const set = (key: keyof typeof filter) => (e: { target: { value: string } }) => {
    setFilter({ ...filter, [key]: e.target.value });
    setPage(1);
  };
  return (
    <Card
      title="Employee movement"
      actions={
        <Btn disabled={busy} onClick={() => run(() => gate.download("/movement/export", `employee-movement-${filter.from}.csv`, filter))}>
          <Download size={16} /> Export CSV
        </Btn>
      }
    >
      <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
        Every time an employee left, and when they came back. This does not change attendance.
      </p>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Input aria-label="From date" type="date" value={filter.from} onChange={set("from")} />
        <Input aria-label="To date" type="date" value={filter.to} onChange={set("to")} />
        <Select aria-label="Site" value={filter.siteId} onChange={set("siteId")}>
          <option value="">All sites</option>
          {sites.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <Input aria-label="Department" placeholder="Department (full name)" value={filter.department} onChange={set("department")} />
        <Input aria-label="Search" placeholder="Name or employee code" value={filter.q} onChange={set("q")} />
      </div>
      <Table
        from={list}
        rows={list.data?.rows}
        rowKey={(r) => r.id}
        onPage={setPage}
        empty="Nobody left in this period."
        columns={[
          ["Date", (r) => <span className="whitespace-nowrap">{r.date}</span>],
          ["Employee", (r) => <><b className="font-medium">{r.name}</b><div className="text-xs text-gray-500">{r.code}</div></>],
          ["Department", (r) => r.department],
          ["Site and gate", (r) => [r.site, r.gate].filter(Boolean).join(", ")],
          ["Out", (r) => timeOnly(r.outAt)],
          ["Back in", (r) => (r.inAt ? (r.returnedNextDay ? dateTime(r.inAt) : timeOnly(r.inAt)) : <Tag text="Not recorded" />)],
          ["Time outside", (r) => (r.minutesOutside === null ? "" : r.returnedNextDay ? "Next day" : duration(r.minutesOutside))],
          ["Guard", (r) => r.guard],
          ["Note", (r) => <GuardNote text={r.note} />],
        ]}
      />
    </Card>
  );
};

type AuditRow = { id: number; actorName: string; action: string; objectType: string; objectId: string | null; details: unknown; createdAt: string };
export const Audit = () => {
  const [range, setRange] = useState({ from: today(), to: today() });
  const [page, setPage] = useState(1);
  const list = useLoad(() => gate.get<Page<AuditRow>>("/audit", { ...range, page }), [range, page]);
  return (
    <Card title="Audit log">
      <div className="mb-4 grid max-w-md grid-cols-2 gap-3">
        <Input aria-label="From date" type="date" value={range.from} onChange={(e) => { setRange({ ...range, from: e.target.value }); setPage(1); }} />
        <Input aria-label="To date" type="date" value={range.to} onChange={(e) => { setRange({ ...range, to: e.target.value }); setPage(1); }} />
      </div>
      <Table
        from={list}
        rows={list.data?.rows}
        rowKey={(r) => r.id}
        onPage={setPage}
        empty="Nothing was changed in this period."
        columns={[
          ["Time", (r) => <span className="whitespace-nowrap">{dateTime(r.createdAt)}</span>],
          ["Who", (r) => r.actorName],
          ["Action", (r) => label(r.action)],
          ["Item", (r) => [r.objectType, r.objectId].filter(Boolean).join(" ")],
          ["Details", (r) => <span className="break-all text-xs text-gray-500">{r.details ? JSON.stringify(r.details) : ""}</span>],
        ]}
      />
    </Card>
  );
};
