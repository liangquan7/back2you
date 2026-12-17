import { address, client, json, Problem, readForm, route } from "../server";

export const POST = route(async (request) => {
  const email = address(await readForm(request));
  const { error } = await client(true).auth.signInWithOtp({ email });
  if (error?.status === 429)
    throw new Problem("Please wait before requesting another code.", 429);
  if (error)
    throw new Problem(
      "Could not send a code. Check your email address and try later.",
      503,
    );
  return json({ sent: true });
});
