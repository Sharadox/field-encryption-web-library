import { afterEach, beforeEach, expect, test } from "vitest";
import { sql, type Kysely } from "kysely";
import { rotateColumn } from "@sharadox/field-encryption-web-library/column-rotate";
import { encryptColumn } from "@sharadox/field-encryption-web-library/column-encrypt";
import { decryptColumn } from "@sharadox/field-encryption-web-library/column-decrypt";
import { isFieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";
import type { FieldEncryptionErrorCode } from "@sharadox/field-encryption-web-library/field-encryption-error/type";
import { createTestFieldKeyring } from "@sharadox/field-encryption-web-library/test-keyring";
import {
  createPersonTable,
  readPeople,
  readPersonColumns,
} from "@sharadox/field-encryption-web-library/test-fixture/person-table";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";

const oldKeyring = createTestFieldKeyring({ only: "test-old" });
const keyring = createTestFieldKeyring();
const person = { schema: "account", table: "person" };
let memory: MemoryDatabase<unknown>;
let database: Kysely<unknown>;
beforeEach(async () => {
  memory = await createPersonTable(4);
  database = memory.database;
});
afterEach(() => memory.close());

async function values(column: string): Promise<[unknown, unknown][]> {
  return (await readPeople(database)).map((row) => [row.id, row[column]]);
}

async function refusal(promise: Promise<unknown>): Promise<FieldEncryptionErrorCode> {
  try {
    await promise;
  } catch (error) {
    expect(isFieldEncryptionError(error), String(error)).toBe(true);
    return (error as { code: FieldEncryptionErrorCode }).code;
  }
  throw new Error("expected rotateColumn to refuse");
}

test("re-encrypts every value under the current key, leaving the index, and is idempotent", async () => {
  const nicknames = await values("nickname");
  await encryptColumn(database, {
    ...person,
    keyring: oldKeyring,
    column: "nickname",
    rowBound: true,
    index: { unique: false, normalize: "exact" },
  });
  const indexes = await values("nickname_index");
  const report = await rotateColumn(database, { ...person, keyring, column: "nickname", rowBound: true, batchSize: 2 });
  expect(report).toEqual({ rows: 9, rotated: 8, alreadyCurrent: 0, verified: 8, nullRows: 1, dryRun: false });
  const rows = await readPeople(database);
  expect(
    rows
      .filter((row) => row.nickname_ciphertext !== null)
      .every((row) => String(row.nickname_ciphertext).startsWith("fe1.test-current.")),
  ).toBe(true);
  expect(await values("nickname_index")).toEqual(indexes);
  const rotated = await values("nickname_ciphertext");
  expect(await rotateColumn(database, { ...person, keyring, column: "nickname", rowBound: true })).toMatchObject({
    rotated: 0,
    alreadyCurrent: 8,
    verified: 8,
  });
  expect(await values("nickname_ciphertext")).toEqual(rotated);
  await decryptColumn(database, {
    ...person,
    keyring: createTestFieldKeyring({ only: "test-current" }),
    column: "nickname",
    rowBound: true,
  });
  expect(await values("nickname")).toEqual(nicknames);
});

test("a dry run reports and changes nothing", async () => {
  await encryptColumn(database, { ...person, keyring: oldKeyring, column: "email" });
  const before = await readPeople(database);
  expect(await rotateColumn(database, { ...person, keyring, column: "email", dryRun: true })).toMatchObject({
    rotated: 9,
    dryRun: true,
  });
  expect(await readPeople(database)).toEqual(before);
  await database.transaction().execute(async (transaction) => {
    expect(await rotateColumn(transaction, { ...person, keyring, column: "email", dryRun: true })).toMatchObject({
      dryRun: true,
    });
  });
  expect(await readPeople(database)).toEqual(before);
});

test("a value that doesn't open, or doesn't read back, aborts everything", async () => {
  await encryptColumn(database, { ...person, keyring: oldKeyring, column: "email" });
  const before = await readPeople(database);
  expect(await refusal(rotateColumn(database, { ...person, keyring, column: "email", rowBound: true }))).toBe(
    "verification",
  );
  await sql
    .raw(
      `create function account.change() returns trigger language plpgsql as $$ begin
       new.email_ciphertext := old.email_ciphertext; return new; end $$;
     create trigger change before update on account.person for each row execute function account.change();`,
    )
    .execute(database);
  expect(await refusal(rotateColumn(database, { ...person, keyring, column: "email" }))).toBe("verification");
  await sql
    .raw(
      `create or replace function account.change() returns trigger language plpgsql as $$ begin
       new.email_ciphertext := 'not a ciphertext'; return new; end $$;`,
    )
    .execute(database);
  expect(await refusal(rotateColumn(database, { ...person, keyring, column: "email" }))).toBe("verification");
  await sql`drop trigger change on account.person`.execute(database);
  await encryptColumn(database, { ...person, keyring: oldKeyring, column: "nickname" });
  await sql
    .raw(
      `create or replace function account.change() returns trigger language plpgsql as $$ begin
       new.nickname_ciphertext := null; return new; end $$;
     create trigger change before update on account.person for each row execute function account.change();`,
    )
    .execute(database);
  const withNickname = await readPeople(database);
  expect(await refusal(rotateColumn(database, { ...person, keyring, column: "nickname" }))).toBe("verification");
  expect(await readPeople(database)).toEqual(withNickname);
  expect(withNickname.map((row) => row.email_ciphertext)).toEqual(before.map((row) => row.email_ciphertext));
});

test("refuses a column that isn't encrypted", async () => {
  expect(await refusal(rotateColumn(database, { ...person, keyring, column: "email" }))).toBe("migration");
  expect(await refusal(rotateColumn(database, { ...person, keyring, column: "email", batchSize: 0 }))).toBe(
    "migration",
  );
  await sql`create table account.legacy (id integer primary key, name_ciphertext text)`.execute(database);
  expect(await refusal(rotateColumn(database, { ...person, keyring, table: "legacy", column: "name" }))).toBe(
    "migration",
  );
  expect(await readPersonColumns(database)).toContain("email not null");
});
