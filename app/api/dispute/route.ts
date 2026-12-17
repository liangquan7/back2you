import {
  client,
  field,
  json,
  photo,
  Problem,
  readForm,
  route,
  uuid,
  verify,
  upload,
} from "../server";

export const POST = route(async (request) => {
  const form = await readForm(request);
  const id = uuid(field(form, "id", 36));
  const reason = field(form, "reason", 1000);
  const retrieved = field(form, "retrieved", 48);
  if (!Number.isFinite(Date.parse(retrieved)))
    throw new Problem("Invalid retrieval.");
  const proof = await photo(form, "proof");
  const email = await verify(form);
  const dispute_path = await upload(proof, "b2y-proof");
  const { error, data } = await client()
    .from("b2y_items")
    .update({
      status: "Disputed",
      reporter_email: email,
      dispute_reason: reason,
      dispute_path,
      disputed_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("status", "Retrieved")
    .eq("retrieved_at", retrieved)
    .gt("expires_at", new Date().toISOString())
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (!data)
    throw new Problem(
      "This listing changed or expired. Check the updated board.",
      409,
    );
  return json({ saved: true });
});
