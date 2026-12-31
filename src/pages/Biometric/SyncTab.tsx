import { useState } from "react";
import { Badge, Button, Pager, Table, api, dateTime, popup, readable, showError, useLoad } from "./shared";

interface Job {
  id: number;
  type: "COPY" | "REMOVE";
  status: string;
  employeeName: string;
  pin: string;
  sourceDevice: { name: string } | null;
  targetDevice: { name: string };
  message: string | null;
  requestedByName: string;
  createdAt: string;
  completedAt: string | null;
}

interface Coverage {
  employees: number;
  withoutTemplate: number;
  unmatched: number;
  switchedOff: string[];
  devices: { id: number; name: string; branch: string; online: boolean; ready: boolean; have: number; running: number; problems: number; excluded: number; missing: number }[];
}

export const syncTone = (status: string) =>
  (({ SUCCESS: "green", FAILED: "red", PARTIAL: "amber", MANUAL_REQUIRED: "amber", QUEUED: "blue", IN_PROGRESS: "blue" }) as const)[
    status as "SUCCESS"
  ] ?? "gray";

export default function SyncTab() {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useLoad<{ total: number; page: number; pageSize: number; jobs: Job[] }>("/sync", { page }, 5000);
  const coverage = useLoad<Coverage>("/sync/coverage", {}, 10000);
  const [starting, setStarting] = useState(false);
  const syncAll = async () => {
    setStarting(true);
    try {
      const { copies, employees, notConnected } = await api<{ copies: number; employees: number; notConnected: string[] }>("post", "/sync/all");
      if (copies) void popup({ tone: "success", title: "Sync started", message: `Copying ${employees} employee(s), ${copies} copies in total.` });
      else if (notConnected.length) void popup({ tone: "warning", title: "Nothing copied yet", message: `Waiting for ${notConnected.join(", ")} to connect and send its users.` });
      else void popup({ tone: "success", title: "Nothing to do", message: "Everyone is already where they should be." });
      reload();
      coverage.reload();
    } catch (err) {
      showError(err);
    } finally {
      setStarting(false);
    }
  };
  const act = async (path: string, message: string, body: object = {}) => {
    try {
      await api("post", `/sync/${path}`, body);
      void popup({ tone: "success", title: "Done", message });
      reload();
    } catch (err) {
      showError(err);
    }
  };
  const all = coverage.data;
  return (
    <>
      <section className="mb-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-medium text-gray-900 dark:text-white">All employees on all devices</h2>
            <p className="text-sm text-gray-500">New enrolments are copied to every device automatically, usually within a few minutes.</p>
          </div>
          <Button variant="primary" disabled={starting || !all || (all.devices.length < 2 && !all.switchedOff.length)} onClick={syncAll}>{starting ? "Starting..." : "Sync all employees now"}</Button>
        </div>
        <Table
          rows={all?.devices}
          rowKey={(d) => d.id}
          loading={coverage.loading}
          error={coverage.error}
          empty="No device keeps all employees. Switch it on in Devices > Edit."
          columns={[
            { title: "Device", cell: (d) => <><b className="font-medium">{d.name}</b><div className="text-xs text-gray-500">{d.branch}</div></> },
            { title: "Employees", cell: (d) => (d.ready ? `${d.have} of ${all!.employees}` : "Waiting for the device to connect") },
            { title: "Being copied", cell: (d) => d.running },
            { title: "Still missing", cell: (d) => d.missing },
            { title: "Need attention", cell: (d) => (d.problems ? <Badge tone="amber">{d.problems}</Badge> : 0) },
            { title: "Left out by HR", cell: (d) => d.excluded },
          ]}
        />
        {all && (all.unmatched > 0 || all.withoutTemplate > 0 || all.switchedOff.length > 0) && (
          <ul className="mt-2 list-inside list-disc text-xs text-gray-500">
            {all.withoutTemplate > 0 && <li>{all.withoutTemplate} employee(s) have no fingerprint or face known to Lantern yet.</li>}
            {all.unmatched > 0 && <li>{all.unmatched} User ID(s) on the devices match no employee code, so they are not copied.</li>}
            {all.switchedOff.length > 0 && <li>Automatic sync is off for {all.switchedOff.join(", ")}.</li>}
          </ul>
        )}
      </section>
      <h2 className="mb-3 font-medium text-gray-900 dark:text-white">Sync jobs</h2>
      <Table
        rows={data?.jobs}
        rowKey={(j) => j.id}
        loading={loading}
        error={error}
        empty="No sync jobs yet. Start one from Employee access."
        columns={[
          { title: "Job", cell: (j) => j.id },
          { title: "Employee", cell: (j) => <>{j.employeeName}<div className="text-xs text-gray-500">User ID {j.pin}</div></> },
          { title: "What", cell: (j) => (j.type === "REMOVE" ? `Remove from ${j.targetDevice.name}` : j.sourceDevice ? `${j.sourceDevice.name} to ${j.targetDevice.name}` : `Create on ${j.targetDevice.name}`) },
          { title: "Status", cell: (j) => <><Badge tone={syncTone(j.status)}>{readable(j.status)}</Badge><div className="mt-1 max-w-sm text-xs text-gray-500">{j.message}</div></> },
          { title: "Requested", cell: (j) => <>{j.requestedByName}<div className="text-xs text-gray-500">{dateTime(j.createdAt)}</div></> },
          { title: "Finished", cell: (j) => dateTime(j.completedAt) },
          {
            title: "",
            cell: (j) => (
              <div className="flex gap-2">
                {["QUEUED", "IN_PROGRESS"].includes(j.status) && <Button onClick={() => act(`${j.id}/cancel`, "Cancelled")}>Cancel</Button>}
                {["FAILED", "PARTIAL", "MANUAL_REQUIRED", "CANCELLED"].includes(j.status) && <Button onClick={() => act(`${j.id}/retry`, "Started again")}>Retry</Button>}
                {j.status === "MANUAL_REQUIRED" && <Button variant="primary" onClick={() => act(`${j.id}/enrol`, "The device now asks for the finger", { finger: 6 })}>Enrol on device</Button>}
              </div>
            ),
          },
        ]}
      />
      {data && <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
    </>
  );
}
