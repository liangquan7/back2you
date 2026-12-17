import { mask } from "../../model";
import {
  client,
  field,
  json,
  photo,
  Problem,
  readForm,
  route,
  upload,
  uuid,
  verify,
} from "../server";

export const POST = route(async (request) => {
  const form = await readForm(request);
  const id = uuid(field(form, "id", 36));
  const name = field(form, "name", 100);
  const number = field(form, "number", 24).toUpperCase();
  const description = field(form, "description", 1000);
  if (
    !/^[\p{L}\p{M} .’'-]{2,100}$/u.test(name) ||
    !/\p{L}/u.test(name) ||
    !/^[A-Z0-9-]{5,24}$/.test(number)
  )
    throw new Problem("Check your name and matric or staff number.");
  if (form.get("confirmed") !== "yes")
    throw new Problem("Confirm physical collection first.");
  const proof = await photo(form, "proof");
  const email = await verify(form);
  const proof_path = await upload(proof, "b2y-proof");
  const { error, data } = await client()
    .from("b2y_items")
    .update({
      status: "Retrieved",
      ...mask(name, number),
      retrieved_at: new Date().toISOString(),
      retriever_email: email,
      retriever_name: name,
      retriever_number: number,
      proof_description: description,
      proof_path,
    })
    .eq("id", id)
    .eq("status", "Available")
    .gt("expires_at", new Date().toISOString())
    .select("id")
    .maybeSingle();
  if (error?.code === "B2001")
    throw new Problem(
      "Retrieval is temporarily restricted for your account.",
      403,
    );
  if (error) throw error;
  if (!data)
    throw new Problem(
      "Already retrieved or expired. Check the updated board.",
      409,
    );
  return json({ saved: true });
});
