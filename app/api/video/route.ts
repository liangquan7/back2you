import { client, json, Problem, reserve, route, uuid } from "../server";

// Upload directly to a private bucket so a phone video need not fit in a Vercel request.
export const POST = route(async () => {
  const path = await reserve("b2y-video");
  const { data, error } = await client()
    .storage.from("b2y-video")
    .createSignedUploadUrl(path);
  if (error) throw error;
  return json({ path, url: data.signedUrl });
});

export const GET = route(async (request) => {
  const id = uuid(new URL(request.url).searchParams.get("id") ?? "");
  const db = client();
  const { data, error } = await db
    .from("b2y_items")
    .select("video_path")
    .eq("id", id)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw error;
  if (!data?.video_path) throw new Problem("Video unavailable.", 404);
  const signed = await db.storage
    .from("b2y-video")
    .createSignedUrl(data.video_path, 600);
  if (signed.error) throw signed.error;
  return new Response(null, {
    status: 307,
    headers: {
      Location: signed.data.signedUrl,
      "Cache-Control": "private, no-store",
    },
  });
});
