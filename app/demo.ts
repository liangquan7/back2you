import { demoChange, demoItems, type Action } from "./board-data";
import { DAY, type Listing } from "./model";
import type { Evidence, Message, Queue } from "./review";

// Only opened when the development server explicitly returns demo mode.
// No web storage. Navigation within this tab can simulate different participants.
const alex = "alex@siswa.um.edu.my";
const sam = "sam@siswa.um.edu.my";
const now = () => new Date().toISOString();
const field = (form: FormData, key: string) =>
  String(form.get(key) ?? "").trim();

// Fictional attachment examples for the two sides of the initial demo case.
function sampleLabel(reporter: boolean) {
  const label = reporter ? "S. LIM  /  L" : "A. TAN  /  M";
  const fabric = reporter ? "#385990" : "#415b58";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="330" viewBox="0 0 640 330">
    <rect width="640" height="330" fill="${fabric}"/>
    <path d="M0 42Q320 140 640 42M0 62Q320 160 640 62" stroke="#bac9d1" stroke-dasharray="9 6" stroke-width="3" fill="none"/>
    <rect x="140" y="96" width="360" height="156" rx="8" fill="#eee9de"/>
    <rect x="150" y="106" width="340" height="136" rx="4" fill="none" stroke="#98958e" stroke-width="2" stroke-dasharray="5 4"/>
    <g text-anchor="middle" font-family="sans-serif" fill="#202834">
      <text x="320" y="150" font-size="18" letter-spacing="4">CAMPUS HOODIE</text>
      <text x="320" y="208" font-size="42" font-weight="bold">${label}</text>
      <text x="320" y="303" font-size="18" fill="white">Fictional demo attachment</text>
    </g></svg>`;
  return URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
}

class Sandbox {
  items = demoItems();
  accounts: { admin?: string; inbox?: string } = {};
  history: Queue["history"] = [];
  restrictions: Queue["restrictions"] = [];
  records = new Map<string, Evidence>();
  messages: (Omit<Message, "mine" | "as_retriever"> & {
    sender: string;
    author: string;
  })[] = [];
  constructor() {
    for (const item of this.items) {
      if (!item.retrieved_at) continue;
      this.records.set(item.id, {
        ...item,
        retrieved_at: item.retrieved_at,
        expires_at: new Date(
          Date.parse(item.created_at) + 30 * DAY,
        ).toISOString(),
        retriever_name: "Alex Tan",
        retriever_email: alex,
        retriever_number: "24000073",
        proof_description:
          item.id === "demo-5"
            ? "Size M. There is a small repair on the left cuff."
            : "I wrote my initials on it.",
        proof: item.id === "demo-5" ? sampleLabel(false) : null,
        disputed_at: now(),
        reporter_email: sam,
        dispute: item.id === "demo-5" ? sampleLabel(true) : null,
        dispute_reason:
          "My hoodie has a blue thread stitched into the right sleeve and a name tag inside the pocket. Please check the label.",
      });
    }
    this.messages.push({
      item_id: "demo-5",
      thread_id: "sample",
      title: "Hoodie",
      author: sam,
      sender: sam,
      body: "Could you check which sleeve has the repair? I lost a similar hoodie in Lecture Hall 1.",
      sent_at: now(),
    });
  }
  check(email: string) {
    if (
      this.restrictions.some(
        (r) => r.email === email && Date.parse(r.expires_at) > Date.now(),
      )
    )
      throw new Error(
        "Retrieval and messaging are temporarily restricted for this account.",
      );
  }
  change(form: FormData, action: Action, item?: Listing) {
    const email = field(form, "email").toLowerCase();
    if (action === "claim") this.check(email);
    const next = demoChange(form, action, item);
    const file = form.get("proof");
    const proof =
      file instanceof File && file.size ? URL.createObjectURL(file) : null;
    if (action === "claim") {
      this.records.set(next.id, {
        ...next,
        retrieved_at: next.retrieved_at!,
        expires_at: new Date(
          Date.parse(next.created_at) + 30 * DAY,
        ).toISOString(),
        retriever_name: field(form, "name"),
        retriever_email: email,
        retriever_number: field(form, "number"),
        proof_description: field(form, "description"),
        proof,
        disputed_at: "",
        reporter_email: "",
        dispute: null,
        dispute_reason: "",
      });
    } else if (action === "dispute") {
      const record = this.records.get(next.id);
      if (!record) throw new Error("Check the listing again.");
      Object.assign(record, {
        disputed_at: now(),
        reporter_email: email,
        dispute: proof,
        dispute_reason: field(form, "reason"),
      });
    }
    this.items = item
      ? this.items.map((i) => (i.id === next.id ? next : i))
      : [next, ...this.items];
    return next;
  }
  queue(): Queue {
    const pending = this.items
      .filter((i) => i.status === "Disputed")
      .map(({ id, title, location }) => ({
        id,
        title,
        location,
        disputed_at: this.records.get(id)!.disputed_at,
      }));
    return { pending, history: this.history, restrictions: this.restrictions };
  }
  decide(form: FormData, reviewer: string) {
    const id = field(form, "id"),
      outcome = field(form, "action"),
      note = field(form, "note");
    if (outcome === "lift") {
      this.restrictions = this.restrictions.filter((r) => r.id !== id);
      return;
    }
    const record = this.records.get(id);
    if (!record || record.disputed_at !== field(form, "report"))
      throw new Error("Refresh to see the current report.");
    const days = Number(field(form, "days"));
    if (!note) throw new Error("Give a reason for your decision.");
    if (days)
      this.restrictions.push({
        id: crypto.randomUUID(),
        reason: note,
        email: record.retriever_email,
        expires_at: new Date(Date.now() + days * DAY).toISOString(),
      });
    this.history.unshift({
      id: crypto.randomUUID(),
      title: record.title,
      reviewer,
      outcome,
      note,
      decided_at: now(),
    });
    this.items = this.items.map((i) =>
      i.id !== id
        ? i
        : outcome === "uphold"
          ? { ...i, status: "Retrieved" }
          : {
              ...i,
              status: "Available",
              retrieved_at: null,
              masked_name: null,
              masked_number: null,
            },
    );
    if (record.dispute) URL.revokeObjectURL(record.dispute);
    if (outcome === "reopen") {
      if (record.proof) URL.revokeObjectURL(record.proof);
      this.records.delete(id);
      this.messages = this.messages.filter((m) => m.item_id !== id);
    } else
      Object.assign(record, {
        disputed_at: "",
        reporter_email: "",
        dispute: null,
        dispute_reason: "",
      });
  }
  inbox(email: string): Message[] {
    return this.messages
      .filter(
        (m) =>
          m.sender === email ||
          this.records.get(m.item_id)?.retriever_email === email,
      )
      .map(({ sender, author, ...message }) => ({
        ...message,
        mine: author === email,
        as_retriever: sender !== email,
      }));
  }
  send(form: FormData, email: string) {
    this.check(email);
    const thread = field(form, "thread");
    const previous = this.messages.find((m) =>
      thread
        ? m.thread_id === thread
        : m.item_id === field(form, "item") && m.sender === email,
    );
    const item_id = previous?.item_id ?? field(form, "item");
    const record = this.records.get(item_id);
    const sender = previous?.sender ?? email;
    if (
      !record ||
      sender === record.retriever_email ||
      ![sender, record.retriever_email].includes(email) ||
      (!thread && record.retrieved_at !== field(form, "retrieved"))
    )
      throw new Error(
        "Check that this listing is current and you are not contacting yourself.",
      );
    const thread_id = previous?.thread_id ?? crypto.randomUUID();
    this.messages.unshift({
      item_id,
      thread_id,
      title: record.title,
      author: email,
      sender,
      body: field(form, "body"),
      sent_at: now(),
    });
    return { thread: thread_id };
  }
}
export function sandbox() {
  const tab = window as Window & { b2yDemo?: Sandbox };
  return (tab.b2yDemo ??= new Sandbox());
}
