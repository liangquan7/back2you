"use client";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronRight, RefreshCw, Send } from "lucide-react";
import { request } from "../board-data";
import { sandbox } from "../demo";
import { Desk, type Identity } from "../desk";
import { errorText, when, type Message } from "../review";
type Contact = { title: string; retrieved_at: string; own: boolean };

export default function Inbox() {
  return (
    <Desk scope="inbox">
      {(identity) => (
        <Suspense fallback={<p>Opening inbox…</p>}>
          <Conversations {...identity} />
        </Suspense>
      )}
    </Desk>
  );
}

function Conversations({ demo, email }: Identity) {
  const query = useSearchParams();
  const item = query.get("item"),
    retrieved = query.get("retrieved");
  const [selected, setSelected] = useState<string | null>(item ? "new" : null);
  const [messages, setMessages] = useState<Message[]>();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const target = demo && item ? sandbox().records.get(item) : null;
        const [data, listing] = await Promise.all([
          demo ? sandbox().inbox(email) : request<Message[]>("inbox"),
          item && selected === "new"
            ? demo
              ? target && {
                  title: target.title,
                  retrieved_at: target.retrieved_at,
                  own: target.retriever_email === email,
                }
              : request<Contact>("inbox?item=" + encodeURIComponent(item))
            : null,
        ]);
        if (!active) return;
        setMessages(data);
        if (item && selected === "new") {
          if (!listing || listing.retrieved_at !== retrieved) {
            setError("The retrieval has changed or expired. Check the board.");
            setSelected(null);
            return;
          }
          if (listing.own) {
            const incoming = data.filter(
              (m) => m.item_id === item && m.as_retriever,
            );
            const threads = new Set(incoming.map((m) => m.thread_id));
            setSelected(threads.size === 1 ? incoming[0].thread_id : null);
            if (!incoming.length)
              setError(
                "You retrieved this item. No one has contacted you about it yet.",
              );
            return;
          }
          setTitle(listing.title);
          const existing = data.find(
            (m) => m.item_id === item && !m.as_retriever,
          );
          if (existing) setSelected(existing.thread_id);
        }
      } catch (e) {
        if (active) setError(errorText(e));
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [demo, email, item, retrieved, version, selected]);
  const threads = new Map<string, Message>();
  for (const message of messages ?? []) {
    if (!threads.has(message.thread_id))
      threads.set(message.thread_id, message);
  }
  const current = selected ? threads.get(selected) : null;
  const peer = current?.as_retriever ? "Sender" : "Retriever";
  const show = selected === "new" ? title : current?.title;
  function refresh() {
    setError("");
    setVersion((v) => v + 1);
  }
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    if (!String(data.get("body")).trim()) return setError("Enter a message.");
    if (selected === "new" && item && retrieved) {
      data.set("item", item);
      data.set("retrieved", retrieved);
    } else if (current) data.set("thread", current.thread_id);
    else return;
    setError("");
    setBusy(true);
    try {
      const result = demo
        ? sandbox().send(data, email)
        : await request<{ thread: string }>("inbox", data);
      form.reset();
      setSelected(result.thread);
      refresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      <div className="desk-bar">
        <h2>Conversations</h2>
        <button disabled={busy} onClick={refresh}>
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>
      <p>
        Check here for replies. No email notifications. Your mailbox is hidden.
        Keep names, contact details, ID numbers and private proof out of
        messages.
      </p>
      {!messages && !error && <p>Loading messages…</p>}
      {messages && !threads.size && !show && (
        <p className="panel">
          No messages yet. Choose Contact Retriever on a retrieved or disputed
          item to start a conversation.
        </p>
      )}
      {show && (
        <section className="panel sheet-body">
          <div className="desk-bar">
            <h2>
              {show} · {peer}
            </h2>
            <button
              disabled={busy}
              onClick={() => {
                setSelected(null);
                setError("");
              }}
            >
              Close
            </button>
          </div>
          {messages
            ?.filter((m) => m.thread_id === selected)
            .reverse()
            .map((m, i) => (
              <div key={i} className={"msg" + (m.mine ? " own" : "")}>
                <small>
                  {m.mine ? "You" : peer} · {when(m.sent_at)}
                </small>
                <p className="copy">{m.body}</p>
              </div>
            ))}
          <form key={selected} onSubmit={send}>
            <fieldset disabled={busy}>
              <label>
                Message to {peer.toLowerCase()}
                <textarea
                  maxLength={1000}
                  required
                  name="body"
                  placeholder="Ask about a detail only the owner would know."
                />
              </label>
              <button className="primary">
                <Send size={16} />
                {busy ? "Sending…" : "Send anonymously"}
              </button>
            </fieldset>
          </form>
        </section>
      )}
      {error && <p role="alert">{error}</p>}
      {Array.from(threads.values())
        .filter((m) => m.thread_id !== selected)
        .map((m) => (
          <button
            key={m.thread_id}
            className="panel row"
            disabled={busy}
            onClick={() => {
              setSelected(m.thread_id);
              setError("");
            }}
          >
            <div>
              <strong>
                {m.title} · {m.as_retriever ? "Sender" : "Retriever"}
              </strong>
              <p>
                {m.mine ? "You · " : ""}
                {m.body.slice(0, 90)}
              </p>
              <small>{when(m.sent_at)}</small>
            </div>
            <ChevronRight size={18} />
          </button>
        ))}
    </div>
  );
}
