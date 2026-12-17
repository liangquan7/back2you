import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("fresh install, restricted access, single retrieval and dispute retention", async (t) => {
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
