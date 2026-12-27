import { afterEach, beforeEach, expect, test } from "vitest";
import { sql, type Kysely } from "kysely";
import { encryptColumn } from "@sharadox/field-encryption-web-library/column-encrypt";
import { blindIndex } from "@sharadox/field-encryption-web-library/blind-index";
import { decryptField } from "@sharadox/field-encryption-web-library/field-decrypt";
import { encryptField } from "@sharadox/field-encryption-web-library/field-encrypt";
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
  memory = await createPersonTable();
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

async function refusal(promise: Promise<unknown>): Promise<FieldEncryptionErrorCode> {
  try {
    await promise;
  } catch (error) {
    expect(isFieldEncryptionError(error), String(error)).toBe(true);
    for (const { email } of PEOPLE) expect((error as Error).message).not.toContain(email);
    return (error as { code: FieldEncryptionErrorCode }).code;
  }
  throw new Error("expected encryptColumn to refuse");
}

test("encrypts a NOT NULL column with a unique blind index, keeping NOT NULL and dropping its old index", async () => {
  const before = await readPeople(database);
  const report = await encryptColumn(database, {
    ...person,
    column: "email",
    index: { unique: true, normalize: "lowercase" },
  });
  expect(report).toEqual({
    rows: 5,
    encrypted: 5,
    verified: 5,
    nullRows: 0,
    indexCollisions: 0,
    droppedIndexes: 1,
    droppedConstraints: 1,
    dryRun: false,
  });
  for (const { email } of PEOPLE) expect(JSON.stringify(report)).not.toContain(email);
  expect(await readPersonColumns(database)).toEqual([
    "id not null",
    "nickname",
    "city",
    "age",
    "email_ciphertext not null",
    "email_index not null",
  ]);
  expect(await readPersonIndexes(database)).toEqual([
    "CREATE UNIQUE INDEX person_email_index_unique ON account.person USING btree (email_index)",
    "CREATE UNIQUE INDEX person_pkey ON account.person USING btree (id)",
  ]);
  const after = await readPeople(database);
  for (const [position, row] of after.entries()) {
    const email = before[position]?.email as string;
    expect(row.id).toBe(before[position]?.id);
    expect(row.email_ciphertext).toMatch(/^fe1\.test-current\./);
    expect(
      await decryptField(keyring, { column: "account.person.email", ciphertext: row.email_ciphertext as string }),
    ).toBe(email);
    expect(row.email_index).toBe(
      await blindIndex(keyring, { column: "account.person.email", value: email.toUpperCase(), normalize: "lowercase" }),
    );
  }
  await expect(
    sql`insert into account.person (email_ciphertext, email_index) values ('x', ${after[0]?.email_index as string})`.execute(
      database,
    ),
  ).rejects.toThrow("duplicate key");
});

test("encrypts a nullable column with repeated values, counting them, under a plain index", async () => {
  const report = await encryptColumn(database, {
    ...person,
    column: "city",
    index: { unique: false, normalize: "exact" },
    batchSize: 2,
  });
  expect(report).toMatchObject({
    rows: 5,
    encrypted: 4,
    verified: 4,
    nullRows: 1,
    indexCollisions: 1,
    droppedIndexes: 0,
  });
  expect(await readPersonColumns(database)).toContain("city_ciphertext");
  expect(await readPersonIndexes(database)).toContain(
    "CREATE INDEX person_city_index_lookup ON account.person USING btree (city_index)",
  );
  const rows = await readPeople(database);
  expect(rows.map((row) => row.city_ciphertext === null)).toEqual(PEOPLE.map((row) => row.city === null));
  expect(rows.map((row) => row.city_index === null)).toEqual(PEOPLE.map((row) => row.city === null));
  expect(rows[0]?.city_index).toBe(rows[1]?.city_index);
});

test("binds values to their rows when asked, without an index", async () => {
  memory.close();
  memory = await createPersonTable(7);
  database = memory.database;
  const report = await encryptColumn(database, { ...person, column: "nickname", rowBound: true, batchSize: 3 });
  expect(report).toMatchObject({ rows: 12, encrypted: 11, verified: 11, nullRows: 1, indexCollisions: 0 });
  expect(await readPersonColumns(database)).not.toContain("nickname_index");
  const [first, second] = await readPeople(database);
  const column = "account.person.nickname";
  expect(
    await decryptField(keyring, { column, row: first?.id as string, ciphertext: first?.nickname_ciphertext as string }),
  ).toBe("Ana");
  await expect(decryptField(keyring, { column, ciphertext: first?.nickname_ciphertext as string })).rejects.toThrow();
  await expect(
    decryptField(keyring, { column, row: second?.id as string, ciphertext: first?.nickname_ciphertext as string }),
  ).rejects.toThrow();
});

test("a dry run does everything, reports it, and leaves the table exactly as it was", async () => {
  const before = await snapshot();
  const report = await encryptColumn(database, {
    ...person,
    column: "email",
    index: { unique: true, normalize: "lowercase" },
    dryRun: true,
  });
  expect(report).toMatchObject({ rows: 5, encrypted: 5, verified: 5, dryRun: true });
  expect(await snapshot()).toEqual(before);
});

test("runs inside a given transaction, and its dry run there keeps the rest of the transaction", async () => {
  await database.transaction().execute(async (transaction) => {
    await sql`update account.person set age = 31`.execute(transaction);
    expect(await encryptColumn(transaction, { ...person, column: "nickname", dryRun: true })).toMatchObject({
      dryRun: true,
    });
    expect(await readPersonColumns(transaction)).toContain("nickname");
    expect(await encryptColumn(transaction, { ...person, column: "email" })).toMatchObject({ encrypted: 5 });
  });
  expect(await readPersonColumns(database)).toContain("email_ciphertext not null");
  expect((await readPeople(database)).every((row) => row.age === 31)).toBe(true);
});

test("a value that doesn't read back exactly aborts everything", async () => {
  const before = await snapshot();
  const other = await encryptField(keyring, { column: "account.person.email", value: "mallory@example.com" });
  await sql
    .raw(
      `create function account.swap() returns trigger language plpgsql as $$ begin
         if new.email = 'carla@example.com' then new.email_ciphertext := '${other}'; end if; return new; end $$;
       create trigger swap before update on account.person for each row execute function account.swap();`,
    )
    .execute(database);
  const withTrigger = await snapshot();
  expect(await refusal(encryptColumn(database, { ...person, column: "email" }))).toBe("verification");
  expect(await snapshot()).toEqual(withTrigger);
  await sql
    .raw(
      `create or replace function account.swap() returns trigger language plpgsql as $$ begin
       new.email_index := 'changed'; return new; end $$;`,
    )
    .execute(database);
  expect(
    await refusal(
      encryptColumn(database, { ...person, column: "email", index: { unique: true, normalize: "lowercase" } }),
    ),
  ).toBe("verification");
  await sql
    .raw(
      `create or replace function account.swap() returns trigger language plpgsql as $$ begin
       new.email_ciphertext := 'not a ciphertext'; return new; end $$;`,
    )
    .execute(database);
  expect(await refusal(encryptColumn(database, { ...person, column: "email" }))).toBe("verification");
  expect(await snapshot()).toEqual(withTrigger);
  expect(withTrigger.rows).toEqual(before.rows);
});

test("a null that doesn't stay null, or a value that vanishes, aborts everything", async () => {
  const before = await snapshot();
  const change = (body: string) =>
    sql
      .raw(
        `create or replace function account.change() returns trigger language plpgsql as $$ begin ${body} return new; end $$;
         create or replace trigger change before update on account.person for each row execute function account.change();`,
      )
      .execute(database);
  await change("if new.nickname is null then new.nickname_ciphertext := 'filled'; end if;");
  expect(await refusal(encryptColumn(database, { ...person, column: "nickname" }))).toBe("verification");
  await change("if new.nickname is null then new.nickname_index := 'filled'; end if;");
  expect(
    await refusal(
      encryptColumn(database, { ...person, column: "nickname", index: { unique: false, normalize: "exact" } }),
    ),
  ).toBe("verification");
  await change("new.nickname_ciphertext := null;");
  expect(await refusal(encryptColumn(database, { ...person, column: "nickname" }))).toBe("verification");
  expect((await snapshot()).rows).toEqual(before.rows);
});

test("refuses a unique index over repeated values, and columns it can't take", async () => {
  const before = await snapshot();
  expect(
    await refusal(encryptColumn(database, { ...person, column: "city", index: { unique: true, normalize: "exact" } })),
  ).toBe("verification");
  expect(await refusal(encryptColumn(database, { ...person, column: "missing" }))).toBe("migration");
  expect(await refusal(encryptColumn(database, { ...person, column: "age" }))).toBe("migration");
  expect(await refusal(encryptColumn(database, { ...person, column: "Email" }))).toBe("column");
  expect(await refusal(encryptColumn(database, { ...person, column: "email", batchSize: 0 }))).toBe("migration");
  expect(await refusal(encryptColumn(database, { ...person, column: `e${"x".repeat(52)}` }))).toBe("column");
  expect(await snapshot()).toEqual(before);
  await sql`alter table account.person add column nickname_ciphertext text, add column city_index text`.execute(
    database,
  );
  expect(await refusal(encryptColumn(database, { ...person, column: "nickname" }))).toBe("migration");
  expect(
    await refusal(encryptColumn(database, { ...person, column: "city", index: { unique: false, normalize: "exact" } })),
  ).toBe("migration");
  await sql`create table account.legacy (id integer primary key, name text)`.execute(database);
  expect(await refusal(encryptColumn(database, { ...person, table: "legacy", column: "name" }))).toBe("migration");
});

test("works on a table with deferred constraint triggers (the account system's checks), which would otherwise block the ALTER", async () => {
  await sql`create function account.person_check() returns trigger language plpgsql as $$ begin return null; end $$`.execute(
    database,
  );
  await sql`create constraint trigger person_check after insert or update on account.person deferrable initially deferred for each row execute function account.person_check()`.execute(
    database,
  );
  const report = await encryptColumn(database, {
    ...person,
    column: "email",
    index: { unique: true, normalize: "lowercase" },
  });
  expect(report.encrypted).toBe(5);
  const dry = await encryptColumn(database, { ...person, column: "city", dryRun: true });
  expect(dry.verified).toBe(4);
});

test("inside a caller's transaction, deferred constraint triggers are deferred again afterwards (later migrations keep their deferral)", async () => {
  await sql`create function account.person_city_check() returns trigger language plpgsql as $$
    begin
      if exists (select 1 from account.person where city = 'Nowhere') then raise exception 'nowhere'; end if;
      return null;
    end $$`.execute(database);
  await sql`create constraint trigger person_city_check after insert or update on account.person deferrable initially deferred for each row execute function account.person_city_check()`.execute(
    database,
  );
  await database.transaction().execute(async (transaction) => {
    await encryptColumn(transaction, { ...person, column: "email", index: { unique: true, normalize: "lowercase" } });
    await sql`update account.person set city = 'Nowhere' where city = 'Faro'`.execute(transaction);
    await sql`update account.person set city = 'Faro' where city = 'Nowhere'`.execute(transaction);
  });
  expect((await readPeople(database)).filter((row) => (row as { city: string | null }).city === "Faro")).toHaveLength(
    2,
  );
});
