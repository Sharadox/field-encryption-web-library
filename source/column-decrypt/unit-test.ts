import { afterEach, beforeEach, expect, test } from "vitest";
import { sql, type Kysely } from "kysely";
import { decryptColumn } from "@sharadox/field-encryption-web-library/column-decrypt";
import { encryptColumn } from "@sharadox/field-encryption-web-library/column-encrypt";
import { isFieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";
import type { FieldEncryptionErrorCode } from "@sharadox/field-encryption-web-library/field-encryption-error/type";
import { createTestFieldKeyring } from "@sharadox/field-encryption-web-library/test-keyring";
import {
  createPersonTable,
  PEOPLE,
  readPeople,
  readPersonColumns,
  readPersonIndexes,
} from "@sharadox/field-encryption-web-library/test-fixture/person-table";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";

const keyring = createTestFieldKeyring();
const person = { schema: "account", table: "person", keyring };
let memory: MemoryDatabase<unknown>;
let database: Kysely<unknown>;
beforeEach(async () => {
  memory = await createPersonTable(4);
  database = memory.database;
});
afterEach(() => memory.close());

async function snapshot() {
  return {
    rows: await readPeople(database),
    columns: await readPersonColumns(database),
    indexes: await readPersonIndexes(database),
  };
}

/** Each row's id and value of a column. */
async function values(column: string): Promise<[unknown, unknown][]> {
  return (await readPeople(database)).map((row) => [row.id, row[column]]);
}

async function refusal(promise: Promise<unknown>): Promise<FieldEncryptionErrorCode> {
  try {
    await promise;
  } catch (error) {
    expect(isFieldEncryptionError(error), String(error)).toBe(true);
    for (const { email } of PEOPLE) expect((error as Error).message).not.toContain(email);
    return (error as { code: FieldEncryptionErrorCode }).code;
  }
  throw new Error("expected decryptColumn to refuse");
}

test("encrypting then decrypting gives every value back exactly, with NOT NULL, and drops the ciphertext and index", async () => {
  const original = await values("email");
  await encryptColumn(database, {
    ...person,
    column: "email",
    index: { unique: true, normalize: "lowercase" },
    batchSize: 4,
  });
  const report = await decryptColumn(database, { ...person, column: "email", batchSize: 4 });
  expect(report).toEqual({ rows: 9, decrypted: 9, verified: 9, nullRows: 0, droppedIndexes: 1, dryRun: false });
  for (const { email } of PEOPLE) expect(JSON.stringify(report)).not.toContain(email);
  expect(await values("email")).toEqual(original);
  expect(await readPersonColumns(database)).toEqual(["id not null", "nickname", "city", "age", "email not null"]);
  expect(await readPersonIndexes(database)).toEqual([
    "CREATE UNIQUE INDEX person_pkey ON account.person USING btree (id)",
  ]);
});

test("gives back nullable, row-bound and character varying columns exactly, nulls and empty text included", async () => {
  const nicknames = await values("nickname");
  const cities = await values("city");
  await encryptColumn(database, { ...person, column: "nickname", rowBound: true });
  await encryptColumn(database, { ...person, column: "city", index: { unique: false, normalize: "exact" } });
  expect(await decryptColumn(database, { ...person, column: "nickname", rowBound: true })).toMatchObject({
    rows: 9,
    decrypted: 8,
    verified: 8,
    nullRows: 1,
    droppedIndexes: 0,
  });
  expect(await decryptColumn(database, { ...person, column: "city" })).toMatchObject({
    nullRows: 5,
    droppedIndexes: 1,
  });
  expect(await values("nickname")).toEqual(nicknames);
  expect(await values("city")).toEqual(cities);
  expect(await readPersonColumns(database)).toEqual(["id not null", "email not null", "age", "nickname", "city"]);
});

test("a dry run reports and leaves the table exactly as it was, also inside a given transaction", async () => {
  await encryptColumn(database, { ...person, column: "email", index: { unique: true, normalize: "lowercase" } });
  const before = await snapshot();
  expect(await decryptColumn(database, { ...person, column: "email", dryRun: true })).toMatchObject({
    rows: 9,
    dryRun: true,
  });
  expect(await snapshot()).toEqual(before);
  await database.transaction().execute(async (transaction) => {
    expect(await decryptColumn(transaction, { ...person, column: "email", dryRun: true })).toMatchObject({
      dryRun: true,
    });
    expect(await decryptColumn(transaction, { ...person, column: "email" })).toMatchObject({ dryRun: false });
  });
  expect(await readPersonColumns(database)).toContain("email not null");
});

test("a value that doesn't open, or doesn't read back, aborts everything", async () => {
  await encryptColumn(database, { ...person, column: "nickname", rowBound: true });
  const before = await snapshot();
  expect(await refusal(decryptColumn(database, { ...person, column: "nickname" }))).toBe("verification");
  expect(await snapshot()).toEqual(before);
  await sql
    .raw(
      `create function account.change() returns trigger language plpgsql as $$ begin
       if new.nickname = 'Ana' then new.nickname := 'Mallory'; end if; return new; end $$;
     create trigger change before update on account.person for each row execute function account.change();`,
    )
    .execute(database);
  const withTrigger = await snapshot();
  expect(await refusal(decryptColumn(database, { ...person, column: "nickname", rowBound: true }))).toBe(
    "verification",
  );
  await sql
    .raw(
      `create or replace function account.change() returns trigger language plpgsql as $$ begin
       if new.nickname is null then new.nickname := 'filled'; end if; return new; end $$;`,
    )
    .execute(database);
  expect(await refusal(decryptColumn(database, { ...person, column: "nickname", rowBound: true }))).toBe(
    "verification",
  );
  expect(await snapshot()).toEqual(withTrigger);
});

test("refuses a column that isn't encrypted, or whose plain column is already back", async () => {
  expect(await refusal(decryptColumn(database, { ...person, column: "email" }))).toBe("migration");
  expect(await refusal(decryptColumn(database, { ...person, column: "email", batchSize: 0 }))).toBe("migration");
  await encryptColumn(database, { ...person, column: "city" });
  await sql`alter table account.person add column city text`.execute(database);
  expect(await refusal(decryptColumn(database, { ...person, column: "city" }))).toBe("migration");
  await sql`create table account.legacy (id integer primary key, name_ciphertext text)`.execute(database);
  expect(await refusal(decryptColumn(database, { ...person, table: "legacy", column: "name" }))).toBe("migration");
});
