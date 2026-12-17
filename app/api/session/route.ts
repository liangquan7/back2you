import { login, logout, requireForm, session } from "../access";
import { json, localDemo, Problem, readForm, route, verify } from "../server";
function scopeOf(request: Request) {
  const scope = new URL(request.url).searchParams.get("scope");
  if (scope !== "admin" && scope !== "inbox")
    throw new Problem("Unknown session.");
  return scope;
}
export const GET = route(async (request) => {
  const scope = scopeOf(request);
  if (localDemo()) return json({ demo: true, user: null });
  try {
    return json({ demo: false, user: await session(scope) });
  } catch (e) {
    if (e instanceof Problem && e.status === 403)
      return json({ demo: false, user: null });
    throw e;
  }
});
export const POST = route(async (request) => {
  requireForm(request);
  const scope = scopeOf(request);
  const form = await readForm(request);
  if (form.get("action") === "logout") {
    await logout(scope);
    return json({ user: null });
  }
  return json({ user: await login(scope, await verify(form)) });
});
