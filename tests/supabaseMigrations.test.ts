import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  STATUS_FILE,
  addStamp,
  findProblems,
  readMigrations,
  stampLine,
  statusQuery,
} from "../scripts/supabase/migrations.ts";

test("every migration has its own version, records itself, and the status SQL is current", () => {
  assert.deepEqual(findProblems(readMigrations(), readFileSync(STATUS_FILE, "utf8")), []);
});

test("addStamp puts the record inside the file's transaction", () => {
  const out = addStamp("begin;\nalter table t add column c int;\ncommit;\n\nnotify pgrst, 'reload schema';\n", "20990101000100", "demo");
  const lines = out.split("\n");
  assert.ok(lines.indexOf(stampLine("20990101000100", "demo")) < lines.indexOf("commit;"));
  assert.equal(addStamp(out, "20990101000100", "demo"), out);
});

test("addStamp appends to a file without a transaction", () => {
  const out = addStamp("create table t (id int);\n", "20990101000100", "demo");
  assert.ok(out.trimEnd().endsWith(stampLine("20990101000100", "demo")));
});

test("findProblems flags a reused version and a missing record", () => {
  const sql = (v: string, n: string) => `begin;\n${stampLine(v, n)}\ncommit;\n`;
  const problems = findProblems([
    { file: "20990101000100_a.sql", version: "20990101000100", name: "a", sql: sql("20990101000100", "a") },
    { file: "20990101000100_b.sql", version: "20990101000100", name: "b", sql: sql("20990101000100", "b") },
    { file: "20990101000200_c.sql", version: "20990101000200", name: "c", sql: "begin;\ncommit;\n" },
  ]);
  assert.equal(problems.length, 2);
  assert.match(problems[0], /already used/);
  assert.match(problems[1], /must record itself/);
});

test("the status SQL lists every version", () => {
  const migrations = readMigrations();
  const sql = statusQuery(migrations);
  for (const m of migrations) assert.ok(sql.includes(`('${m.version}', '${m.name}')`));
});
