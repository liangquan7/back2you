import { actor, requireForm } from "../access";
import { client, field, json, Problem, readForm, route, uuid } from "../server";
export const GET = route(async (request) => {
  const email = await actor("inbox");
  const item = new URL(request.url).searchParams.get("item");
  if (item !== null) {
    const { data, error } = await client()
      .from("b2y_items")
      .select("title,retrieved_at,retriever_email")
      .eq("id", uuid(item))
      .gt("expires_at", new Date().toISOString())
      .in("status", ["Retrieved", "Disputed"])
      .maybeSingle();
    if (error) throw error;
    if (!data)
      throw new Problem("Retrieval unavailable. Check the board.", 409);
    return json({
      title: data.title,
      retrieved_at: data.retrieved_at,
      own: data.retriever_email === email,
    });
  }
  const { data, error } = await client().rpc("b2y_inbox", { p_actor: email });
  if (error) throw error;
  return json(data);
});
export const POST = route(async (request) => {
  requireForm(request);
  const email = await actor("inbox");
  const form = await readForm(request);
  const thread = field(form, "thread", 36, false);
  const retrieved = thread ? null : field(form, "retrieved", 48);
  if (retrieved && !Number.isFinite(Date.parse(retrieved)))
    throw new Problem("Invalid retrieval.");
  const { data, error } = await client().rpc("b2y_send", {
    p_actor: email,
    p_thread: thread ? uuid(thread) : null,
    p_item: thread ? null : uuid(field(form, "item", 36)),
    p_retrieved: retrieved,
    p_body: field(form, "body", 1000),
  });
  if (error?.code === "B2001")
    throw new Problem(
      "Messaging is temporarily restricted for your account.",
      403,
    );
  if (error?.code === "B2002")
    throw new Problem("Message limit reached. Try again in an hour.", 429);
  if (error) throw error;
  if (!data)
    throw new Problem(
      "Conversation unavailable. Check the listing and make sure you are not contacting yourself.",
      409,
    );
  return json({ thread: data });
});
