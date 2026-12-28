import { FormEvent, ReactNode, useState } from "react";
import { Copy, Plus } from "lucide-react";
import toast from "react-hot-toast";
import {
  Category, currentRole, dateTime, DAYS, fromInput, gate, isGateAdmin, isReceptionist, label, Named, Page,
  timeOnly, toInput, useDebounced, useLoad, Visit,
} from "./lib";
import { Btn, Card, Check, Field, Input, Modal, Photo, Select, Table, Tag, useAction, useAsk } from "./ui";

const STATUSES = ["INVITED", "PENDING_APPROVAL", "APPROVED", "CHECKED_IN", "CLOSED", "REJECTED", "CANCELLED", "REVOKED", "EXPIRED"];
type Link = { link: string; emailStatus: string };

const HostPicker = ({ value, onPick }: { value?: Named; onPick: (host?: Named) => void }) => {
  const [text, setText] = useState("");
  const q = useDebounced(text.trim());
  const hosts = useLoad<(Named & { department: string | null })[]>(
    () => (q.length < 2 ? Promise.resolve([]) : gate.get("/hosts", { q })),
    [q],
  );
  if (value)
    return (
      <div className="flex items-center justify-between rounded-lg border border-gray-300 px-3 py-1.5 text-sm dark:border-gray-600">
        <span className="truncate text-gray-900 dark:text-gray-100">{value.name}</span>
        <button type="button" className="text-lantern-blue-600" onClick={() => onPick(undefined)}>Change</button>
      </div>
    );
  return (
    <div>
      <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a name or employee code" />
      {q.length >= 2 && (
        <ul className="mt-1 max-h-44 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700">
          {hosts.data?.map((host) => (
            <li key={host.id}>
              <button
                type="button"
                onClick={() => onPick(host)}
                className="w-full px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                {host.name} <span className="text-gray-500">{host.department}</span>
              </button>
            </li>
          ))}
          {!hosts.data?.length && (
            <li className="px-3 py-2 text-sm text-gray-500">{hosts.loading ? "Searching…" : "No employee found"}</li>
          )}
        </ul>
      )}
    </div>
  );
};

const VisitForm = ({ visit, onClose, onSaved }: { visit?: Visit; onClose: () => void; onSaved: (link?: Link) => void }) => {
  const role = currentRole();
  const onBehalf = isGateAdmin(role) || isReceptionist(role);
  const sites = useLoad(() => gate.get<Named[]>("/sites"), []);
  const categories = useLoad(() => gate.get<Category[]>("/categories"), []);
  const { busy, run } = useAction();
  const [host, setHost] = useState<Named>();
  const [form, setForm] = useState(() => {
    const start = visit?.validFrom ?? new Date();
    return {
      name: visit?.name ?? "",
      mobile: visit?.mobile ?? "",
      email: visit?.email ?? "",
      organisation: visit?.organisation ?? "",
      category: visit?.category ?? "VISITOR",
      purpose: visit?.purpose ?? "",
      area: visit?.area ?? "",
      siteId: visit ? String(visit.site.id) : "",
      passType: visit?.passType ?? "ONE_TIME",
      validFrom: toInput(start),
      validTo: toInput(visit?.validTo ?? new Date(Date.now() + 8 * 3_600_000)),
      startTime: visit?.startTime ?? "",
      endTime: visit?.endTime ?? "",
      escortRequired: visit?.escortRequired ?? false,
    };
  });
  const [days, setDays] = useState<string[]>(visit?.days?.split(",") ?? []);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const rule = categories.data?.find((c) => c.category === form.category);
  const siteId = form.siteId || (sites.data?.length === 1 ? String(sites.data[0].id) : "");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = {
      ...form,
      siteId,
      hostUserId: host?.id,
      days: days.map(Number),
      validFrom: fromInput(form.validFrom),
      validTo: fromInput(form.validTo),
    };
    void run(async () => {
      if (visit) {
        await gate.send("put", `/visits/${visit.id}`, body);
        onSaved();
      } else onSaved(await gate.send<Link>("post", "/visits", body));
    }, visit ? "Invitation updated" : "Invitation created");
  };

  return (
    <Modal title={visit ? `Edit ${visit.passNo}` : "Invite a visitor"} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-4">
        {!visit && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field title="Visitor name"><Input required maxLength={120} value={form.name} onChange={set("name")} /></Field>
            <Field title="Mobile number"><Input required type="tel" value={form.mobile} onChange={set("mobile")} /></Field>
            <Field title="Email (optional)" hint="The pass link is sent here, and the visitor confirms it with a code.">
              <Input type="email" value={form.email} onChange={set("email")} />
            </Field>
            <Field title="Company (optional)"><Input maxLength={150} value={form.organisation} onChange={set("organisation")} /></Field>
            <Field title="Category">
              <Select value={form.category} onChange={set("category")}>
                {categories.data?.map((c) => <option key={c.category} value={c.category}>{label(c.category)}</option>)}
              </Select>
            </Field>
            <Field title="Site">
              <Select required value={siteId} onChange={set("siteId")}>
                <option value="">Choose a site</option>
                {sites.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
            {onBehalf && (
              <Field title="Employee being visited" hint={isReceptionist(role) ? undefined : "Leave empty if the visitor is yours."}>
                <HostPicker value={host} onPick={setHost} />
              </Field>
            )}
            <Field title="Pass type">
              <Select value={form.passType} onChange={set("passType")}>
                <option value="ONE_TIME">One visit</option>
                <option value="RECURRING">Repeated visits</option>
              </Select>
            </Field>
          </div>
        )}
        <Field title="Purpose"><Input required maxLength={500} value={form.purpose} onChange={set("purpose")} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field title="From (India time)">
            <Input required type="datetime-local" value={form.validFrom} onChange={set("validFrom")} />
          </Field>
          <Field title="To (India time)" hint={rule && `${label(rule.category)} passes last ${rule.maxValidityDays} day(s) at most.`}>
            <Input required type="datetime-local" value={form.validTo} onChange={set("validTo")} />
          </Field>
          {form.passType === "RECURRING" && (
            <>
              <Field title="Daily from (optional)"><Input type="time" value={form.startTime} onChange={set("startTime")} /></Field>
              <Field title="Daily until (optional)"><Input type="time" value={form.endTime} onChange={set("endTime")} /></Field>
            </>
          )}
          <Field title="Area (optional)"><Input maxLength={150} value={form.area} onChange={set("area")} /></Field>
        </div>
        {form.passType === "RECURRING" && (
          <div className="flex flex-wrap gap-4">
            {DAYS.map((day, i) => (
              <Check
                key={day}
                title={day}
                checked={days.includes(String(i))}
                onChange={(e) => setDays(e.target.checked ? [...days, String(i)] : days.filter((d) => d !== String(i)))}
              />
            ))}
            <span className="text-xs text-gray-500">No day ticked means every day.</span>
          </div>
        )}
        {!visit && (
          <Check
            title="An escort is required"
            checked={form.escortRequired}
            onChange={(e) => setForm({ ...form, escortRequired: e.target.checked })}
          />
        )}
        <div className="flex justify-end gap-2">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn type="submit" tone="primary" disabled={busy}>{visit ? "Save" : "Create invitation"}</Btn>
        </div>
      </form>
    </Modal>
  );
};

const LinkDialog = ({ result, onClose }: { result: Link; onClose: () => void }) => (
  <Modal title="Visitor pass link" onClose={onClose}>
    <p className="mb-3 text-sm text-gray-600 dark:text-gray-300">
      {result.emailStatus === "SENT"
        ? "The link was emailed to the visitor. You can also share it yourself."
        : result.emailStatus === "FAILED"
          ? "The email could not be sent. Share this link with the visitor."
          : "No email was sent. Share this link with the visitor."}{" "}
      It is shown only once; you can create a new one later.
    </p>
    <div className="flex gap-2">
      <Input readOnly value={result.link} onFocus={(e) => e.target.select()} />
      <Btn
        tone="primary"
        onClick={() =>
          navigator.clipboard
            ? navigator.clipboard.writeText(result.link).then(() => toast.success("Link copied"), () => toast.error("Select the link and copy it."))
            : toast.error("Select the link and copy it.")
        }
      >
        <Copy size={16} /> Copy
      </Btn>
    </div>
  </Modal>
);

const Fact = ({ title, children }: { title: string; children: ReactNode }) =>
  children ? (
    <div className="min-w-0">
      <dt className="text-xs text-gray-500 dark:text-gray-400">{title}</dt>
      <dd className="break-words text-sm text-gray-900 dark:text-gray-100">{children}</dd>
    </div>
  ) : null;

const VisitDetail = ({ visit, onClose, onChanged, onEdit, onLink }: {
  visit: Visit; onClose: () => void; onChanged: () => void; onEdit: () => void; onLink: (link: Link) => void;
}) => {
  const { busy, run } = useAction();
  const { ask, dialog } = useAsk();
  const done = () => { onChanged(); onClose(); };

  const decide = async (approve: boolean) => {
    const comment = await ask({
      title: approve ? `Approve ${visit.name}?` : `Reject ${visit.name}?`,
      reason: approve ? "optional" : "required",
      button: approve ? "Approve" : "Reject",
      danger: !approve,
    });
    if (comment === null) return;
    if (await run(() => gate.send("post", `/visits/${visit.id}/decision`, { approve, comment }), approve ? "Visit approved" : "Visit rejected")) done();
  };
  const withdraw = async () => {
    const comment = await ask({ title: "Cancel this visit?", text: "The visitor's QR code stops working for entry.", reason: "optional", button: "Cancel visit", danger: true });
    if (comment === null) return;
    if (await run(() => gate.send("post", `/visits/${visit.id}/withdraw`, { comment }), "Visit cancelled")) done();
  };
  const block = async () => {
    const isBlocked = !visit.isBlocked;
    const reason = await ask({
      title: isBlocked ? `Block ${visit.name}?` : `Unblock ${visit.name}?`,
      text: isBlocked ? "This person will be refused at every gate and cannot be invited." : undefined,
      reason: isBlocked ? "required" : undefined,
      button: isBlocked ? "Block" : "Unblock",
      danger: isBlocked,
    });
    if (reason === null) return;
    if (await run(() => gate.send("put", `/visits/${visit.id}/block`, { isBlocked, reason }), isBlocked ? "Visitor blocked" : "Visitor unblocked")) done();
  };
  const open = ["INVITED", "PENDING_APPROVAL", "APPROVED"].includes(visit.status);

  return (
    <Modal title={visit.name} onClose={onClose} wide>
      <div className="flex flex-col gap-5 sm:flex-row">
        <Photo src={visit.photo} name={visit.name} size="h-36 w-36 text-4xl" />
        <dl className="grid flex-1 grid-cols-2 gap-3">
          <Fact title="Status"><Tag code={visit.status} /></Fact>
          <Fact title="Pass">{visit.passNo}</Fact>
          <Fact title="Mobile">{visit.mobile}</Fact>
          <Fact title="Email">{visit.email && `${visit.email}${visit.contactVerified ? " (verified)" : ""}`}</Fact>
          <Fact title="Company">{visit.organisation}</Fact>
          <Fact title="Category">{label(visit.category)}</Fact>
          <Fact title="Host">{visit.hostName}</Fact>
          <Fact title="Site">{visit.site.name}</Fact>
          <Fact title="Area">{visit.area}</Fact>
          <Fact title="From">{dateTime(visit.validFrom)}</Fact>
          <Fact title="To">{dateTime(visit.validTo)}</Fact>
          <Fact title="Days">{visit.days?.split(",").map((d) => DAYS[Number(d)]).join(", ")}</Fact>
          <Fact title="Daily hours">{visit.startTime && `${visit.startTime} to ${visit.endTime}`}</Fact>
          <Fact title="ID">{visit.idLast4 && `${visit.idType ?? "ID"} ending ${visit.idLast4}`}</Fact>
          <Fact title="Created by">{visit.createdByName && `${visit.createdByName}${visit.source === "WALK_IN" ? " (walk-in)" : ""}`}</Fact>
          <Fact title="Decided by">{visit.decidedByName && `${visit.decidedByName}, ${dateTime(visit.decidedAt)}`}</Fact>
          <Fact title="Comment">{visit.decisionComment}</Fact>
          <Fact title="Escort">{visit.escortRequired && "Required"}</Fact>
        </dl>
      </div>
      <p className="mt-4 text-sm text-gray-800 dark:text-gray-200"><b>Purpose:</b> {visit.purpose}</p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        {visit.isBlocked !== undefined && <Btn disabled={busy} onClick={block}>{visit.isBlocked ? "Unblock visitor" : "Block visitor"}</Btn>}
        {visit.canManage && visit.status === "INVITED" && <Btn onClick={onEdit}>Edit</Btn>}
        {visit.canManage && visit.source !== "WALK_IN" && (open || visit.status === "CHECKED_IN") && (
          <Btn disabled={busy} onClick={() => run(async () => onLink(await gate.send<Link>("post", `/visits/${visit.id}/link`)))}>New link</Btn>
        )}
        {visit.canManage && (open || (visit.status === "CHECKED_IN" && visit.passType === "RECURRING")) && (
          <Btn disabled={busy} onClick={withdraw}>Cancel visit</Btn>
        )}
        {visit.canDecide && (
          <>
            <Btn tone="danger" disabled={busy} onClick={() => decide(false)}>Reject</Btn>
            <Btn tone="primary" disabled={busy} onClick={() => decide(true)}>Approve</Btn>
          </>
        )}
      </div>
      {dialog}
    </Modal>
  );
};

const Visitors = ({ approvals = false, onChanged }: { approvals?: boolean; onChanged?: () => void }) => {
  const sites = useLoad(() => gate.get<Named[]>("/sites"), []);
  const categories = useLoad(() => gate.get<Category[]>("/categories"), []);
  const [filter, setFilter] = useState({ q: "", status: "", category: "", siteId: "", from: "", to: "" });
  const [page, setPage] = useState(1);
  const settled = useDebounced(filter);
  const list = useLoad(
    () => gate.get<Page<Visit>>("/visits", { ...settled, page, scope: approvals ? "approvals" : undefined }),
    [settled, page, approvals],
    30_000,
  );
  const [open, setOpen] = useState<Visit>();
  const [form, setForm] = useState<{ visit?: Visit }>();
  const [link, setLink] = useState<Link>();
  const set = (key: keyof typeof filter) => (e: { target: { value: string } }) => {
    setFilter({ ...filter, [key]: e.target.value });
    setPage(1);
  };
  const changed = () => { void list.reload(); onChanged?.(); };

  return (
    <Card
      title={approvals ? "Waiting for your approval" : "Visitors"}
      actions={!approvals && <Btn tone="primary" onClick={() => setForm({})}><Plus size={16} /> Invite a visitor</Btn>}
    >
      {!approvals && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Input aria-label="Search" placeholder="Name, pass, mobile, host" value={filter.q} onChange={set("q")} />
          <Select aria-label="Status" value={filter.status} onChange={set("status")}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
          </Select>
          <Select aria-label="Category" value={filter.category} onChange={set("category")}>
            <option value="">All categories</option>
            {categories.data?.map((c) => <option key={c.category} value={c.category}>{label(c.category)}</option>)}
          </Select>
          <Select aria-label="Site" value={filter.siteId} onChange={set("siteId")}>
            <option value="">All sites</option>
            {sites.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          <Input aria-label="From date" type="date" value={filter.from} onChange={set("from")} />
          <Input aria-label="To date" type="date" value={filter.to} onChange={set("to")} />
        </div>
      )}
      <Table
        from={list}
        rows={list.data?.rows}
        rowKey={(v) => v.id}
        onPage={setPage}
        empty={approvals ? "Nothing is waiting for you." : "No visitors match."}
        columns={[
          ["Visitor", (v) => (
            <div className="flex min-w-44 items-center gap-3">
              <Photo src={v.photo} name={v.name} />
              <div>
                <button type="button" className="text-left font-medium text-lantern-blue-600 hover:underline dark:text-blue-300" onClick={() => setOpen(v)}>{v.name}</button>
                <div className="text-xs text-gray-500">{v.organisation || v.mobile}</div>
              </div>
            </div>
          )],
          ["Category", (v) => label(v.category)],
          ["Host", (v) => v.hostName],
          ["Site", (v) => v.site.name],
          ["Valid", (v) => <span className="whitespace-nowrap">{dateTime(v.validFrom)}<br />to {dateTime(v.validTo).startsWith(dateTime(v.validFrom).slice(0, 11)) ? timeOnly(v.validTo) : dateTime(v.validTo)}</span>],
          ["Status", (v) => <><Tag code={v.status} />{v.source === "WALK_IN" && <div className="mt-1 text-xs text-gray-500">Walk-in</div>}</>],
          ["", (v) => <Btn onClick={() => setOpen(v)}>{v.canDecide ? "Review" : "Open"}</Btn>],
        ]}
      />
      {open && (
        <VisitDetail
          visit={open}
          onClose={() => setOpen(undefined)}
          onChanged={changed}
          onEdit={() => { setForm({ visit: open }); setOpen(undefined); }}
          onLink={(result) => { setLink(result); setOpen(undefined); }}
        />
      )}
      {form && (
        <VisitForm
          visit={form.visit}
          onClose={() => setForm(undefined)}
          onSaved={(result) => { setForm(undefined); setLink(result); changed(); }}
        />
      )}
      {link && <LinkDialog result={link} onClose={() => setLink(undefined)} />}
    </Card>
  );
};
export default Visitors;
