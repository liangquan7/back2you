import { actor, requireForm } from "../access";
import { client, field, json, Problem, readForm, route, uuid } from "../server";

export const GET = route(async (request) => {
  await actor("admin");
  const db = client();
  const id = new URL(request.url).searchParams.get("id");
  if (id !== null) {
    const { data, error } = await db
      .from("b2y_items")
      .select(
        "id,title,location,note,expires_at,disputed_at,reporter_email,dispute_reason,dispute_path,retrieved_at,retriever_email,retriever_name,retriever_number,proof_description,proof_path",
      )
      .eq("id", uuid(id))
      .eq("status", "Disputed")
      .maybeSingle();
    if (error) throw error;
    if (!data)
      throw new Problem("Report already closed. Refresh the queue.", 409);
    const { proof_path, dispute_path, ...record } = data;
    const url =
      "/api/admin/proof?id=" +
      id +
      "&report=" +
      encodeURIComponent(data.disputed_at) +
      "&side=";
    return json({
      ...record,
      proof: proof_path ? url + "retriever" : null,
      dispute: dispute_path ? url + "reporter" : null,
    });
  }
  const [pending, history, restrictions] = await Promise.all([
    db
      .from("b2y_items")
      .select("id,title,location,disputed_at")
      .eq("status", "Disputed")
      .order("disputed_at"),
    db
      .from("b2y_reviews")
      .select("id,title,reviewer,note,outcome,decided_at")
      .order("decided_at", { ascending: false })
      .limit(50),
    db
      .from("b2y_restrictions")
      .select("id,email,reason,expires_at")
      .is("lifted_by", null)
      .gt("expires_at", new Date().toISOString())
      .order("expires_at"),
  ]);
  if (pending.error || history.error || restrictions.error)
    throw new Error("Queue unavailable");
  return json({
    pending: pending.data,
    history: history.data,
    restrictions: restrictions.data,
  });
});

export const POST = route(async (request) => {
  requireForm(request);
  const reviewer = await actor("admin");
  const form = await readForm(request);
  const id = uuid(field(form, "id", 36));
  const action = field(form, "action", 10);
  if (action === "lift") {
    const { data, error } = await client()
      .from("b2y_restrictions")
      .update({ lifted_by: reviewer })
      .eq("id", id)
      .is("lifted_by", null)
      .gt("expires_at", new Date().toISOString())
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Problem("Restriction no longer active.", 409);
  } else {
    const days = Number(field(form, "days", 2));
    const report = field(form, "report", 48);
    if (
      !["uphold", "reopen"].includes(action) ||
      ![0, 1, 7, 30].includes(days) ||
      (days && action !== "reopen") ||
      !Number.isFinite(Date.parse(report))
    )
      throw new Problem("Check your decision.");
    const { data, error } = await client().rpc("b2y_resolve", {
      p_id: id,
      p_report: report,
      p_reviewer: reviewer,
      p_outcome: action,
      p_note: field(form, "note", 500),
      p_days: days,
    });
    if (error) throw error;
    if (!data)
      throw new Problem(
        "This report changed. Refresh to review the latest case.",
        409,
      );
  }
  return json({ saved: true });
});
