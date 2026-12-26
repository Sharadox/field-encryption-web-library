import { afterEach, beforeEach, expect, test } from "vitest";
import type { Kysely } from "kysely";
import {
  countColumnDependents,
  readColumnInformation,
} from "@sharadox/field-encryption-web-library/column-information";
import { createPersonTable } from "@sharadox/field-encryption-web-library/test-fixture/person-table";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";

let memory: MemoryDatabase<unknown>;
let database: Kysely<unknown>;
beforeEach(async () => {
  memory = await createPersonTable();
  database = memory.database;
});
afterEach(() => memory.close());

test("reads a column's type and whether it may be null", async () => {
  const person = { schema: "account", table: "person" };
  expect(await readColumnInformation(database, { ...person, column: "email" })).toEqual({
    dataType: "text",
    nullable: false,
  });
  expect(await readColumnInformation(database, { ...person, column: "city" })).toEqual({
    dataType: "character varying",
    nullable: true,
  });
  expect(await readColumnInformation(database, { ...person, column: "id" })).toEqual({
    dataType: "uuid",
    nullable: false,
  });
  expect(await readColumnInformation(database, { ...person, column: "missing" })).toBeUndefined();
  expect(await readColumnInformation(database, { schema: "other", table: "person", column: "email" })).toBeUndefined();
});

test("counts the indexes and constraints that go with a column", async () => {
  const person = { schema: "account", table: "person" };
  expect(await countColumnDependents(database, { ...person, column: "email" })).toEqual({ indexes: 1, constraints: 1 });
  expect(await countColumnDependents(database, { ...person, column: "nickname" })).toEqual({
    indexes: 0,
    constraints: 0,
  });
});
