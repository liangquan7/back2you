import { test } from "node:test";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

const host = "127.0.0.1";
async function listen(server) {
  server.listen(0, host);
  await once(server, "listening");
  return server.address().port;
}

// Exercise the compiled Next handlers and real Supabase SDK against a local HTTP fixture.
test(
  "production routes keep email, proof and reports private and require real verification",
  { timeout: 30000 },
  async (t) => {
    const id = crypto.randomUUID();
    const valid = "987654";
    const email = "test@siswa.um.edu.my";
    const secret = crypto.randomUUID();
    const calls = [];
    let item;
    let failStorage = true;
    let job;
    const stub = createServer(async (req, res) => {
      const url = new URL(req.url, "http://localhost");
      const path = url.pathname;
      const method = req.method;
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const raw = Buffer.concat(chunks).toString();
      const body =
        raw && req.headers["content-type"]?.includes("json")
          ? JSON.parse(raw)
          : null;
      calls.push({ path, method, params: url.searchParams, body });
      function reply(value, code = 200) {
        res.writeHead(code, { "Content-Type": "application/json" });
        res.end(JSON.stringify(value));
      }
      if (path === "/auth/v1/otp") return reply({});
      if (path === "/auth/v1/verify") {
        if (body.token !== valid || body.type !== "email")
          return reply({ message: "invalid" }, 403);
        return reply({
          access_token: "fixture",
          refresh_token: "fixture",
          expires_in: 3600,
          token_type: "bearer",
          user: {
            id,
            email: body.email,
            email_confirmed_at: new Date().toISOString(),
          },
        });
      }
      if (path === "/rest/v1/b2y_items") {
        if (method === "GET") return reply(item ? [item] : []);
        if (method === "POST") {
          item = {
            ...body,
            id,
            created_at: new Date().toISOString(),
            status: "Available",
          };
          return reply({ id }, 201);
        }
        if (method === "PATCH") {
          if (
            url.searchParams.get("id") !== "eq." + id ||
            url.searchParams.get("status") !== "eq." + item.status ||
            !url.searchParams.get("expires_at")?.startsWith("gt.")
          )
            return reply([]);
          Object.assign(item, body);
          return reply([{ id }]);
        }
      }
      if (path === "/rest/v1/b2y_media") {
        if (method === "POST") {
          job = body;
          return reply({}, 201);
        }
        if (method === "GET")
          return reply(
            job && url.searchParams.get("bucket") === "eq.b2y-proof"
              ? [job]
              : [],
          );
        if (method === "DELETE") {
          job = null;
          return reply({});
        }
      }
      if (path.startsWith("/storage/v1/object/b2y-proof/"))
        return reply({ Key: path });
      if (path.startsWith("/storage/v1/object/upload/sign/b2y-video/"))
        return reply({
          url: path.slice("/storage/v1".length) + "?token=fixture",
        });
      if (path.startsWith("/storage/v1/object/sign/b2y-video/"))
        return reply({
          signedURL: path.slice("/storage/v1".length) + "?token=fixture",
        });
      if (path.endsWith("/b2y-video/" + job?.path) && method === "GET") {
        res.writeHead(200, { "Content-Type": "video/webm" });
        return res.end(Buffer.from("1a45dfa3", "hex"));
      }
      if (path === "/storage/v1/object/b2y-proof" && method === "DELETE")
        return failStorage
          ? reply({ message: "unavailable" }, 400)
          : reply([{ name: job.path }]);
      if (path === "/rest/v1/rpc/b2y_expire") return reply(1);
      return reply({ message: "unexpected request" }, 400);
    });
    const stubPort = await listen(stub);
    t.after(() => {
      stub.closeAllConnections();
      stub.close();
    });
    const reserve = createServer();
    const port = await listen(reserve);
    reserve.close();
    const child = spawn(
      process.execPath,
      [
        "node_modules/next/dist/bin/next",
        "start",
        "--hostname",
        host,
        "--port",
        String(port),
      ],
      {
        windowsHide: true,
        stdio: "inherit",
        env: {
          ...process.env,
          NODE_ENV: "production",
          NEXT_TELEMETRY_DISABLED: "1",
          SUPABASE_URL: "http://" + host + ":" + stubPort,
          SUPABASE_SECRET_KEY: "local-test",
          SUPABASE_PUBLISHABLE_KEY: "local-test-public",
          CRON_SECRET: secret,
        },
      },
    );
    t.after(() => child.kill());
    const base = "http://" + host + ":" + port + "/api/";
    for (let i = 0; i < 80; i++) {
      if (await fetch(base + "cleanup").catch(() => null)) break;
      await delay(100);
    }
    async function post(path, fields) {
      const form = new FormData();
      for (const [key, v] of Object.entries(fields)) form.set(key, v);
      return fetch(base + path, { method: "POST", body: form });
    }
    assert.equal((await fetch(base + "cleanup")).status, 401);
    assert.equal(
      (await post("otp", { email: "test@um.edu.my.example.org" })).status,
      400,
    );
    assert.equal(calls.length, 0);
    assert.equal((await post("otp", { email })).status, 200);
    assert.equal(calls.at(-1).body.email, email);
    const ticket = await (await post("video", {})).json();
    assert.equal(ticket.path, job.path);
    assert.ok(ticket.url.includes("/b2y-video/" + job.path));
    assert.equal(
      (
        await post("items", {
          title: "Test",
          location: "Lab",
          category: "Other",
          video: ticket.path,
        })
      ).status,
      201,
    );
    const video = await fetch(base + "video?id=" + id, { redirect: "manual" });
    assert.equal(video.status, 307);
    assert.ok(
      video.headers.get("location").includes("/b2y-video/" + ticket.path),
    );
    const fields = {
      id,
      email,
      code: valid,
      name: "Test User",
      number: "24000089",
      confirmed: "yes",
      description: "private note",
    };
    assert.equal(
      (await post("claim", { ...fields, confirmed: "no" })).status,
      400,
    );
    assert.equal(
      (await post("claim", { ...fields, email: "test@example.com" })).status,
      400,
    );
    assert.equal(
      (await post("claim", { ...fields, code: "000000", demoCode: "000000" }))
        .status,
      401,
    );
    assert.equal(
      (
        await post("claim", {
          ...fields,
          proof: new File(["text"], "bad.png", { type: "image/png" }),
        })
      ).status,
      400,
    );
    assert.equal(item.status, "Available");
    const png = new File([Buffer.from("89504e470d0a1a0a", "hex")], "test.png", {
      type: "image/png",
    });
    assert.equal((await post("claim", { ...fields, proof: png })).status, 200);
    assert.equal(job.bucket, "b2y-proof");
    assert.equal(item.proof_path, job.path);
    assert.equal(item.retriever_email, email);
    assert.equal((await post("claim", fields)).status, 409);
    const report = {
      id,
      reason: "private reason",
      email: "staff@um.edu.my",
      code: valid,
    };
    assert.equal(
      (await post("dispute", { ...report, code: "000000" })).status,
      401,
    );
    assert.equal((await post("dispute", report)).status, 200);
    assert.equal((await post("dispute", report)).status, 409);
    const board = await (await fetch(base + "items")).json();
    assert.equal(board.demo, false);
    assert.equal(board.items[0].status, "Disputed");
    assert.equal(board.items[0].masked_name, "T••• U•••");
    assert.equal(board.items[0].masked_number, "24••••89");
    assert.doesNotMatch(
      calls.at(-1).params.get("select"),
      /proof|email|retriever|dispute|reporter/,
    );
    for (const value of [
      email,
      fields.name,
      fields.number,
      fields.description,
      job.path,
      report.email,
      report.reason,
    ])
      assert.equal(JSON.stringify(board).includes(value), false);
    const clean = () =>
      fetch(base + "cleanup", {
        headers: { Authorization: "Bearer " + secret },
      });
    assert.equal((await clean()).status, 503);
    assert.ok(job);
    failStorage = false;
    assert.equal((await clean()).status, 200);
    assert.equal(job, null);
  },
);
