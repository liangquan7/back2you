"use client";
import { useState, useEffect, type FormEvent } from "react";
import {
  ArrowLeft,
  ChevronRight,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import Image from "next/image";
import { request } from "../board-data";
import { sandbox } from "../demo";
import { Desk, type Identity } from "../desk";
import { errorText, when, type Evidence, type Queue } from "../review";

export default function Admin() {
  return <Desk scope="admin">{(identity) => <Dashboard {...identity} />}</Desk>;
}

function Proof({ src }: { src: string | null }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!src) return <small>No photo attached</small>;
  return (
    <>
      <button
        className="secondary"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          setFailed(false);
        }}
      >
        <LockKeyhole size={15} />
        {open ? "Hide proof" : "View private proof"}
      </button>
      {open &&
        (failed ? (
          <p role="alert">Proof unavailable. Check your session.</p>
        ) : (
          <Image
            src={src}
            alt="Private evidence"
            unoptimized
            width={720}
            height={540}
            onError={() => setFailed(true)}
          />
        ))}
    </>
  );
}

function Case({
  record,
  save,
  busy,
}: {
  record: Evidence;
  save: (form: FormData) => void;
  busy: boolean;
}) {
  const [action, setAction] = useState("");
  const [expired] = useState(() => Date.parse(record.expires_at) <= Date.now());
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    form.set("id", record.id);
    form.set("report", record.disputed_at);
    if (action === "uphold") form.set("days", "0");
    save(form);
  }
  return (
    <div className="stack">
      <div>
        <h2>{record.title}</h2>
        <p>
          {record.location} · {record.note}
        </p>
      </div>
      <div className="evidence">
        <section className="panel stack">
          <strong className="kicker">Retriever</strong>
          <small>{when(record.retrieved_at)}</small>
          <strong>
            {record.retriever_name} · {record.retriever_number}
          </strong>
          <p>{record.retriever_email}</p>
          <p className="copy">{record.proof_description}</p>
          <Proof src={record.proof} />
        </section>
        <section className="panel stack">
          <strong className="kicker warn">Reporter</strong>
          <small>{when(record.disputed_at)}</small>
          <p>{record.reporter_email}</p>
          <p className="copy">{record.dispute_reason}</p>
          <Proof src={record.dispute} />
        </section>
      </div>
      <form onSubmit={submit} className="panel sheet-body">
        <fieldset disabled={busy}>
          <h2>Resolve dispute</h2>
          <label>
            Decision
            <select
              required
              name="action"
              value={action}
              onChange={(e) => setAction(e.target.value)}
            >
              <option value="">Select a decision</option>
              <option value="uphold">Keep as Retrieved</option>
              <option value="reopen">Revoke retrieval and reopen</option>
            </select>
          </label>
          {action === "reopen" && (
            <>
              <p>
                Removes this retrieval and its private conversations. Confirm
                the item is available for collection before reopening.
              </p>
              <label>
                Restrict the retriever’s new claims and messages
                <select name="days" defaultValue="0">
                  <option value="0">No restriction</option>
                  {[1, 7, 30].map((n) => (
                    <option value={n} key={n}>
                      {n} day{n === 1 ? "" : "s"}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          {expired && (
            <p className="warn">
              Expired listing. Resolving this case releases the cleanup hold and
              will not republish the item.
            </p>
          )}
          <label>
            Private decision note
            <textarea
              name="note"
              required
              maxLength={500}
              placeholder="Explain the decision. Leave out personal details."
            />
          </label>
          <label className="confirm" key={action}>
            <input type="checkbox" required />I reviewed both records. This
            closes the report and queues unused evidence for deletion.
          </label>
          <button className="primary" disabled={!action}>
            <ShieldCheck size={18} />
            {busy ? "Saving…" : "Resolve dispute"}
          </button>
        </fieldset>
      </form>
    </div>
  );
}

function Dashboard({ demo, email }: Identity) {
  const [queue, setQueue] = useState<Queue>();
  const [tab, setTab] = useState<keyof Queue>("pending");
  const [record, setRecord] = useState<Evidence>();
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = demo ? sandbox().queue() : await request<Queue>("admin");
        if (active) setQueue(data);
      } catch (e) {
        if (active) setError(errorText(e));
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [demo, version]);
  function refresh() {
    setQueue(undefined);
    setVersion((v) => v + 1);
    setError("");
  }
  async function review(id: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = demo
        ? sandbox().records.get(id)
        : await request<Evidence>("admin?id=" + id);
      if (!data) throw new Error("Report unavailable.");
      setRecord(data);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function save(form: FormData) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (demo) sandbox().decide(form, email);
      else await request("admin", form);
      setRecord(undefined);
      setNotice(
        form.get("action") === "lift"
          ? "Restriction lifted."
          : "Report resolved. The decision is in History.",
      );
      refresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      {record ? (
        <>
          <button
            className="text-btn"
            disabled={busy}
            onClick={() => {
              setRecord(undefined);
              refresh();
            }}
          >
            <ArrowLeft size={16} /> Back to queue
          </button>
          <Case record={record} busy={busy} save={save} />
        </>
      ) : (
        <>
          <div className="desk-bar">
            <div className="switch">
              {(["pending", "history", "restrictions"] as const).map((key) => (
                <button
                  key={key}
                  disabled={busy}
                  aria-pressed={tab === key}
                  onClick={() => {
                    setNotice("");
                    setTab(key);
                  }}
                >
                  {key === "pending"
                    ? "Pending"
                    : key === "history"
                      ? "History"
                      : "Restrictions"}{" "}
                  {queue?.[key].length}
                </button>
              ))}
            </div>
            <button
              title="Refresh queue"
              aria-label="Refresh queue"
              disabled={busy}
              onClick={refresh}
            >
              <RefreshCw size={17} />
            </button>
          </div>
          {notice && <p role="status">{notice}</p>}
          {queue ? (
            <>
              {tab === "pending" &&
                queue.pending.map((item) => (
                  <button
                    className="panel row"
                    key={item.id}
                    disabled={busy}
                    onClick={() => review(item.id)}
                  >
                    <div>
                      <strong className="kicker warn">Disputed</strong>
                      <h2>{item.title}</h2>
                      <p>
                        {item.location} · {when(item.disputed_at)}
                      </p>
                    </div>
                    <ChevronRight size={22} />
                  </button>
                ))}
              {tab === "history" &&
                queue.history.map((entry) => (
                  <section className="panel stack" key={entry.id}>
                    <strong>
                      {entry.title} ·{" "}
                      {entry.outcome === "uphold"
                        ? "Retrieval upheld"
                        : "Retrieval revoked"}
                    </strong>
                    <p>{entry.note}</p>
                    <small>
                      {entry.reviewer} · {when(entry.decided_at)}
                    </small>
                  </section>
                ))}
              {tab === "restrictions" &&
                queue.restrictions.map((r) => (
                  <section key={r.id} className="panel stack">
                    <strong>{r.email}</strong>
                    <p>{r.reason}</p>
                    <small>
                      Claims and messaging restricted until {when(r.expires_at)}
                    </small>
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => {
                        const f = new FormData();
                        f.set("id", r.id);
                        f.set("action", "lift");
                        void save(f);
                      }}
                    >
                      Lift restriction
                    </button>
                  </section>
                ))}
              {!queue[tab].length && (
                <p className="panel">
                  {tab === "pending"
                    ? "No reports awaiting review."
                    : tab === "history"
                      ? "No recent decisions."
                      : "No active restrictions."}
                </p>
              )}
            </>
          ) : (
            !error && <p>Loading queue…</p>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
