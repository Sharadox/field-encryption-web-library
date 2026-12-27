import { sql, type Kysely } from "kysely";
import { createMemoryDatabase } from "@sharadox/database-web-library/memory-database";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";

/** The rows the person table starts with: two share a city, one has no nickname or city. */
export const PEOPLE = [
  { email: "ana@example.com", nickname: "Ana", city: "Faro" },
  { email: "bruno@example.com", nickname: null, city: "Faro" },
  { email: "carla@example.com", nickname: "Cá — ção 😀", city: null },
  { email: "duarte@example.com", nickname: " spaced ", city: "Loulé" },
  { email: "eva@example.com", nickname: "", city: "Almancil" },
] as const;

/**
 * A Postgres in memory with `account.person`: `id uuid` (UUIDv7), `email text not null` (a check that it is
 * lowercase and a unique index on lower(email)), `nickname text` (nullable), `city character varying(80)`
 * (nullable, repeated values), `age integer`, filled with {@link PEOPLE} (one row per person, ids in order).
 */
export async function createPersonTable(extraRows = 0): Promise<MemoryDatabase<unknown>> {
  const memory = await createMemoryDatabase<unknown>();
  const database = memory.database as Kysely<unknown>;
  await sql`create schema account`.execute(database);
  await sql`create table account.person (
    id uuid primary key default uuidv7(),
    email text not null check (email = lower(email)),
    nickname text,
    city character varying(80),
    age integer
  )`.execute(database);
  await sql`create unique index person_email_lower_key on account.person (lower(email))`.execute(database);
  for (const person of PEOPLE)
    await sql`insert into account.person (email, nickname, city, age) values (${person.email}, ${person.nickname}, ${person.city}, 30)`.execute(
      database,
    );
  for (let index = 0; index < extraRows; index++)
    await sql`insert into account.person (email, nickname) values (${`person-${index}@example.com`}, ${`Person ${index}`})`.execute(
      database,
    );
  return memory;
}

/** Every row of account.person as text, by id, with the columns it has now. */
export async function readPeople(database: Kysely<unknown>): Promise<Record<string, unknown>[]> {
  const { rows } = await sql<Record<string, unknown>>`select * from account.person order by id`.execute(database);
  return rows;
}

/** The person table's columns, in order. */
export async function readPersonColumns(database: Kysely<unknown>): Promise<string[]> {
  const { rows } = await sql<{ column_name: string; is_nullable: string }>`
    select column_name, is_nullable from information_schema.columns
    where table_schema = 'account' and table_name = 'person' order by ordinal_position`.execute(database);
  return rows.map(({ column_name, is_nullable }) => `${column_name}${is_nullable === "NO" ? " not null" : ""}`);
}

/** The person table's indexes, as Postgres defines them. */
export async function readPersonIndexes(database: Kysely<unknown>): Promise<string[]> {
  const { rows } = await sql<{ indexdef: string }>`
    select indexdef from pg_indexes where schemaname = 'account' and tablename = 'person' order by indexname`.execute(
    database,
  );
  return rows.map(({ indexdef }) => indexdef);
}
