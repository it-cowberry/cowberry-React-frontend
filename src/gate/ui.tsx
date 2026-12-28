import { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import toast from "react-hot-toast";
import { errorText, label, Loaded, Page, photoUrl } from "./lib";

const control =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-lantern-blue-600 focus:outline-none focus:ring-2 focus:ring-lantern-blue-600/20 disabled:opacity-60 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100";

const TONES = {
  primary: "bg-lantern-blue-600 text-white hover:opacity-90",
  plain:
    "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200",
  danger: "bg-red-600 text-white hover:bg-red-700",
};
export const Btn = ({
  tone = "plain",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: keyof typeof TONES }) => (
  <button
    type="button"
    {...props}
    className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${TONES[tone]} ${className}`}
  />
);

export const Field = ({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) => (
  <label className="block min-w-0">
    <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">{title}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">{hint}</span>}
  </label>
);
export const Input = (props: InputHTMLAttributes<HTMLInputElement>) => (
  <input {...props} className={`${control} ${props.className ?? ""}`} />
);
export const Select = (props: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select {...props} className={`${control} ${props.className ?? ""}`} />
);
export const Check = ({ title, ...props }: InputHTMLAttributes<HTMLInputElement> & { title: string }) => (
  <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
    <input type="checkbox" {...props} className="mt-0.5 h-4 w-4 shrink-0 accent-[#0560a2]" />
    {title}
  </label>
);

export const Card = ({ title, actions, children }: { title?: string; actions?: ReactNode; children: ReactNode }) => (
  <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm md:p-5 dark:border-gray-700 dark:bg-gray-900">
    {(title || actions) && (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{title}</h2>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>
    )}
    {children}
  </section>
);

const COLOURS: Record<string, string> = {
  green: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200",
  red: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200",
  amber: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200",
  blue: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200",
  grey: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
};
const STATUS_COLOUR: Record<string, string> = {
  APPROVED: "green", CHECKED_IN: "blue", IN: "green", RECORDED: "green",
  PENDING: "amber", PENDING_APPROVAL: "amber", OUT: "amber",
  REJECTED: "red", REVOKED: "red", DENIED: "red",
};
export const Tag = ({ code, colour, text }: { code?: string; colour?: string; text?: string }) => (
  <span
    className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${COLOURS[colour ?? STATUS_COLOUR[code ?? ""] ?? "grey"]}`}
  >
    {text ?? label(code)}
  </span>
);

export const Photo = ({ src, name, size = "h-10 w-10" }: { src?: string | null; name: string; size?: string }) => {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  return src && !broken ? (
    <img src={photoUrl(src)} alt={name} onError={() => setBroken(true)} className={`${size} shrink-0 rounded-lg object-cover`} />
  ) : (
    <span className={`${size} flex shrink-0 items-center justify-center rounded-lg bg-gray-200 font-semibold text-gray-600 dark:bg-gray-700 dark:text-gray-200`}>
      {name.charAt(0).toUpperCase()}
    </span>
  );
};

export const Problem = ({ text }: { text?: string }) =>
  text ? (
    <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-200">
      {text}
    </p>
  ) : null;

export function Table<T>({
  from,
  rows,
  columns,
  rowKey,
  empty,
  onPage,
}: {
  from: Pick<Loaded<unknown>, "error" | "loading"> & { data?: unknown };
  rows?: T[];
  columns: [string, (row: T) => ReactNode][];
  rowKey: (row: T) => string | number;
  empty: string;
  onPage?: (page: number) => void;
}) {
  const paged = onPage ? (from.data as Page<T> | undefined) : undefined;
  const pages = paged ? Math.max(1, Math.ceil(paged.total / paged.pageSize)) : 1;
  return (
    <>
      <Problem text={from.error} />
      <div className="overflow-x-auto">
        <table className={`w-full text-left text-sm text-gray-800 dark:text-gray-200 ${from.loading && rows ? "opacity-60" : ""}`}>
          <thead>
            <tr className="border-b border-gray-200 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">
              {columns.map(([title], i) => (
                <th key={i} className="whitespace-nowrap px-3 py-2 font-medium">{title}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows?.map((row) => (
              <tr key={rowKey(row)} className="border-b border-gray-100 last:border-0 dark:border-gray-800">
                {columns.map(([, cell], i) => (
                  <td key={i} className="px-3 py-2.5 align-top">{cell(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows?.length && !from.error && (
          <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">{rows ? empty : "Loading…"}</p>
        )}
      </div>
      {paged && paged.total > 0 && (
        <div className="mt-3 flex items-center justify-between gap-3 text-sm text-gray-600 dark:text-gray-400">
          <span>{paged.total} total</span>
          <span className="flex items-center gap-2">
            <Btn disabled={paged.page <= 1} onClick={() => onPage!(paged.page - 1)}>Previous</Btn>
            {paged.page} of {pages}
            <Btn disabled={paged.page >= pages} onClick={() => onPage!(paged.page + 1)}>Next</Btn>
          </span>
        </div>
      )}
    </>
  );
}

export const Modal = ({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) => {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="fixed inset-0 z-[100000] flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl dark:bg-gray-900 ${wide ? "max-w-3xl" : "max-w-lg"}`}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

/** Runs an action once at a time and shows the result. Resolves true when it worked. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const run = async (action: () => Promise<unknown>, done?: string) => {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    try {
      await action();
      if (done) toast.success(done);
      return true;
    } catch (error) {
      toast.error(errorText(error));
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return { busy, run };
}

type Question = { title: string; text?: string; reason?: "required" | "optional"; button: string; danger?: boolean };
/** Asks for a confirmation, or a reason. Resolves null when cancelled. */
export function useAsk() {
  const [open, setOpen] = useState<Question & { answer: (value: string | null) => void }>();
  const [reason, setReason] = useState("");
  const ask = (question: Question) =>
    new Promise<string | null>((resolve) => {
      setReason("");
      setOpen({ ...question, answer: (value) => { setOpen(undefined); resolve(value); } });
    });
  const dialog = open && (
    <Modal title={open.title} onClose={() => open.answer(null)}>
      <form onSubmit={(e) => { e.preventDefault(); open.answer(reason.trim()); }}>
        {open.text && <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">{open.text}</p>}
        {open.reason && (
          <Field title={open.reason === "required" ? "Reason" : "Comment (optional)"}>
            <Input autoFocus maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Btn onClick={() => open.answer(null)}>Cancel</Btn>
          <Btn type="submit" tone={open.danger ? "danger" : "primary"} disabled={open.reason === "required" && !reason.trim()}>
            {open.button}
          </Btn>
        </div>
      </form>
    </Modal>
  );
  return { ask, dialog };
}
