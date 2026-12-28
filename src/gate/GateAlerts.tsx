import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { Bell, X } from "lucide-react";
import toast from "react-hot-toast";
import { errorText, gate, label, Page, Visit } from "./lib";
import { chime, LiveAlert, onLive, startLive, startRing, stopLive, stopRing } from "./live";
import { Btn, Input, Photo } from "./ui";

type Item = LiveAlert & { key: string; visit?: Visit };
type Row = LiveAlert & { id: number; createdAt: string };
const keyOf = (a: LiveAlert) =>
  a.visitId && ["VISIT_APPROVAL", "WALK_IN_WAITING"].includes(a.type) ? `visit:${a.visitId}` : a.exceptionId ? `exception:${a.exceptionId}` : `alert:${a.id}`;

const RING_MS = 60_000;
const RECENT_MS = 60 * 60_000;

/** Is this still waiting for an answer from this person? Undefined when it cannot be checked now. */
const check = async (item: Item): Promise<Item | null | undefined> => {
  try {
    if (item.visitId) {
      const visit = await gate.get<Visit>(`/visits/${item.visitId}`);
      return visit.canDecide || (item.type === "WALK_IN_WAITING" && visit.status === "PENDING_APPROVAL")
        ? { ...item, visit }
        : null;
    }
    const waiting = await gate.get<Page<{ id: number }>>("/exceptions", { status: "PENDING", pageSize: 100 });
    return waiting.rows.some((r) => r.id === item.exceptionId) ? item : null;
  } catch {
    return undefined;
  }
};

/** Sound, popup and desktop notification for gate events, on every page of the panel. */
const GateAlerts = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  // The login page does not reload the panel, so look again on every page change.
  const signedIn = !!localStorage.getItem("accessToken") && !pathname.startsWith("/visitor-pass/");
  const [items, setItems] = useState<Item[]>([]);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const current = useRef(items);
  current.current = items;
  const closed = useRef(new Set<string>());

  const add = useCallback(async (alert: LiveAlert) => {
    const key = keyOf(alert);
    if (closed.current.has(key) || current.current.some((i) => i.key === key)) return;
    const item = await check({ ...alert, key });
    if (item === null) return;
    setItems((old) => (old.some((i) => i.key === key) ? old : [...old, item ?? { ...alert, key }]));
  }, []);

  useEffect(() => {
    if (!signedIn) return undefined;
    const desktop = (alert: LiveAlert) => {
      if (document.visibilityState === "visible" || !("Notification" in window) || Notification.permission !== "granted") return;
      const note = new Notification(alert.title, { body: alert.body, tag: keyOf(alert), requireInteraction: !!alert.ring });
      note.onclick = () => { window.focus(); note.close(); };
    };
    const stop = onLive({
      alert: (alert) => {
        desktop(alert);
        if (alert.popup) {
          if (!alert.ring) void chime();
          void add(alert);
          return;
        }
        void chime();
        toast(
          <span><strong className="block">{alert.title}</strong><span className="text-sm">{alert.body}</span></span>,
          { icon: "🔔", duration: 8000, id: keyOf(alert) },
        );
      },
      // Someone else may have answered, so close popups that are no longer waiting.
      changed: () =>
        current.current.forEach(async (item) => {
          const now = await check(item);
          if (now === null) setItems((old) => old.filter((i) => i.key !== item.key));
        }),
      // Show what arrived while this page was closed and still waits.
      joined: () =>
        void gate.get<{ rows: Row[] }>("/notifications").then(({ rows }) =>
          rows
            .filter((r) => ["VISIT_APPROVAL", "EXCEPTION_REQUEST"].includes(r.type) && Date.now() - Date.parse(r.createdAt) < RECENT_MS)
            .reverse()
            .forEach((r) => (r.visitId || r.exceptionId) && void add({ ...r, ring: true, popup: true })),
        ).catch(() => undefined),
    });
    startLive();
    return () => {
      stop();
      stopLive();
      stopRing();
      setItems([]);
      closed.current.clear();
    };
  }, [signedIn, add]);

  const item = items[0];
  useEffect(() => { setRejecting(false); setReason(""); }, [item?.key]);

  // Ring while an answer is needed, for a minute at most.
  const ringKey = items.find((i) => i.ring)?.key;
  useEffect(() => {
    if (!ringKey) return undefined;
    let over = false;
    const ring = () => void startRing().then((ok) => !over && setBlocked(!ok));
    ring();
    // The browser allows sound only after a click somewhere on the page.
    window.addEventListener("pointerdown", ring, { once: true });
    const timer = setTimeout(() => { over = true; window.removeEventListener("pointerdown", ring); stopRing(); }, RING_MS);
    return () => {
      over = true;
      clearTimeout(timer);
      window.removeEventListener("pointerdown", ring);
      stopRing();
      setBlocked(false);
    };
  }, [ringKey]);

  if (!item) return null;
  const close = () => {
    closed.current.add(item.key);
    setItems((old) => old.filter((i) => i.key !== item.key));
  };
  const visit = item.visit;
  const canDecide = visit ? visit.canDecide : !!item.exceptionId;
  const decide = async (approve: boolean) => {
    stopRing();
    setBusy(true);
    try {
      await gate.send("post", `${item.visitId ? `/visits/${item.visitId}` : `/exceptions/${item.exceptionId}`}/decision`, {
        approve,
        comment: approve ? undefined : reason.trim(),
      });
      toast.success(approve ? "Approved" : "Rejected");
      close();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      role="alertdialog"
      aria-label={item.title}
      className="fixed inset-x-3 top-3 z-[100000] rounded-2xl border border-gray-200 bg-white p-4 shadow-2xl sm:left-auto sm:right-5 sm:top-5 sm:w-96 dark:border-gray-700 dark:bg-gray-900"
    >
      <div className="mb-3 flex items-center gap-2">
        <Bell size={20} className={`shrink-0 text-lantern-blue-600 ${item.ring ? "animate-bounce" : ""}`} />
        <h2 className="flex-1 font-semibold text-gray-900 dark:text-white">{item.title}</h2>
        <button type="button" aria-label="Close" onClick={close} className="p-1 text-gray-500 hover:text-gray-900 dark:hover:text-white"><X size={18} /></button>
      </div>
      {visit ? (
        <div className="flex gap-3">
          <Photo src={visit.photo} name={visit.name} size="h-24 w-24" />
          <div className="min-w-0 text-sm text-gray-600 dark:text-gray-300">
            <p className="text-base font-semibold text-gray-900 dark:text-white">{visit.name}</p>
            <p>{[visit.organisation, label(visit.category)].filter(Boolean).join(", ")}</p>
            <p>To meet {visit.hostName}</p>
            <p>{visit.site.name}</p>
            <p className="break-words">{visit.purpose}</p>
          </div>
        </div>
      ) : (
        <p className="text-sm text-gray-700 dark:text-gray-300">{item.body}</p>
      )}
      {blocked && <p className="mt-3 text-sm font-medium text-amber-700 dark:text-amber-300">Click anywhere to turn on the sound.</p>}
      {rejecting ? (
        <div className="mt-4 space-y-2">
          <Input autoFocus placeholder="Reason for rejecting" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          <div className="flex gap-2">
            <Btn className="flex-1" onClick={() => setRejecting(false)}>Back</Btn>
            <Btn className="flex-1" tone="danger" disabled={busy || !reason.trim()} onClick={() => void decide(false)}>Reject</Btn>
          </div>
        </div>
      ) : canDecide ? (
        <div className="mt-4 flex gap-2">
          <Btn className="flex-1" disabled={busy} onClick={() => { stopRing(); setRejecting(true); }}>Reject</Btn>
          <Btn className="flex-1" tone="primary" disabled={busy} onClick={() => void decide(true)}>Approve</Btn>
        </div>
      ) : (
        <Btn className="mt-4 w-full" onClick={() => { close(); navigate("/gate-access?tab=visitors"); }}>Open visitors</Btn>
      )}
      {items.length > 1 && <p className="mt-3 text-center text-xs text-gray-500">{items.length - 1} more waiting</p>}
    </section>
  );
};
export default GateAlerts;
