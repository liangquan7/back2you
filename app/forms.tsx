import { useEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { sandbox } from "./demo";
import {
  Camera,
  Check,
  Flag,
  LoaderCircle,
  Mail,
  MapPin,
  ShieldCheck,
  Video,
  X,
} from "lucide-react";
import {
  categories,
  DAY,
  images,
  type Listing,
  MAX_IMAGE,
  MAX_VIDEO,
  umEmail,
  videos,
} from "./model";
import { type Action, publish, request, RequestError } from "./board-data";
import { Artwork } from "./artwork";

export type Result = { message: string; change?: Listing; conflict?: boolean };

function Attachment({
  name,
  label,
}: {
  name: "photo" | "video" | "proof";
  label: string;
}) {
  const [file, setFile] = useState<File | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState("");
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const video = name === "video";
  const Icon = video ? Video : Camera;
  const types = video ? videos : images;
  const limit = video ? MAX_VIDEO : MAX_IMAGE;
  return (
    <div className="file-slot">
      <label className="attachment">
        {preview ? (
          video ? (
            <video src={preview} muted playsInline preload="metadata" />
          ) : (
            <Image
              src={preview}
              width={98}
              height={65}
              unoptimized
              alt="Selection preview"
            />
          )
        ) : (
          <Icon size={21} />
        )}
        <strong>{label}</strong>
        <small>
          {file?.name ||
            (video ? "MP4, MOV, WebM · 20 MB" : "JPEG, PNG, WebP · 4 MB")}
        </small>
        <input
          ref={inputRef}
          type="file"
          accept={types.join(",")}
          name={name}
          onChange={(e) => {
            const input = e.currentTarget;
            const next = input.files?.[0] ?? null;
            input.setCustomValidity(
              next && (!types.includes(next.type) || next.size > limit)
                ? "Check the format and size (" +
                    limit / 1000000 +
                    " MB maximum)."
                : "",
            );
            input.reportValidity();
            setFile(next);
            setPreview(
              input.validity.valid && next ? URL.createObjectURL(next) : "",
            );
          }}
        />
      </label>
      {file ? (
        <button
          type="button"
          onClick={() => {
            if (inputRef.current) {
              inputRef.current.value = "";
              inputRef.current.setCustomValidity("");
            }
            setFile(null);
            setPreview("");
          }}
        >
          Remove file
        </button>
      ) : (
        <button
          className="capture"
          type="button"
          onClick={() => {
            const input = inputRef.current;
            if (!input) return;
            input.setAttribute("capture", "environment");
            input.click();
            input.removeAttribute("capture");
          }}
        >
          {video ? "Record video" : "Take photo"}
        </button>
      )}
    </div>
  );
}

export function Verification({
  demo,
  onReady,
}: {
  demo: boolean;
  onReady: (ready: boolean) => void;
}) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [hasCode, setHasCode] = useState(false);
  const codeField = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [sample, setSample] = useState("");
  const showCode = sent || hasCode;
  const validEmail = umEmail(email.trim());
  useEffect(() => {
    if (showCode && !sending) codeField.current?.focus();
  }, [showCode, sending]);
  useEffect(() => {
    onReady(showCode && !sending && validEmail && /^\d{6,10}$/.test(code));
  }, [code, validEmail, showCode, sending, onReady]);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  async function send() {
    if (sending || cooldown > 0) return;
    setError("");
    if (!validEmail)
      return setError("Use your @siswa.um.edu.my or @um.edu.my address.");
    setSending(true);
    try {
      if (demo)
        setSample(
          String(
            100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000),
          ),
        );
      else {
        const data = new FormData();
        data.set("email", email.trim());
        await request("otp", data);
      }
      setCooldown(demo ? 5 : 60);
      setCode("");
      setSent(true);
    } catch (e) {
      if (e instanceof RequestError && e.status === 429) {
        setCooldown(e.retryAfter || 60);
        setHasCode(true);
      }
      setError(e instanceof Error ? e.message : "Could not send a code.");
    } finally {
      setSending(false);
    }
  }
  return (
    <section className="verify">
      <label>
        UM email
        <input
          name="email"
          type="email"
          maxLength={100}
          required
          value={email}
          readOnly={sending}
          autoComplete={demo ? "off" : "email"}
          placeholder="name@siswa.um.edu.my"
          onChange={(e) => {
            setEmail(e.target.value);
            setSent(false);
            setCode("");
            setHasCode(false);
            setError("");
          }}
        />
      </label>
      <button
        className="secondary"
        type="button"
        disabled={sending || cooldown > 0}
        onClick={send}
      >
        <Mail size={16} />
        {sending
          ? "Sending…"
          : cooldown
            ? "Request again in " + cooldown + "s"
            : sent
              ? "Resend code"
              : demo
                ? "Get demo code"
                : "Send verification code"}
      </button>
      {!demo && !showCode && !sending && validEmail && (
        <button
          type="button"
          className="use-code"
          onClick={() => {
            setHasCode(true);
            setError("");
          }}
        >
          I already have a code
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      {sent && !error && (
        <p role="status">
          {demo
            ? "Demo code " + sample + " · no email sent"
            : "Check your UM inbox and spam folder. Use the newest code and keep it private."}
        </p>
      )}
      {showCode && (
        <label>
          Verification code
          <input
            ref={codeField}
            name="code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/[\s-]/g, ""))}
            readOnly={sending}
            onPaste={(e) => {
              const digits = e.clipboardData
                .getData("text")
                .replace(/[\s-]/g, "");
              if (!sending && /^\d{6,10}$/.test(digits)) {
                e.preventDefault();
                setCode(digits);
              }
            }}
            required
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={10}
            pattern="[0-9]{6,10}"
            placeholder="Enter code"
          />
        </label>
      )}
      {demo && (
        <input type="hidden" name="demoCode" value={sent ? sample : ""} />
      )}
    </section>
  );
}

function ReportFields() {
  return (
    <>
      <p>
        Share where you found it. Keep contact details and identifiable
        documents out of the public listing.
      </p>
      <div className="uploads">
        <Attachment name="photo" label="Item photo" />
        <Attachment name="video" label="Surroundings" />
      </div>
      <label>
        Item name
        <input
          name="title"
          required
          maxLength={100}
          placeholder="Blue water bottle"
        />
      </label>
      <label>
        Category
        <select name="category" required defaultValue="">
          <option value="" disabled>
            Choose a category
          </option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        Found location
        <input
          name="location"
          required
          maxLength={160}
          placeholder="Block A, MM Lab 2"
        />
      </label>
      <label>
        Note (optional)
        <textarea
          name="note"
          maxLength={1000}
          placeholder="Where should the owner look or collect it?"
        />
      </label>
      <p>Media is optional. Listings stay on the board for 30 days.</p>
    </>
  );
}

function PrivateFields({ claim }: { claim: boolean }) {
  return (
    <>
      {claim ? (
        <>
          <p>
            Confirm only after you have the item. Your initials, partial ID and
            retrieval time will be visible on the board.
          </p>
          <label>
            Full name
            <input
              name="name"
              autoComplete="off"
              required
              minLength={2}
              maxLength={100}
            />
          </label>
          <label>
            Matric or staff number
            <input
              name="number"
              required
              minLength={5}
              maxLength={24}
              autoComplete="off"
            />
          </label>
          <label>
            Private ownership details
            <textarea
              required
              name="description"
              maxLength={1000}
              placeholder="Describe a distinguishing mark or feature."
            />
          </label>
        </>
      ) : (
        <>
          <p>
            The item will stay visible with a Disputed label. Authorized
            administrators can review both records privately.
          </p>
          <label>
            Why is this claim incorrect?
            <textarea
              required
              name="reason"
              maxLength={1000}
              placeholder="Explain what happened."
            />
          </label>
        </>
      )}
      <Attachment name="proof" label="Private proof (optional)" />
      <p>
        Only authorized administrators can review your email and evidence if a
        claim is disputed. Disputed records are retained for review.
      </p>
      {claim && (
        <label className="confirm">
          <input type="checkbox" required name="confirmed" value="yes" />I have
          physically collected this item.
        </label>
      )}
    </>
  );
}

function Details({
  item,
  demo,
  start,
  close,
}: {
  item: Listing;
  demo: boolean;
  start: (a: Action) => void;
  close: () => void;
}) {
  const [video, setVideo] = useState(!item.photo && !!item.video);
  const date = (s: string) =>
    new Date(s).toLocaleString("en-MY", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kuala_Lumpur",
    });
  return (
    <>
      <div className="media">
        {video && item.video ? (
          <video src={item.video} controls playsInline preload="metadata" />
        ) : (
          <Artwork item={item} />
        )}
      </div>
      {item.video && item.photo && (
        <div className="switch">
          <button aria-pressed={!video} onClick={() => setVideo(false)}>
            Item photo
          </button>
          <button aria-pressed={video} onClick={() => setVideo(true)}>
            Surroundings
          </button>
        </div>
      )}
      <div className="place">
        <MapPin size={18} />
        <strong>{item.location}</strong>
      </div>
      {item.note && <p>{item.note}</p>}
      <p className="time">
        Posted {date(item.created_at)} MYT · Visible until{" "}
        {date(new Date(Date.parse(item.created_at) + 30 * DAY).toISOString())}
      </p>
      {item.status === "Available" ? (
        <>
          <p>
            Found your item? Mark it as retrieved once you have collected it.
          </p>
          <button className="primary" onClick={() => start("claim")}>
            <Check size={19} />
            Mark as Retrieved
          </button>
        </>
      ) : (
        <>
          <section className="receipt">
            <strong>
              {item.masked_name} · {item.masked_number}
            </strong>
            <p>{item.retrieved_at && date(item.retrieved_at)} MYT</p>
            <span>
              <ShieldCheck size={16} />
              {demo ? "Simulated verification" : "UM email verified"}
            </span>
            <p>Ownership is self-reported.</p>
          </section>
          <Link
            className="secondary"
            onNavigate={close}
            href={{
              pathname: "/inbox",
              query: { item: item.id, retrieved: item.retrieved_at },
            }}
          >
            <Mail size={17} /> Contact Retriever
          </Link>
          {item.status === "Retrieved" ? (
            <button className="secondary warn" onClick={() => start("dispute")}>
              <Flag size={16} />
              Report Incorrect Claim
            </button>
          ) : (
            <p role="status">
              A report is pending review. This listing is still visible for
              anyone looking for the item.
            </p>
          )}
        </>
      )}
    </>
  );
}

export function Sheet({
  item,
  demo,
  close,
  finish,
}: {
  item?: Listing;
  demo: boolean;
  close: () => void;
  finish: (result: Result) => void;
}) {
  const [action, setAction] = useState<Action | null>(item ? null : "publish");
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [canVerify, setCanVerify] = useState(false);
  const [error, setError] = useState("");
  const claim = action === "claim",
    posting = action === "publish";
  const heading = posting
    ? "Report Found Item"
    : claim
      ? "Confirm retrieval"
      : action === "dispute"
        ? "Report Incorrect Claim"
        : item?.title;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!action || busy || (!posting && !canVerify)) return;
    const data = new FormData(e.currentTarget);
    setError("");
    setBusy(true);
    try {
      for (const key of posting
        ? ["title", "location"]
        : claim
          ? ["name", "number", "description"]
          : ["reason"]) {
        if (!String(data.get(key) ?? "").trim())
          throw new Error("Please fill in the " + key + " field.");
      }
      if (demo) {
        if (
          !posting &&
          (!data.get("code") || data.get("code") !== data.get("demoCode"))
        )
          throw new Error("Enter the demo code shown above.");
      } else if (posting) await publish(data);
      else if (item) {
        data.set("id", item.id);
        if (action === "dispute" && item.retrieved_at)
          data.set("retrieved", item.retrieved_at);
        await request(action, data);
      }
      finish({
        change: demo ? sandbox().change(data, action, item) : undefined,
        message: posting
          ? "Item added to the board."
          : claim
            ? "Item marked as retrieved."
            : "Report saved for review.",
      });
    } catch (e) {
      if (e instanceof RequestError && e.status === 409)
        finish({ message: e.message, conflict: true });
      else setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="sheet-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="sheet-top">
        <div>
          {item && (
            <span className={"tag " + item.status}>
              {action ? item.title : item.status}
            </span>
          )}
          <h2 id="sheet-title">{heading}</h2>
        </div>
        <button
          className="round"
          aria-label="Close"
          disabled={busy}
          onClick={close}
        >
          <X size={20} />
        </button>
      </div>
      <div className="sheet-body" key={action ?? "details"}>
        {demo && (
          <p className="demo-note">
            Local demo · Use fictional details only. Reload to reset.
          </p>
        )}
        {!action && item ? (
          <Details item={item} demo={demo} start={setAction} close={close} />
        ) : (
          <form onSubmit={submit}>
            <fieldset disabled={busy}>
              {posting ? (
                <ReportFields />
              ) : (
                <>
                  <PrivateFields claim={claim} />
                  <Verification demo={demo} onReady={setCanVerify} />
                </>
              )}
              {error && <p role="alert">{error}</p>}
              <button
                type="submit"
                className="primary"
                disabled={!posting && !canVerify}
              >
                {busy && <LoaderCircle size={17} className="animate-spin" />}
                {busy
                  ? "Saving…"
                  : posting
                    ? "Publish to board"
                    : claim
                      ? "Confirm Retrieval"
                      : "Submit report"}
              </button>
            </fieldset>
          </form>
        )}
      </div>
    </dialog>
  );
}
