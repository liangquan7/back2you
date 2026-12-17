"use client";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, LogOut, Mail, ShieldCheck } from "lucide-react";
import { Verification } from "./forms";
import { request } from "./board-data";
import { sandbox } from "./demo";
import { errorText } from "./review";
import "./desk.css";

type User = { email: string; expires_at?: string };
type Login = { demo: boolean; user: User | null };
export type Identity = { demo: boolean; email: string };
export function Desk({
  scope,
  children,
}: {
  scope: "admin" | "inbox";
  children: (identity: Identity) => ReactNode;
}) {
  const [state, setState] = useState<Login>();
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const admin = scope === "admin";
  const path = "session?scope=" + scope;
  const Icon = admin ? ShieldCheck : Mail;
  const user = state?.user;
  const demo = state?.demo ?? false;

  useEffect(() => {
    let active = true;
    async function check() {
      try {
        const result = await request<Login>(path);
        if (!active) return;
        const email = result.demo ? sandbox().accounts[scope] : null;
        setState(email ? { demo: true, user: { email } } : result);
      } catch (e) {
        if (active) setError(errorText(e));
      }
    }
    void check();
    return () => {
      active = false;
      setState(undefined);
      setReady(false);
      setError("");
    };
  }, [path, scope]);

  useEffect(() => {
    const expires = user?.expires_at;
    if (!expires) return;
    function lock() {
      setState({ demo: false, user: null });
      setReady(false);
      setError("Session ended. Sign in again.");
    }
    const timer = setTimeout(
      lock,
      Math.max(0, Date.parse(expires) - Date.now()),
    );
    const channel = new BroadcastChannel("back2you-" + scope);
    channel.onmessage = lock;
    const check = () => {
      if (Date.now() >= Date.parse(expires)) lock();
    };
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timer);
      channel.close();
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [user, scope]);

  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      if (demo) {
        if (
          !admin &&
          (!form.get("code") || form.get("code") !== form.get("demoCode"))
        )
          throw new Error("Enter the demo code above.");
        const email = admin
          ? "reviewer@um.edu.my"
          : String(form.get("email")).trim().toLowerCase();
        sandbox().accounts[scope] = email;
        setState({ demo, user: { email } });
      } else {
        const result = await request<{ user: User }>(path, form);
        const channel = new BroadcastChannel("back2you-" + scope);
        channel.postMessage("changed");
        channel.close();
        setState({ demo, user: result.user });
      }
      setReady(false);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    setError("");
    setBusy(true);
    setState({ demo, user: null });
    try {
      if (demo) delete sandbox().accounts[scope];
      else {
        const form = new FormData();
        form.set("action", "logout");
        await request(path, form);
        const channel = new BroadcastChannel("back2you-" + scope);
        channel.postMessage("logout");
        channel.close();
      }
    } catch {
      setError(
        "Sign-out could not be verified. Close this browser and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="desk">
      <div className="desk-bar">
        <Link href="/">
          <ArrowLeft size={16} /> Bubble Board
        </Link>
        {demo && <span className="mode demo">Local demo</span>}
        {user && (
          <button onClick={logout}>
            <LogOut size={16} /> Sign out
          </button>
        )}
      </div>
      <div className="desk-heading">
        <span className="logo">
          <Icon size={24} />
        </span>
        <div>
          <h1>{admin ? "Admin dashboard" : "Private inbox"}</h1>
          <small>{user ? user.email : "Back2You · FCSIT"}</small>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {!state ? (
        !error && <p>Checking session…</p>
      ) : user ? (
        <div key={user.email}>{children({ demo, email: user.email })}</div>
      ) : (
        <form className="panel sheet-body entrance" onSubmit={login}>
          <fieldset disabled={busy}>
            <h2>{admin ? "Review disputed claims" : "Contact a retriever"}</h2>
            <p>
              {admin
                ? "Only designated UM administrators can open private evidence and resolve reports."
                : "Use the same UM mailbox each time. Your address stays hidden from the other participant."}
            </p>
            {demo && (
              <p className="demo-note">
                {admin
                  ? "Try a fictional case here. No real data is connected."
                  : "Try sam@siswa.um.edu.my as the sender or alex@siswa.um.edu.my as the retriever. Use fictional details only."}
              </p>
            )}
            {!(demo && admin) && (
              <Verification demo={demo} onReady={setReady} />
            )}
            <button className="primary" disabled={!(demo && admin) && !ready}>
              {busy
                ? "Please wait…"
                : demo && admin
                  ? "Open demo dashboard"
                  : admin
                    ? "Sign in as administrator"
                    : "Open inbox"}
            </button>
          </fieldset>
        </form>
      )}
    </main>
  );
}
