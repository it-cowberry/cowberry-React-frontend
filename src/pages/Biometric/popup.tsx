import { ReactNode, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import { Button } from "./ui";

type Tone = "success" | "error" | "warning" | "info";
interface Popup {
  title: string;
  message: ReactNode;
  tone?: Tone;
  /** With this text the popup asks a question; without it there is only an OK button. */
  confirm?: string;
  cancel?: string;
  danger?: boolean;
}
interface Open extends Popup {
  id: number;
  answer: (yes: boolean) => void;
}

let show: ((popup: Open) => void) | null = null;
let lastId = 0;

/** Shows a message in the middle of the screen. Resolves to true for the confirm button. */
export const popup = (options: Popup) =>
  new Promise<boolean>((resolve) => {
    if (show) show({ ...options, id: ++lastId, answer: resolve });
    else resolve(false);
  });

const icons = {
  success: <CheckCircle2 className="text-green-600" size={26} />,
  error: <XCircle className="text-red-600" size={26} />,
  warning: <AlertTriangle className="text-amber-500" size={26} />,
  info: <Info className="text-lantern-blue-600" size={26} />,
};

/** Rendered once by the page. Several popups wait for each other. */
export const PopupHost = () => {
  const [queue, setQueue] = useState<Open[]>([]);
  const current = queue[0];
  useEffect(() => {
    show = (next) => setQueue((q) => [...q, next]);
    return () => {
      show = null;
    };
  }, []);
  useEffect(() => {
    if (!current) return;
    // Capture phase, so Escape closes only the popup and not the form behind it
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopImmediatePropagation();
      close(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [current]);
  if (!current) return null;
  const close = (yes: boolean) => {
    current.answer(yes);
    setQueue((q) => q.filter((p) => p.id !== current.id));
  };
  return (
    <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/50 p-4" role="alertdialog" aria-modal="true" aria-label={current.title}>
      <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl dark:bg-gray-900">
        <div className="flex items-start gap-3">
          <span className="shrink-0">{icons[current.tone ?? "info"]}</span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-gray-900 dark:text-white">{current.title}</h2>
            <div className="mt-1 max-h-[60vh] overflow-y-auto break-words text-sm text-gray-600 dark:text-gray-300">{current.message}</div>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          {current.confirm && <Button key={`no-${current.id}`} onClick={() => close(false)}>{current.cancel ?? "Cancel"}</Button>}
          <Button key={`yes-${current.id}`} autoFocus={!current.danger} variant={current.danger ? "danger" : "primary"} onClick={() => close(true)}>{current.confirm ?? "OK"}</Button>
        </div>
      </div>
    </div>
  );
};
