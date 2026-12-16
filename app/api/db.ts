import { createClient } from "@supabase/supabase-js";

export function db() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
}

export const cutoff = () => Date.now() - 30 * 86400000;
export const failure = () =>
  new Response("Service unavailable.", { status: 503 });

export function field(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function valid(file: File, video = false) {
  const bytes = Buffer.from(await file.slice(0, 16).arrayBuffer());
  const hex = bytes.toString("hex");
  if (video)
    return file.type === "video/webm"
      ? hex.startsWith("1a45dfa3")
      : ["video/mp4", "video/quicktime"].includes(file.type) &&
          bytes.toString("ascii", 4, 8) === "ftyp";
  return (
    (file.type === "image/jpeg" && hex.startsWith("ffd8ff")) ||
    (file.type === "image/png" && hex.startsWith("89504e470d0a1a0a")) ||
    (file.type === "image/webp" &&
      hex.startsWith("52494646") &&
      hex.slice(16, 24) === "57454250")
  );
}
