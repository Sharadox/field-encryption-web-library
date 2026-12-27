import { afterEach, beforeEach, expect, test } from "vitest";
import { sql, type Kysely } from "kysely";
import { runColumnTransaction } from "@sharadox/field-encryption-web-library/column-transaction";
import { createPersonTable, readPeople } from "@sharadox/field-encryption-web-library/test-fixture/person-table";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";

let memory: MemoryDatabase<unknown>;
let database: Kysely<unknown>;
beforeEach(async () => {
  memory = await createPersonTable();
  database = memory.database;
});
afterEach(() => memory.close());

const rename = (transaction: Kysely<unknown>) =>
  sql`update account.person set nickname = 'changed'`.execute(transaction).then(() => "report");

test("commits its own transaction, or rolls it back on a dry run and still answers", async () => {
  const before = await readPeople(database);
  expect(await runColumnTransaction(database, true, rename)).toBe("report");
  expect(await readPeople(database)).toEqual(before);
  expect(await runColumnTransaction(database, false, rename)).toBe("report");
  expect((await readPeople(database)).every((row) => row.nickname === "changed")).toBe(true);
});

test("inside a given transaction, a dry run rolls back to a savepoint and the rest goes on", async () => {
  const before = await readPeople(database);
  await database.transaction().execute(async (transaction) => {
    await sql`update account.person set city = 'Tavira'`.execute(transaction);
    expect(await runColumnTransaction(transaction, true, rename)).toBe("report");
    const rows = await readPeople(transaction);
    expect(rows.map((row) => row.nickname)).toEqual(before.map((row) => row.nickname));
    expect(rows.every((row) => row.city === "Tavira")).toBe(true);
    expect(await runColumnTransaction(transaction, false, rename)).toBe("report");
  });
  expect((await readPeople(database)).every((row) => row.nickname === "changed" && row.city === "Tavira")).toBe(true);
});

test("a failure rolls back everything it did, its own transaction or its savepoint", async () => {
  const before = await readPeople(database);
  const failing = async (transaction: Kysely<unknown>) => {
    await rename(transaction);
    throw new Error("stop");
  };
  await expect(runColumnTransaction(database, false, failing)).rejects.toThrow("stop");
  await expect(runColumnTransaction(database, true, failing)).rejects.toThrow("stop");
  expect(await readPeople(database)).toEqual(before);
  await database.transaction().execute(async (transaction) => {
    await expect(runColumnTransaction(transaction, true, failing)).rejects.toThrow("stop");
    expect(await readPeople(transaction)).toEqual(before);
  });
});
