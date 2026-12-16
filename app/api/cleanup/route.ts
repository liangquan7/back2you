import { db, cutoff, failure } from "../db";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret)
    return new Response(null, { status: 401 });
  const client = db();
  const before = cutoff();
  // NULL means a legacy row with unverified media ownership.
  const { data, error } = await client
    .from("lost_items")
    .select("id,media_paths")
    .lt("created_at", before)
    .not("media_paths", "is", null)
    .order("created_at")
    .limit(100);
  if (error) return failure();
  let removed = 0;
  for (const row of data) {
    const paths = row.media_paths;
    if (
      !Array.isArray(paths) ||
      !paths.every(
        (p) => typeof p === "string" && /^reports\/[a-f0-9-]{36}$/.test(p),
      )
    )
      continue;
    if (paths.length) {
      const result = await client.storage.from("media").remove(paths);
      if (result.error) continue;
    }
    const result = await client
      .from("lost_items")
      .delete()
      .eq("id", row.id)
      .lt("created_at", before)
      .select("id");
    if (!result.error && result.data?.length) removed++;
  }
  const failed = data.length - removed;
  return Response.json(
    { removed, failed },
    { status: failed ? 503 : 200, headers: { "Cache-Control": "no-store" } },
  );
}
