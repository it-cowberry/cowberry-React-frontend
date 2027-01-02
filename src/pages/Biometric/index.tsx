import { useSearchParams } from "react-router";
import AttendanceTab from "./AttendanceTab";
import DevicesTab from "./DevicesTab";
import EmployeesTab from "./EmployeesTab";
import HistoryTab from "./HistoryTab";
import LocationsTab from "./LocationsTab";
import SyncTab from "./SyncTab";
import { PopupHost } from "./popup";
import { Meta, useLoad } from "./shared";

const TABS = [
  ["attendance", "Attendance"],
  ["devices", "Devices"],
  ["employees", "Employee access"],
  ["sync", "Sync jobs"],
  ["locations", "Mobile locations"],
  ["history", "History"],
] as const;

export default function BiometricPage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.find(([key]) => key === params.get("tab"))?.[0] ?? "attendance";
  const { data: meta, error, reload } = useLoad<Meta>("/meta");

  return (
    <div className="mx-auto max-w-7xl pb-20">
      <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Biometric attendance</h1>
      <div role="tablist" className="my-4 flex gap-1 overflow-x-auto border-b border-gray-200 dark:border-gray-800">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setParams({ tab: key })}
            className={`whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium ${
              tab === key
                ? "border-lantern-blue-600 text-lantern-blue-600 dark:text-white"
                : "border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {error && <p className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {meta && tab === "attendance" && <AttendanceTab meta={meta} />}
      {meta && tab === "devices" && <DevicesTab meta={meta} onChange={reload} />}
      {meta && tab === "employees" && <EmployeesTab meta={meta} />}
      {meta && tab === "sync" && <SyncTab />}
      {meta && tab === "locations" && <LocationsTab meta={meta} onChange={reload} />}
      {meta && tab === "history" && <HistoryTab />}
      <PopupHost />
    </div>
  );
}
