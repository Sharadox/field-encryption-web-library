import { afterEach, beforeEach, expect, test } from "vitest";
import { sql, type Kysely } from "kysely";
import {
  checkColumnMigration,
  checkRowIdentifier,
} from "@sharadox/field-encryption-web-library/column-migration-check";
import { isFieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";
import { createPersonTable } from "@sharadox/field-encryption-web-library/test-fixture/person-table";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";

let memory: MemoryDatabase<unknown>;
let database: Kysely<unknown>;
beforeEach(async () => {
  memory = await createPersonTable();
  database = memory.database;
});
afterEach(() => memory.close());

function code(make: () => unknown): string | undefined {
  try {
    make();
  } catch (error) {
    expect(isFieldEncryptionError(error)).toBe(true);
    return (error as { code: string }).code;
  }
  return undefined;
}

test("names the columns a migration adds and checks they fit Postgres", () => {
  expect(checkColumnMigration({ schema: "account", table: "email", column: "address", batchSize: 500 })).toEqual({
    name: "account.email.address",
    ciphertextColumn: "address_ciphertext",
    indexColumn: "address_index",
    uniqueIndexName: "email_address_index_unique",
    lookupIndexName: "email_address_index_lookup",
  });
  expect(code(() => checkColumnMigration({ schema: "account", table: "email", column: "Address", batchSize: 1 }))).toBe(
    "column",
  );
  expect(
    code(() => checkColumnMigration({ schema: "account", table: "email", column: "a".repeat(53), batchSize: 1 })),
  ).toBe("column");
  expect(
    code(() =>
      checkColumnMigration({ schema: "account", table: "t".repeat(40), column: "a".repeat(20), batchSize: 1 }),
    ),
  ).toBe("migration");
  for (const batchSize of [0, -1, 1.5, Number.NaN])
    expect(code(() => checkColumnMigration({ schema: "account", table: "email", column: "address", batchSize }))).toBe(
      "migration",
    );
});

test("needs every row to have an id uuid", async () => {
  await checkRowIdentifier(database, { schema: "account", table: "person" });
  await sql`create table account.legacy (id integer primary key)`.execute(database);
  await sql`create table account.nameless (name text)`.execute(database);
  for (const table of ["legacy", "nameless"])
    await expect(checkRowIdentifier(database, { schema: "account", table })).rejects.toSatisfy((error) =>
      isFieldEncryptionError(error, "migration"),
    );
});
