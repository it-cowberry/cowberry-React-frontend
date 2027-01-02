import { FormEvent, ReactNode, useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useParams } from "react-router";
import axios from "axios";
import { dateTime, DAYS, errorText, guest, photoUrl, smallPhoto } from "./lib";
import { Btn, Check, Field, Input, Problem, Select } from "./ui";

type Pass = {
  passNo: string; name: string; organisation: string | null; site: string; hostName: string; purpose: string; area: string | null;
  validFrom: string; validTo: string; days: string | null; startTime: string | null; endTime: string | null; status: string;
  needsOtp: boolean; contact: string | null; requirePhoto: boolean; requireSafetyAck: boolean; photo: string | null;
};
type Token = { token: string; ttlSeconds: number };

const Box = ({ children }: { children: ReactNode }) => (
  <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">{children}</section>
);

const Verify = ({ link, pass, onDone }: { link: string; pass: Pass; onDone: (pass: Pass) => void }) => {
  const [sent, setSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attempt = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await action(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const send = () => attempt(async () => { await guest("post", `${link}/otp`); setSent(true); });
  return (
    <Box>
      <h2 className="mb-2 text-lg font-semibold">Confirm your email</h2>
      <p className="mb-4 text-sm text-gray-600">We send a 6-digit code to {pass.contact}.</p>
      <Problem text={error} />
      {sent ? (
        <form
          onSubmit={(e) => { e.preventDefault(); void attempt(async () => onDone(await guest<Pass>("post", `${link}/verify-otp`, { otp }))); }}
          className="space-y-3"
        >
          <Field title="Code"><Input autoFocus required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value)} /></Field>
          <Btn type="submit" tone="primary" disabled={busy} className="w-full">Confirm</Btn>
          <Btn disabled={busy} onClick={send} className="w-full">Send a new code</Btn>
        </form>
      ) : (
        <Btn tone="primary" disabled={busy} onClick={send} className="w-full">Send code</Btn>
      )}
    </Box>
  );
};

const RegisterForm = ({ link, pass, onDone }: { link: string; pass: Pass; onDone: (pass: Pass) => void }) => {
  const [photo, setPhoto] = useState<File>();
  const [preview, setPreview] = useState("");
  const [form, setForm] = useState({ organisation: pass.organisation ?? "", idType: "", idLast4: "" });
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pass.requirePhoto && !photo) return setError("Please add your photo.");
    setBusy(true);
    setError("");
    const body = new FormData();
    Object.entries({ ...form, privacyAccepted: "true" }).forEach(([k, v]) => body.append(k, v));
    try {
      if (photo) body.append("photo", await smallPhoto(photo), "photo.jpg");
      onDone(await guest<Pass>("post", `${link}/register`, body));
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };
  return (
    <Box>
      <h2 className="mb-1 text-lg font-semibold">Coming later? Save time at the gate</h2>
      <p className="mb-4 text-sm text-gray-600">Send your details now, so your visit can be approved before you arrive. This is optional.</p>
      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-center gap-4">
          {preview && <img src={preview} alt="Your photo" className="h-24 w-24 rounded-xl object-cover" />}
          <label className="flex-1 cursor-pointer rounded-xl border-2 border-dashed border-gray-300 p-4 text-center text-sm font-medium text-lantern-blue-600 focus-within:ring-2 focus-within:ring-lantern-blue-600">
            {photo ? "Change photo" : `Take a clear photo of your face${pass.requirePhoto ? "" : " (optional)"}`}
            <input type="file" accept="image/*" capture="user" className="sr-only" onChange={(e) => e.target.files?.[0] && setPhoto(e.target.files[0])} />
          </label>
        </div>
        <Field title="Company (optional)"><Input maxLength={150} value={form.organisation} onChange={(e) => setForm({ ...form, organisation: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field title="ID type (optional)">
            <Select value={form.idType} onChange={(e) => setForm({ ...form, idType: e.target.value })}>
              <option value="">Choose</option><option>Aadhaar</option><option>Driving licence</option><option>Passport</option><option>Voter ID</option><option>Company ID</option>
            </Select>
          </Field>
          <Field title="Last 4 characters"><Input maxLength={4} pattern="[A-Za-z0-9]{4}" value={form.idLast4} onChange={(e) => setForm({ ...form, idLast4: e.target.value })} /></Field>
        </div>
        <details className="rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
          <summary className="cursor-pointer font-medium">Privacy notice</summary>
          <p className="mt-2">
            Your name, contact details, photo and entry and exit times are used to run security at {pass.site} and to tell your host you have
            arrived. Only authorised staff can see them. Never enter your full ID number here. To ask about your data, contact your host.
          </p>
        </details>
        <Check title="I have read and accept the privacy notice" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
        <Problem text={error} />
        <Btn type="submit" tone="primary" disabled={busy || !accepted} className="w-full py-3">{busy ? "Sending…" : "Send for approval"}</Btn>
      </form>
    </Box>
  );
};

const QrPass = ({ link, inside }: { link: string; inside: boolean }) => {
  const [token, setToken] = useState<Token>();
  const [note, setNote] = useState("");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const next = async () => {
      let wait = 10;
      if (document.visibilityState === "visible") {
        try {
          const fresh = await guest<Token>("post", `${link}/token`);
          if (stopped) return;
          setToken(fresh);
          setNote("");
          wait = Math.max(5, fresh.ttlSeconds - 8);
        } catch (e) {
          if (stopped) return;
          setToken(undefined);
          setNote(errorText(e));
        }
      } else setToken(undefined);
      timer = setTimeout(next, wait * 1000);
    };
    const wake = () => { if (document.visibilityState === "visible") { clearTimeout(timer); void next(); } };
    void next();
    document.addEventListener("visibilitychange", wake);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener("visibilitychange", wake); };
  }, [link, inside]);
  return (
    <Box>
      <h2 className="mb-1 text-center text-lg font-semibold">{inside ? "Show this when you leave" : "Show this at the gate"}</h2>
      <p className="mb-4 text-center text-sm text-gray-600">The code changes by itself. A screenshot will not work.</p>
      <div className="mx-auto flex aspect-square w-full max-w-64 items-center justify-center bg-white p-3">
        {token ? <QRCodeSVG value={token.token} className="h-full w-full" marginSize={2} /> : <p className="text-center text-sm text-gray-600">{note || "Loading…"}</p>}
      </div>
    </Box>
  );
};

const MESSAGES: Record<string, [string, string]> = {
  PENDING_APPROVAL: ["Waiting for approval", "Keep this page open. If you are at the gate, show the QR code to the guard."],
  REJECTED: ["Visit not approved", "Please contact your host."],
  CANCELLED: ["Visit cancelled", "Please contact your host."],
  REVOKED: ["Pass cancelled", "Please contact your host."],
  CLOSED: ["Visit finished", "Thank you for visiting. This pass cannot be used again."],
  EXPIRED: ["Pass expired", "Please ask your host for a new invitation."],
};

const VisitorPass = () => {
  const { token: link = "" } = useParams();
  const [pass, setPass] = useState<Pass>();
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setPass(await guest<Pass>("get", link));
      setError("");
    } catch (e) {
      if (axios.isAxiosError(e) && e.response?.status === 404) {
        setPass(undefined);
        setError("This link is not valid any more. Please ask your host for a new one.");
      } else setError(errorText(e));
    }
  }, [link]);
  // The guard can also register the visitor at the gate, so keep looking before registration too.
  const polls = !pass || ["INVITED", "PENDING_APPROVAL", "APPROVED", "CHECKED_IN"].includes(pass.status);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!polls) return;
    const timer = setInterval(() => document.visibilityState === "visible" && void load(), 8000);
    return () => clearInterval(timer);
  }, [load, polls]);

  const message = pass && MESSAGES[pass.status];
  return (
    <main className="min-h-screen bg-gray-100 px-4 py-6 text-gray-900" style={{ colorScheme: "light" }}>
      <div className="mx-auto max-w-md space-y-4">
        <header className="rounded-2xl bg-lantern-blue-600 p-5 text-white">
          <p className="text-sm opacity-90">Lantern360 visitor pass</p>
          <h1 className="mt-1 text-2xl font-bold">{pass ? pass.name : "Visitor pass"}</h1>
          {pass && <p className="mt-1 text-sm">{pass.passNo}</p>}
        </header>
        <Problem text={error} />
        {!pass && !error && <p className="text-center text-sm text-gray-600">Loading…</p>}
        {pass && (
          <>
            {["INVITED", "PENDING_APPROVAL", "APPROVED", "CHECKED_IN"].includes(pass.status) && <QrPass link={link} inside={pass.status === "CHECKED_IN"} />}
            {pass.status === "INVITED" && (pass.needsOtp
              ? <Verify link={link} pass={pass} onDone={setPass} />
              : <RegisterForm link={link} pass={pass} onDone={setPass} />)}
            {message && <Box><h2 className="text-lg font-semibold">{message[0]}</h2><p className="mt-1 text-sm text-gray-600">{message[1]}</p></Box>}
            <Box>
              <div className="flex gap-4">
                {pass.photo && <img src={photoUrl(pass.photo)} alt="" className="h-20 w-20 rounded-xl object-cover" />}
                <dl className="min-w-0 flex-1 space-y-2 text-sm">
                  {([
                    ["Site", [pass.site, pass.area].filter(Boolean).join(", ")],
                    ["Meeting", pass.hostName],
                    ["Purpose", pass.purpose],
                    ["From", dateTime(pass.validFrom)],
                    ["To", dateTime(pass.validTo)],
                    ["Days", pass.days?.split(",").map((d) => DAYS[Number(d)]).join(", ")],
                    ["Hours", pass.startTime && `${pass.startTime} to ${pass.endTime}`],
                  ] as [string, string | null | undefined][]).filter(([, v]) => v).map(([k, v]) => (
                    <div key={k} className="flex gap-3"><dt className="w-16 shrink-0 text-gray-500">{k}</dt><dd className="break-words">{v}</dd></div>
                  ))}
                </dl>
              </div>
              {pass.requireSafetyAck && <p className="mt-3 text-sm text-gray-600">The guard will explain the safety instructions before you enter.</p>}
            </Box>
          </>
        )}
      </div>
    </main>
  );
};
export default VisitorPass;
