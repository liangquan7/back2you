import { categories, type Category, type Listing, mask } from "./model";

export function demoItems(): Listing[] {
  const examples: [string, Category, string, string][] = [
    [
      "Headphones",
      "Electronics",
      "MM Lab 2",
      "On the last desk by the windows.",
    ],
    ["Water bottle", "Bottles", "Block A", "Beside the vending machine."],
    ["Backpack", "Bags", "Library", "Ask at the front desk."],
    ["Key ring", "Keys", "Block B", "Handed to campus security."],
    ["Student card", "Cards", "Cafeteria", "Held at the security counter."],
    ["Hoodie", "Clothing", "Lecture Hall 1", "Front row."],
    ["Sunglasses", "Other", "Faculty lounge", "On a table near the entrance."],
    ["Watch", "Electronics", "Block B", "At the reception counter."],
    ["Wallet", "Bags", "Library", "Handed to campus security."],
    ["Phone", "Electronics", "Block A", "At the security counter."],
    ["Notebook", "Other", "MM Lab 1", "Under a chair."],
    ["Umbrella", "Other", "Lobby", "Next to the door."],
    ["Camera", "Electronics", "Lecture Hall 2", "Ask at the general office."],
    ["Scarf", "Clothing", "Library", "By the printer."],
    ["Bus pass", "Cards", "Bus stop", "At the faculty office."],
    ["Earbuds", "Electronics", "Cafeteria", "At the cashier."],
    ["Tote bag", "Bags", "MM Lab 3", "On a chair."],
    ["Lab keys", "Keys", "Lecture Hall 3", "At the security counter."],
    ["Travel mug", "Bottles", "Block A", "By the stairs."],
  ];
  return examples.map(([title, category, location, note], i) => ({
    id: "demo-" + i,
    title,
    category,
    location,
    note,
    created_at: new Date(Date.now() - (i + 1) * 3600000).toISOString(),
    photo: null,
    video: null,
    masked_name: null,
    masked_number: null,
    retrieved_at: null,
    status: "Available",
    ...((i === 1 || i === 5 || i === 10) && {
      status: i === 5 ? ("Disputed" as const) : ("Retrieved" as const),
      retrieved_at: new Date(Date.now() - i * 60000).toISOString(),
      ...mask("Alex Tan", "24000073"),
    }),
  }));
}

export class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryAfter = 0,
  ) {
    super(message);
  }
}

export async function request<T>(path: string, body?: FormData): Promise<T> {
  const response = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: body ? { "X-Back2You": "1" } : undefined,
    body,
    cache: "no-store",
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result)
    throw new RequestError(
      result?.error ||
        (response.status === 413
          ? "File too large."
          : "Could not reach the board. Try again."),
      response.status,
      Number(response.headers.get("Retry-After")) || 0,
    );
  return result;
}

export async function publish(form: FormData) {
  const video = form.get("video");
  form.delete("video");
  if (video instanceof File && video.size) {
    const ticket = await request<{ url: string; path: string }>(
      "video",
      new FormData(),
    );
    const payload = new FormData();
    payload.set("cacheControl", "60");
    payload.set("", video);
    const result = await fetch(ticket.url, { method: "PUT", body: payload });
    if (!result.ok) throw new Error("Video upload failed. Please try again.");
    form.set("video", ticket.path);
  }
  return request<{ id: string }>("items", form);
}

function demoUrl(value: FormDataEntryValue | null) {
  return value instanceof File && value.size
    ? URL.createObjectURL(value)
    : null;
}

// Development only. Keep drafts, emails and evidence out of the board state.
export function demoChange(
  form: FormData,
  action: Action,
  item?: Listing,
): Listing {
  const value = (key: string) => String(form.get(key) ?? "").trim();
  if (item)
    return action === "dispute"
      ? { ...item, status: "Disputed" }
      : {
          ...item,
          status: "Retrieved",
          retrieved_at: new Date().toISOString(),
          ...mask(value("name"), value("number").toUpperCase()),
        };
  return {
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    title: value("title"),
    location: value("location"),
    note: value("note"),
    category: categories.find((c) => c === value("category")) || "Other",
    status: "Available",
    masked_name: null,
    masked_number: null,
    retrieved_at: null,
    photo: demoUrl(form.get("photo")),
    video: demoUrl(form.get("video")),
  };
}

export type Action = "publish" | "claim" | "dispute";
