import "server-only";
import { createClient } from "@supabase/supabase-js";
import { images, MAX_IMAGE, MAX_VIDEO, umEmail, videos } from "../model";

export class Problem extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export function json(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export function route(handler: (request: Request) => Promise<Response>) {
  return async (request: Request) => {
    try {
      if (request.method === "POST") {
        if (
          request.headers.get("x-back2you") !== "1" ||
          !["same-origin", null].includes(request.headers.get("sec-fetch-site"))
        )
          throw new Problem("Use the Back2You board to submit this form.", 403);
        if (Number(request.headers.get("content-length")) > 4_300_000)
          throw new Problem("Choose an image under 4 MB.", 413);
      }
      return await handler(request);
    } catch (error) {
      if (error instanceof Problem)
        return json({ error: error.message }, error.status);
      return json(
        { error: "Service unavailable. Please try again later." },
        503,
      );
    }
  };
}

export const localDemo = () =>
  process.env.NODE_ENV === "development" &&
  !process.env.VERCEL &&
  !process.env.SUPABASE_URL;

export function client(auth = false) {
  const url = process.env.SUPABASE_URL;
  const key = auth
    ? process.env.SUPABASE_PUBLISHABLE_KEY
    : process.env.SUPABASE_SECRET_KEY;
  if (!url || !key)
    throw new Problem("Cloud setup pending. The board is offline.", 503);
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export async function readForm(request: Request) {
  const form = await request.formData().catch(() => null);
  if (!form) throw new Problem("Invalid form.");
  return form;
}

export function field(
  form: FormData,
  key: string,
  max: number,
  required = true,
) {
  const value = form.get(key) ?? "";
  if (
    typeof value !== "string" ||
    value.length > max ||
    (required && !value.trim())
  )
    throw new Problem("Check the " + key + " field.");
  return value.trim();
}

export function address(form: FormData) {
  const email = field(form, "email", 100).toLowerCase();
  if (!umEmail(email))
    throw new Problem("Use your @siswa.um.edu.my or @um.edu.my email.");
  return email;
}

export function uuid(value: string) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value))
    throw new Problem("Invalid reference.");
  return value;
}

export async function verify(form: FormData) {
  const email = address(form);
  const token = field(form, "code", 10);
  if (!/^\d{6,10}$/.test(token))
    throw new Problem("Enter the numeric code from your email.");
  const { data, error } = await client(true).auth.verifyOtp({
    email,
    token,
    type: "email",
  });
  if (error?.status === 429)
    throw new Problem("Too many attempts. Please wait and retry.", 429);
  if (error && (!error.status || error.status >= 500))
    throw new Problem(
      "Verification is temporarily unavailable. Try again later.",
      503,
    );
  if (error?.code === "otp_expired")
    throw new Problem(
      "This code is invalid or expired. Use the newest email or request a fresh code.",
      401,
    );
  if (
    error ||
    !data.session ||
    data.user?.email?.toLowerCase() !== email ||
    !data.user.email_confirmed_at
  )
    throw new Problem(
      "Invalid or expired code. Check your email or request a new code.",
      401,
    );
  return email;
}

export async function checkFile(file: Blob, video = false) {
  if (file.size > (video ? MAX_VIDEO : MAX_IMAGE))
    throw new Problem(
      video ? "Videos must be under 20 MB." : "Images must be under 4 MB.",
      413,
    );
  const bytes = Buffer.from(await file.slice(0, 16).arrayBuffer());
  const hex = bytes.toString("hex");
  const valid = video
    ? videos.includes(file.type) &&
      (file.type === "video/webm"
        ? hex.startsWith("1a45dfa3")
        : bytes.toString("ascii", 4, 8) === "ftyp")
    : images.includes(file.type) &&
      ((file.type === "image/jpeg" && hex.startsWith("ffd8ff")) ||
        (file.type === "image/png" && hex.startsWith("89504e470d0a1a0a")) ||
        (file.type === "image/webp" &&
          hex.startsWith("52494646") &&
          hex.slice(16, 24) === "57454250"));
  if (!valid)
    throw new Problem(
      video ? "Unsupported video." : "Choose a JPEG, PNG or WebP photo.",
    );
}

export async function photo(form: FormData, key: string) {
  const file = form.get(key);
  if (file === null || (file instanceof File && !file.name && !file.size))
    return null;
  if (!(file instanceof File)) throw new Problem("Invalid photo.");
  await checkFile(file);
  return file;
}

// Reserve before writing. Unattached uploads are swept even if a request is interrupted.
export async function reserve(
  bucket: "b2y-photos" | "b2y-proof" | "b2y-video",
) {
  const path = crypto.randomUUID();
  const { error } = await client().from("b2y_media").insert({ path, bucket });
  if (error) throw error;
  return path;
}

export async function upload(
  file: File | null,
  bucket: "b2y-photos" | "b2y-proof",
) {
  if (!file) return null;
  const path = await reserve(bucket);
  const { error } = await client()
    .storage.from(bucket)
    .upload(path, file, { contentType: file.type, cacheControl: "60" });
  if (error) throw error;
  return path;
}
