import { client, json, Problem, route } from "../server";

export const GET = route(async (request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret)
    throw new Problem("Unauthorized.", 401);
  const db = client();
  const { data: removed, error } = await db.rpc("b2y_expire");
  if (error) throw error;
  let failed = 0;
  let files = 0;
  // Deleting a listing queues its files in the same database transaction.
  // Retain failed jobs so a transient Storage outage cannot orphan proofs.
  for (const bucket of ["b2y-photos", "b2y-video", "b2y-proof"]) {
    const { data, error } = await db
      .from("b2y_media")
      .select("path")
      .eq("bucket", bucket)
      .is("item_id", null)
      .lte("purge_at", new Date().toISOString())
      .order("purge_at")
      .limit(500);
    if (error) throw error;
    const paths = data.map((row) => row.path);
    if (!paths.length) continue;
    const result = await db.storage.from(bucket).remove(paths);
    if (result.error) {
      failed += paths.length;
      continue;
    }
    // PostgREST encodes the UUID list into the URL. Bound its size.
    for (let i = 0; i < paths.length; i += 75) {
      const done = await db
        .from("b2y_media")
        .delete()
        .in("path", paths.slice(i, i + 75))
        .is("item_id", null);
      if (done.error) throw done.error;
    }
    files += paths.length;
  }
  return json({ removed, files, failed }, failed ? 503 : 200);
});
