import { address, client, json, Problem, readForm, route } from "../server";

export const POST = route(async (request) => {
  const email = address(await readForm(request));
  const { error } = await client(true).auth.signInWithOtp({ email });
  if (
    error?.code === "email_address_not_authorized" ||
    error?.code === "otp_disabled" ||
    error?.code === "email_provider_disabled"
  )
    throw new Problem(
      "Email verification is not available for campus accounts yet. Please try again later.",
      503,
    );
  if (error?.status === 429) {
    const response = json(
      {
        error:
          error.code === "over_email_send_rate_limit"
            ? "The email service has reached its sending limit. Try again later or enter a code you already received."
            : "Too many requests. Wait before requesting another code or enter the latest code you received.",
      },
      429,
    );
    response.headers.set("Retry-After", "60");
    return response;
  }
  if (error)
    throw new Problem(
      "Could not send a code. Check the address and try again later.",
      503,
    );
  return json({ sent: true });
});
