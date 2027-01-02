import { useState } from "react";
import { Pager, Table, dateTime, readable, useLoad } from "./shared";

interface Entry {
  id: number;
  actorName: string;
  action: string;
  entity: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  createdAt: string;
}

const Values = ({ value }: { value: unknown }) =>
  value ? <pre className="max-h-32 max-w-xs overflow-auto whitespace-pre-wrap text-xs text-gray-500">{JSON.stringify(value, null, 1)}</pre> : <>-</>;

export default function HistoryTab() {
  const [page, setPage] = useState(1);
  const { data, error, loading } = useLoad<{ total: number; page: number; pageSize: number; entries: Entry[] }>("/audit", { page });
  return (
    <>
      <Table
        rows={data?.entries}
        rowKey={(e) => e.id}
        loading={loading}
        error={error}
        empty="No changes yet."
        columns={[
          { title: "When", cell: (e) => <span className="whitespace-nowrap">{dateTime(e.createdAt)}</span> },
          { title: "Who", cell: (e) => e.actorName },
          { title: "Action", cell: (e) => readable(e.action) },
          { title: "On", cell: (e) => `${readable(e.entity.toUpperCase())} ${e.entityId ?? ""}` },
          { title: "Before", cell: (e) => <Values value={e.before} /> },
          { title: "After", cell: (e) => <Values value={e.after} /> },
        ]}
      />
      {data && <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
    </>
  );
}
