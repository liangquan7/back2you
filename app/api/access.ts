import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { client, Problem } from "./server";

export type Scope = "admin" | "inbox";
export function requireForm(request: Request) {
  if (
    request.headers.get("x-back2you") !== "1" ||
    !["same-origin", null].includes(request.headers.get("sec-fetch-site"))
  )
    throw new Problem("Open Back2You to continue.", 403);
}
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const key = (scope: Scope) =>
  (process.env.NODE_ENV === "production" ? "__Host-" : "") + "b2y_" + scope;
function allow(scope: Scope, email: string) {
  if (
    scope === "admin" &&
    !(process.env.ADMIN_EMAILS ?? "")
      .toLowerCase()
      .split(",")
      .some((entry) => entry.trim() === email)
  )
    throw new Problem("This mailbox does not have administrator access.", 403);
}
export async function logout(scope: Scope) {
  const jar = await cookies();
  const value = jar.get(key(scope))?.value;
  if (value)
    jar.set(key(scope), "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: 0,
    });
  if (value) {
    const { error } = await client()
      .from("b2y_sessions")
      .delete()
      .eq("digest", digest(value))
      .eq("scope", scope);
    if (error) throw error;
  }
}
export async function login(scope: Scope, email: string) {
  allow(scope, email);
  await logout(scope);
  const value = randomBytes(32).toString("hex");
  const maxAge = scope === "admin" ? 1800 : 3600;
  const expires_at = new Date(Date.now() + maxAge * 1000).toISOString();
  const { error } = await client()
    .from("b2y_sessions")
    .insert({ scope, email, expires_at, digest: digest(value) });
  if (error) throw error;
  (await cookies()).set(key(scope), value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge,
  });
  return { email, expires_at };
}
export async function session(scope: Scope) {
  const value = (await cookies()).get(key(scope))?.value;
  if (!value) return null;
  const { data, error } = await client()
    .from("b2y_sessions")
    .select("email,expires_at")
    .eq("digest", digest(value))
    .eq("scope", scope)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  allow(scope, data.email);
  return { email: data.email as string, expires_at: data.expires_at as string };
}
export async function actor(scope: Scope) {
  const user = await session(scope);
  if (!user) throw new Problem("Sign in to continue.", 401);
  return user.email;
}
