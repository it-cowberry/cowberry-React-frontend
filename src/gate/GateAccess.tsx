import { ReactNode, useState } from "react";
import { useSearchParams } from "react-router";
import { currentRole, dateTime, gate, isGateAdmin, isReceptionist, Page, useLoad } from "./lib";
import { chime, setSoundOn, soundOn } from "./live";
import { Btn, Card, Table, useAction } from "./ui";
import Visitors from "./Visitors";
import { Audit, InsideNow, Movement, Register } from "./Reports";
import { Employees, Logins, Requests, Setup } from "./Admin";

type Alert = { id: number; title: string; body: string; createdAt: string; readAt: string | null };
const Alerts = ({ onChanged }: { onChanged: () => void }) => {
  const list = useLoad(() => gate.get<{ unread: number; rows: Alert[] }>("/notifications"), [], 30_000);
  const { busy, run } = useAction();
  const [sound, setSound] = useState(soundOn);
  const [desktop, setDesktop] = useState(() => ("Notification" in window ? Notification.permission : "denied"));
  return (
    <Card
      title="Alerts"
      actions={<>
        <Btn onClick={() => { setSoundOn(!sound); setSound(!sound); if (!sound) void chime(); }}>
          {sound ? "Turn sound off" : "Turn sound on"}
        </Btn>
        {desktop === "default" && (
          <Btn onClick={async () => setDesktop(await Notification.requestPermission())}>Show desktop notifications</Btn>
        )}
        {!!list.data?.unread && <Btn disabled={busy} onClick={async () => { await run(() => gate.send("post", "/notifications/read")); void list.reload(); onChanged(); }}>
          Mark all as read
        </Btn>}
      </>}
    >
      <Table
        from={list}
        rows={list.data?.rows}
        rowKey={(a) => a.id}
        empty="No alerts yet."
        columns={[
          ["Time", (a) => <span className="whitespace-nowrap">{dateTime(a.createdAt)}</span>],
          ["Alert", (a) => <><span className={a.readAt ? "" : "font-semibold"}>{a.title}</span><div className="text-gray-500">{a.body}</div></>],
        ]}
      />
    </Card>
  );
};

type Waiting = { approvals: number; requests: number; alerts: number };
const total = async (url: string, params: Record<string, string>) =>
  (await gate.get<Page<unknown>>(url, { ...params, pageSize: 1 })).total;

const GateAccess = () => {
  const role = currentRole();
  const admin = isGateAdmin(role);
  const desk = isReceptionist(role);
  const [params, setParams] = useSearchParams();
  const waiting = useLoad<Waiting>(
    async () => {
      const [approvals, exceptions, corrections, alerts] = await Promise.all([
        desk ? 0 : total("/visits", { scope: "approvals" }),
        admin ? total("/exceptions", { status: "PENDING" }) : 0,
        admin ? total("/corrections", { status: "PENDING" }) : 0,
        gate.get<{ unread: number }>("/notifications").then((n) => n.unread),
      ]);
      return { approvals, requests: exceptions + corrections, alerts };
    },
    [role],
    30_000,
  );
  const refresh = () => void waiting.reload();
  const count = waiting.data;

  const tabs: [string, string, ReactNode, number?][] = [
    ...((admin ? [["inside", "Inside now", <InsideNow />], ["register", "Register", <Register />]] : []) as [string, string, ReactNode][]),
    ["visitors", admin || desk ? "Visitors" : "My visitors", <Visitors key="all" onChanged={refresh} />],
    ...((desk ? [["inside", "Inside now", <InsideNow />], ["register", "Register", <Register />]] : []) as [string, string, ReactNode][]),
    ...((desk ? [] : [["approvals", "Approvals", <Visitors key="approvals" approvals onChanged={refresh} />, count?.approvals]]) as [string, string, ReactNode, number?][]),
    ...((admin
      ? [
          ["requests", "Requests", <Requests onChanged={refresh} />, count?.requests],
          ["movement", "Movement", <Movement />],
          ["employees", "Digital IDs", <Employees />],
          ["logins", "Gate logins", <Logins />],
          ["setup", "Setup", <Setup />],
          ["audit", "Audit log", <Audit />],
        ]
      : []) as [string, string, ReactNode, number?][]),
    ["alerts", "Alerts", <Alerts onChanged={refresh} />, count?.alerts],
  ];
  const active = tabs.find(([id]) => id === params.get("tab")) ?? tabs[0];

  return (
    <div className="mx-auto max-w-7xl pb-24">
      <h1 className="mb-4 text-2xl font-bold text-gray-900 md:text-3xl dark:text-white">Gate Access</h1>
      <div role="tablist" className="mb-5 flex gap-1 overflow-x-auto border-b border-gray-200 dark:border-gray-700">
        {tabs.map(([id, title, , badge]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={id === active[0]}
            onClick={() => setParams({ tab: id })}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium ${
              id === active[0]
                ? "border-lantern-blue-600 text-lantern-blue-600 dark:border-blue-300 dark:text-blue-300"
                : "border-transparent text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
            }`}
          >
            {title}
            {!!badge && <span className="ml-1.5 rounded-full bg-red-600 px-1.5 py-0.5 text-xs text-white">{badge}</span>}
          </button>
        ))}
      </div>
      {active[2]}
    </div>
  );
};
export default GateAccess;
