import { db, cutoff, failure, field, valid } from "../db";

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const invalid = () =>
    new Response("Check ID, name, description and proof format.", {
      status: 400,
    });
  if (!form) return invalid();
  const id = field(form, "id");
  const claimantName = field(form, "name");
  const matricNo = field(form, "number");
  const description = field(form, "description");
  if (
    !/^[\w-]{1,100}$/.test(id) ||
    !claimantName ||
    claimantName.length > 120 ||
    !matricNo ||
    matricNo.length > 50 ||
    !description ||
    description.length > 2000
  )
    return invalid();
  const file = form.get("proof");
  let proof = null;
  if (file !== null) {
    if (!(file instanceof File)) return invalid();
    if (file.size > 2000000)
      return new Response("Proof too large.", { status: 413 });
    if (!(await valid(file))) return invalid();
    // Keep proof in the restricted row. A losing request never writes a file.
    proof = {
      type: file.type,
      base64: Buffer.from(await file.arrayBuffer()).toString("base64"),
    };
  }
  const claim = {
    claimantName,
    matricNo,
    description,
    proof,
    createdAt: new Date().toISOString(),
    isVerified: false,
  };
  const { data, error } = await db()
    .from("lost_items")
    .update({ status: "Claimed", claims: [claim] })
    .eq("id", id)
    .eq("status", "Active")
    .gte("created_at", cutoff())
    .select("id")
    .maybeSingle();
  if (error) return failure();
  return new Response(null, { status: data ? 204 : 409 });
}
