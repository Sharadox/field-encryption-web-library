# @sharadox/field-encryption-web-library

Server-side field encryption at rest: AES-256-GCM with versioned master keys from the environment, a separate data
key per column, blind indexes for lookups and uniqueness, a field registry that says how every stored column is
protected, and reversible column migrations (encrypt, decrypt, rotate) with a dry run and a counts-only report.

It is the "Encrypted on Our Servers" kind of protection: the server holds the keys and opens a value when it needs
it (to send an email, to show a page), while the database, its backups and anyone reading them see only
ciphertext. End-to-end encryption, where the server never holds the key, is another library's job.

Only WebCrypto is used (`globalThis.crypto.subtle`: AES-GCM, HKDF-SHA-256, HMAC-SHA-256): no home-made
cryptography, no native modules. It runs on Node (26 and later), on Vercel Functions and in any runtime with
WebCrypto.

## Install

```sh
pnpm add @sharadox/field-encryption-web-library kysely
```

Kysely is a peer dependency, used only by the column migrations (`column-*`). The field functions need nothing else.

## Configuration

Two variables per project and environment, read on the server only (`readFieldKeyring()`), set as sensitive
variables (for example in the Vercel project) and recorded in the credentials manager first:

| Variable                | Value                                                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| `FIELD_ENCRYPTION_KEYS` | A JSON list of `{ "identifier": "…", "key": "…" }`, the current key first, then the older ones still read. |
| `FIELD_INDEX_KEY`       | The blind-index key.                                                                                       |

Every key is 32 random bytes as base64url without padding (43 characters): make one with `createFieldKey()`:

```sh
node --input-type=module -e 'import { createFieldKey } from "@sharadox/field-encryption-web-library/field-keyring"; console.log(createFieldKey())'
```

An identifier is 1 to 32 lowercase letters, digits or hyphens (`2026-12`) and is never reused for another key.
Production and development never share keys. **Losing a key loses every value encrypted under it**: keep the
credentials manager's history as the backup.

**Rotating a master key:** put the new key first in `FIELD_ENCRYPTION_KEYS` (the old one after it), deploy, run
`rotateColumn` over every encrypted column (a forward migration), then remove the old key. The index key is not
rotated this way (see What this protects and what it doesn't).

## Formats

- **Field ciphertext:** `fe1.<key identifier>.<nonce>.<ciphertext and tag>`, base64url without padding. AES-256-GCM,
  a random 96-bit nonce per value, the 128-bit tag at the end.
- **The column's data key:** HKDF-SHA-256 of the master key, empty salt, info `sharadox-field/v1|<schema>.<table>.<column>`.
- **Associated data:** `sharadox-field/v1|<schema>.<table>.<column>|<row id or empty>`: a ciphertext opens only in
  its own column, and in its own row when it was bound to one.
- **Blind index:** HMAC-SHA-256 of the normalized value under the column's index key (HKDF-SHA-256 of the index key,
  info `sharadox-field-index/v1|<schema>.<table>.<column>`), base64url (43 characters).

## API

Every module is its own entry point: `@sharadox/field-encryption-web-library/<module>`, its types at
`…/<module>/type`. Every error is a `FieldEncryptionError` whose message never holds a key, a value or a
ciphertext.

### Keys: `field-keyring`

- `createFieldKeyring({ keys: { identifier: string; key: string }[]; indexKey: string }): FieldKeyring`: the first
  key is the current one. Refuses an empty list, a malformed or repeated identifier, a key that is not exactly 32
  bytes of base64url, a repeated key, and an index key equal to a master key (`keyring` errors naming the key's
  position and identifier, never its material).
- `readFieldKeyring(environment = process.env): FieldKeyring`: from `FIELD_ENCRYPTION_KEYS` and `FIELD_INDEX_KEY`.
- `createFieldKey(): string`: 32 random bytes as base64url.
- `FieldKeyring`: `currentKeyIdentifier`, `keyIdentifiers`, `hasKey(identifier)`,
  `encryptionKey(column, identifier?): Promise<CryptoKey>`, `indexKey(column): Promise<CryptoKey>`, `toJSON()`.
  Derived keys are non-extractable CryptoKeys, cached per keyring; printing or serializing a keyring shows only its
  identifiers. `FIELD_ENCRYPTION_KEY_INFO` and `FIELD_INDEX_KEY_INFO` are the HKDF info prefixes.

### Values: `field-encrypt`, `field-decrypt`, `field-rotate`, `blind-index`

- `encryptField(keyring, { column, value, row? }): Promise<string>`: `column` is `<schema>.<table>.<column>`.
- `decryptField(keyring, { column, ciphertext, row? }): Promise<string>`: refuses a malformed column (`column`),
  something that isn't a field ciphertext (`format`), an unknown version (`version`), a key the keyring lacks
  (`key-identifier`), and a wrong key, column or row or any changed byte (`authentication`).
- `rotateField(keyring, { column, ciphertext, row? }): Promise<string>`: opens it, then gives the same string when
  it is already under the current key, or the value encrypted again under it.
- `blindIndex(keyring, { column, value, normalize?: "lowercase" | "exact" }): Promise<string>`: `lowercase` trims,
  lowercases and composes (NFC) first; `exact` (the default) keeps every character.
  `normalizeIndexValue(value, normalize)` is that step alone.

### The registry: `field-registry`

- `defineFieldRegistry(entries): FieldRegistry`: each entry is
  `{ schema, table, column, protection: "end-to-end" | "server" | "none", reason? }`, where `reason` is an
  internationalization key in kebab case, required for `none`. Refuses repeated columns, names that are not snake
  case and unknown protections (`registry` errors). The registry is frozen; `registry.entries` lists them,
  `registry.entry(column)` finds one.
- `fieldProtection(registry, "<schema>.<table>.<column>"): FieldProtection`: a column missing from the registry is
  an error, never silently unprotected.

The registry is what an application shows in its Encryption area and its privacy policy: Encrypted End to End,
Encrypted on Our Servers, or Not Encrypted with the reason.

### Column migrations: `column-encrypt`, `column-decrypt`, `column-rotate`

Each takes a `Kysely` database or a transaction and runs in one transaction: its own, or the one given (a dry run
inside a given transaction rolls back to a savepoint). Rows need an `id uuid`; values are paged by it. Reports hold
counts only.

- `encryptColumn(database, { schema, table, column, keyring, index?: { unique, normalize }, rowBound?, batchSize? = 500, dryRun? }): Promise<ColumnEncryptReport>`:
  adds `<column>_ciphertext text` (and `<column>_index text`), encrypts every row in batches, opens every value again
  and compares it (and its blind index) with the original, sets NOT NULL where the column had it, adds the unique
  (`<table>_<column>_index_unique`) or plain (`<table>_<column>_index_lookup`) index, then drops the plain column,
  which takes its own indexes and checks with it. Only `text` and `character varying` columns. The report:
  `{ rows, encrypted, verified, nullRows, indexCollisions, droppedIndexes, droppedConstraints, dryRun }`.
- `decryptColumn(database, { schema, table, column, keyring, rowBound?, batchSize?, dryRun? }): Promise<ColumnDecryptReport>`:
  the exact reverse; the plain column comes back as `text` at the table's end, NOT NULL where the ciphertext was,
  without the indexes and checks it had before (the calling migration adds them again). The report:
  `{ rows, decrypted, verified, nullRows, droppedIndexes, dryRun }`.
- `rotateColumn(database, { schema, table, column, keyring, rowBound?, batchSize?, dryRun? }): Promise<ColumnRotateReport>`:
  re-encrypts every value not yet under the current key. The report:
  `{ rows, rotated, alreadyCurrent, verified, nullRows, dryRun }`.

Any value that doesn't read back exactly, or a unique index over repeated values, rolls everything back with a
`verification` error; a column a migration can't take (missing, already there, not text, no `id uuid`, a bad batch
size, names over 63 characters) is a `migration` error. Every updated row fires the table's triggers: the audit
trigger records the migration as a system job's update.

### Building blocks

- `base-64-url`: `encodeBase64Url(bytes)`, `decodeBase64Url(text)` (canonical form only).
- `key-derive`: `deriveBytes(material, { salt?, info, length })` (HKDF-SHA-256), `importEncryptionKey(bytes)`,
  `importIndexKey(bytes)`.
- `field-ciphertext`: `formatFieldCiphertext(parts)`, `parseFieldCiphertext(text)`, `fieldAssociatedData(column, row?)`,
  `FIELD_CIPHERTEXT_VERSION`, `FIELD_NONCE_LENGTH`, `FIELD_TAG_LENGTH`.
- `field-column`: `checkFieldColumn(name)`, `fieldColumn({ schema, table, column })`.
- `field-encryption-error`: `FieldEncryptionError` (`code`: `keyring`, `column`, `format`, `version`,
  `key-identifier`, `authentication`, `registry`, `migration`, `verification`), `isFieldEncryptionError(error, code?)`.
- `column-transaction`: `runColumnTransaction(database, dryRun, work)`.
- `column-information`: `readColumnInformation(database, { schema, table, column })`,
  `countColumnDependents(database, { schema, table, column })`.
- `column-migration-check`: `checkColumnMigration({ schema, table, column, batchSize })`,
  `checkRowIdentifier(database, { schema, table })`.
- `row-batch`: `readRowBatches(database, options)`, `readRows(database, options)`, `writeRows(database, options)`.
- `test-keyring`: `createTestFieldKeyring({ current?, only? })`, `TEST_FIELD_KEYS`, `TEST_FIELD_INDEX_KEY`: fixed,
  public keys for tests only.

## Examples

Reading and writing an encrypted column:

```ts
import { readFieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring";
import { encryptField } from "@sharadox/field-encryption-web-library/field-encrypt";
import { decryptField } from "@sharadox/field-encryption-web-library/field-decrypt";
import { blindIndex } from "@sharadox/field-encryption-web-library/blind-index";

const keyring = readFieldKeyring();
const column = "account.email.address";

await database
  .insertInto("email")
  .values({
    account_id: accountId,
    address_ciphertext: await encryptField(keyring, { column, value: address }),
    address_index: await blindIndex(keyring, { column, value: address, normalize: "lowercase" }),
  })
  .execute();

const row = await database
  .selectFrom("email")
  .where("address_index", "=", await blindIndex(keyring, { column, value: typed, normalize: "lowercase" }))
  .select(["account_id", "address_ciphertext"])
  .executeTakeFirst();
const shown = row && (await decryptField(keyring, { column, ciphertext: row.address_ciphertext }));
```

A migration, tried first with a dry run:

```ts
import { encryptColumn } from "@sharadox/field-encryption-web-library/column-encrypt";

const options = {
  schema: "account",
  table: "email",
  column: "address",
  keyring,
  index: { unique: true, normalize: "lowercase" },
} as const;
console.log(await encryptColumn(database, { ...options, dryRun: true })); // counts only
await encryptColumn(database, options);
```

The registry:

```ts
import { defineFieldRegistry, fieldProtection } from "@sharadox/field-encryption-web-library/field-registry";

export const FIELD_REGISTRY = defineFieldRegistry([
  { schema: "account", table: "email", column: "address", protection: "server", reason: "email-sent-by-server" },
  { schema: "platform", table: "payment", column: "amount", protection: "none", reason: "amount-balanced-by-database" },
]);
fieldProtection(FIELD_REGISTRY, "account.email.address"); // "server"
```

## What this protects and what it doesn't

It protects:

- **The database at rest, its backups and dumps, and anyone who reads them** without the keys (a leaked backup, a
  database provider's staff, a stolen connection string): they see ciphertext, blind indexes, ids, sizes and times.
- **Moving values around:** a ciphertext opens only in its own column (and row, when bound), so copying one into
  another column or row is detected.
- **Changes:** any changed byte is detected (GCM's tag); nothing is silently accepted.

It does not protect:

- **Against the server itself, or anyone holding the keys** (a compromised deployment, its environment variables):
  the server opens values to do its job. That is what end-to-end encryption is for.
- **Equality:** blind indexes show which rows hold equal values (after normalizing) in the same column, and allow
  checking a guessed value against them by someone holding the index key. Only columns that need lookups or
  uniqueness get one.
- **Length:** a ciphertext is as long as its value plus 16 bytes; values are not padded.
- **What isn't encrypted:** ids, times, amounts and whatever the registry lists as Not Encrypted, with its reason.
- **Key loss:** a lost key means lost values; keep the credentials history.
- **Index key rotation:** the index key isn't versioned; changing it means computing every blind index again (not
  provided in this version).

## License

Sharadox Open Source License (Licença de Código Aberto Sharadox): see [LICENSE.md](LICENSE.md).
