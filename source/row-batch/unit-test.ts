import { afterEach, beforeEach, expect, test } from "vitest";
import type { Kysely } from "kysely";
import { readRowBatches, readRows, writeRows } from "@sharadox/field-encryption-web-library/row-batch";
import {
  createPersonTable,
  PEOPLE,
  readPeople,
} from "@sharadox/field-encryption-web-library/test-fixture/person-table";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";

let memory: MemoryDatabase<unknown>;
let database: Kysely<unknown>;
beforeEach(async () => {
  memory = await createPersonTable();
  database = memory.database;
});
afterEach(() => memory.close());
const person = { schema: "account", table: "person" };

test("reads every row by id in batches, values as text", async () => {
  const batches = [];
  for await (const batch of readRowBatches(database, { ...person, columns: ["email", "city"], batchSize: 2 }))
    batches.push(batch);
  expect(batches.map((batch) => batch.length)).toEqual([2, 2, 1]);
  const rows = batches.flat();
  expect(rows.map((row) => row.email)).toEqual(PEOPLE.map((row) => row.email));
  expect(rows.map((row) => row.city)).toEqual(PEOPLE.map((row) => row.city));
  expect(rows.map((row) => row.id)).toEqual((await readPeople(database)).map((row) => row.id));
});

test("reads chosen rows and writes several columns of many rows at once", async () => {
  const ids = (await readPeople(database)).map((row) => row.id as string);
  await writeRows(database, {
    ...person,
    ids: [ids[0] as string, ids[2] as string],
    values: { nickname: ["first", null], city: ["Olhão", "Lagos"] },
  });
  const rows = await readRows(database, {
    ...person,
    columns: ["nickname", "city"],
    ids: [ids[2] as string, ids[0] as string],
  });
  expect(rows).toEqual([
    { id: ids[0], nickname: "first", city: "Olhão" },
    { id: ids[2], nickname: null, city: "Lagos" },
  ]);
  await writeRows(database, { ...person, ids: [], values: { nickname: [] } });
});
