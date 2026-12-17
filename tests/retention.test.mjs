import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

async function setup(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema storage;
    create table storage.buckets(id text, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(bucket_id text);
  `);
  await db.exec(
    await readFile(
      new URL("../supabase/phase-one.sql", import.meta.url),
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      new URL("../supabase/phase-two.sql", import.meta.url),
      "utf8",
    ),
  );
  return db;
}
test("fresh install, restricted access, single retrieval and dispute retention", async (t) => {
  const db = await setup(t);
  const one = async (query, params = []) =>
    (await db.query(query, params)).rows[0];
  for (const role of ["anon", "authenticated"]) {
    assert.equal(
      (
        await one(
          "select has_table_privilege($1,'b2y_items','SELECT,INSERT,UPDATE,DELETE') ok",
          [role],
        )
      ).ok,
      false,
    );
    assert.equal(
      (
        await one(
          "select has_function_privilege($1,'b2y_expire()','EXECUTE') ok",
          [role],
        )
      ).ok,
      false,
    );
  }
  assert.equal(
    (await one("select public from storage.buckets where id='b2y-proof'"))
      .public,
    false,
  );
  await db.exec("set role service_role");
  const asset = async (bucket) =>
    (
      await one(
        "insert into b2y_media(path,bucket) values (gen_random_uuid(),$1) returning path",
        [bucket],
      )
    ).path;
  const proof = await asset("b2y-proof"),
    video = await asset("b2y-video"),
    photo = await asset("b2y-photos");
  const create =
    "insert into b2y_items(title,location,category,photo_path,video_path) values('Test','Lab','Other',$1,$2) returning id";
  await assert.rejects(one(create, [proof, null]), /Upload unavailable/);
  const { id } = await one(create, [photo, video]);
  await assert.rejects(one(create, [photo, null]), /Upload unavailable/);
  const retrieve =
    "update b2y_items set status='Retrieved', retriever_email='tester', retrieved_at=now(), proof_path=$2 where id=$1 and status='Available' and expires_at>now() returning id";
  assert.equal((await one(retrieve, [id, proof])).id, id);
  assert.equal(await one(retrieve, [id, null]), undefined);
  const dispute = await asset("b2y-proof");
  const fresh = await one(create, [null, null]);
  await db.query(
    "update b2y_items set status='Disputed',reporter_email='other',disputed_at=now(),dispute_path=$2,expires_at=now()-interval '1 day' where id=$1 and status='Retrieved'",
    [id, dispute],
  );
  assert.equal((await one("select b2y_expire() as n")).n, 0);
  assert.equal(
    (await one("select count(*)::int n from b2y_media where purge_at is null"))
      .n,
    4,
  );
  await db.query("update b2y_items set status='Retrieved' where id=$1", [id]);
  assert.equal((await one("select b2y_expire() as n")).n, 1);
  assert.equal(
    (
      await one(
        "select count(*)::int n from b2y_media where purge_at<=now() and item_id is null",
      )
    ).n,
    4,
  );
  assert.equal((await one("select id from b2y_items")).id, fresh.id);
  assert.equal((await one("select b2y_expire() as n")).n, 0);
});

test("only participants can message, reviews apply once, reopening isolates new retrievals", async (t) => {
  const db = await setup(t);
  const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
  for (const role of ["anon", "authenticated"]) {
    for (const table of [
      "b2y_sessions",
      "b2y_restrictions",
      "b2y_reviews",
      "b2y_threads",
      "b2y_messages",
    ]) {
      assert.equal(
        (
          await one(
            "select has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE') ok",
            [role, table],
          )
        ).ok,
        false,
      );
    }
    assert.equal(
      (
        await one(
          "select count(*)::int n from pg_proc where proname like 'b2y_%' and has_function_privilege($1,oid,'EXECUTE')",
          [role],
        )
      ).n,
      0,
    );
  }
  await db.exec("set role service_role");
  const { id } = await one(
    "insert into b2y_items(title,location,category) values('Keys','Hall','Keys') returning id",
  );
  const claim = (email) =>
    one(
      "update b2y_items set status='Retrieved',retriever_email=$2,retriever_number='12345',masked_name='A',retrieved_at='2026-06-01' where id=$1 and status='Available' returning id",
      [id, email],
    );
  await claim("owner");
  const addProof = async (key) => {
    const file = await one(
      "insert into b2y_media(path,bucket) values(gen_random_uuid(),'b2y-proof') returning path",
    );
    await db.query("update b2y_items set " + key + "=$1 where id=$2", [
      file.path,
      id,
    ]);
    return file.path;
  };
  const proof = await addProof("proof_path");
  const send = async (who, thread = null, stamp = "2026-06-01") =>
    (
      await one("select b2y_send($1,$2,$3,$4,'hello') sent", [
        who,
        id,
        stamp,
        thread,
      ])
    ).sent;
  const inbox = async (who) =>
    (await db.query("select * from b2y_inbox($1)", [who])).rows;
  assert.equal(await send("owner"), null);
  assert.equal(await send("visitor", null, "2026-05-01"), null);
  const thread = await send("visitor");
  assert.ok(thread);
  assert.equal(await send("outsider", thread), null);
  assert.deepEqual(await inbox("outsider"), []);
  assert.equal(await send("owner", thread), thread);
  const received = await inbox("visitor");
  assert.deepEqual(
    received.map((m) => m.mine),
    [false, true],
  );
  assert.doesNotMatch(JSON.stringify(received), /owner|visitor/);
  assert.equal((await inbox("owner"))[0].mine, true);
  const report = (stamp) =>
    one(
      "update b2y_items set status='Disputed',disputed_at=$2,reporter_email='visitor',dispute_reason='private' where id=$1",
      [id, stamp],
    );
  const decide = async (stamp, decision, days = 0) =>
    (
      await one("select b2y_resolve($1,$2,'admin',$3,'reviewed',$4) ok", [
        id,
        stamp,
        decision,
        days,
      ])
    ).ok;
  await report("2026-06-02");
  const file = await addProof("dispute_path");
  await assert.rejects(decide("2026-06-02", "uphold", 7), /Invalid decision/);
  assert.equal(await decide("2026-06-02", "uphold"), true);
  const attached = async (path) =>
    (await one("select item_id from b2y_media where path=$1", [path])).item_id;
  assert.equal(await attached(proof), id);
  assert.equal(await attached(file), null);
  assert.equal(
    (await one("select reporter_email from b2y_items")).reporter_email,
    null,
  );
  assert.equal((await inbox("visitor")).length, 2);
  await report("2026-06-03");
  assert.equal(await decide("2026-06-02", "reopen"), false);
  assert.equal(await decide("2026-06-03", "reopen", 7), true);
  assert.equal(await attached(proof), null);
  assert.equal(await decide("2026-06-03", "uphold"), false);
  assert.deepEqual(
    await one(
      "select status,retriever_email,masked_name,retriever_number from b2y_items",
    ),
    {
      status: "Available",
      retriever_email: null,
      masked_name: null,
      retriever_number: null,
    },
  );
  await assert.rejects(claim("owner"), /Restricted/);
  await claim("new owner");
  assert.equal(await send("visitor", thread), null);
  assert.deepEqual(await inbox("new owner"), []);
  await assert.rejects(send("owner"), /Restricted/);
  await db.exec("update b2y_restrictions set lifted_by='admin'");
  assert.ok(await send("owner"));
  assert.equal((await one("select count(*)::int n from b2y_reviews")).n, 2);
  await db.exec("update b2y_items set expires_at=now();select b2y_expire()");
  for (const table of ["b2y_reviews", "b2y_threads", "b2y_messages"])
    assert.equal(await one("select * from " + table), undefined);
});
