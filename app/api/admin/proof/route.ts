import { actor } from "../../access";
import { checkFile, client, Problem, route, uuid } from "../../server";

export const GET = route(async (request) => {
  await actor("admin");
  const params = new URL(request.url).searchParams;
  const side = params.get("side");
  const report = params.get("report") ?? "";
  if (
    (side !== "retriever" && side !== "reporter") ||
    !Number.isFinite(Date.parse(report))
  )
    throw new Problem("Invalid evidence request.");
  const db = client();
  const { data, error } = await db
    .from("b2y_items")
    .select("proof_path,dispute_path")
    .eq("id", uuid(params.get("id") ?? ""))
    .eq("status", "Disputed")
    .eq("disputed_at", report)
    .maybeSingle();
  if (error) throw error;
  const path = side === "retriever" ? data?.proof_path : data?.dispute_path;
  if (!path) throw new Problem("Evidence unavailable.", 404);
  const file = await db.storage.from("b2y-proof").download(path);
  if (file.error) throw file.error;
  await checkFile(file.data);
  return new Response(file.data, {
    headers: {
      "Content-Type": file.data.type,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
});
