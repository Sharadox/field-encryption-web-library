import { expect, test } from "vitest";
import { inspect } from "node:util";
import { encodeBase64Url, decodeBase64Url } from "@sharadox/field-encryption-web-library/base-64-url";
import { isFieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";
import {
  createFieldKey,
  createFieldKeyring,
  readFieldKeyring,
} from "@sharadox/field-encryption-web-library/field-keyring";

const key = (byte: number) => encodeBase64Url(new Uint8Array(32).fill(byte));
const NEW = key(1);
const OLD = key(2);
const INDEX = key(3);

function keyringError(make: () => unknown): Error {
  try {
    make();
  } catch (error) {
    expect(isFieldEncryptionError(error, "keyring")).toBe(true);
    for (const material of [NEW, OLD, INDEX, key(4)]) expect((error as Error).message).not.toContain(material);
    return error as Error;
  }
  throw new Error("expected a keyring error");
}

test("the first key is the current one; the keyring shows identifiers, never key material", () => {
  const keyring = createFieldKeyring({
    keys: [
      { identifier: "2026-12", key: NEW },
      { identifier: "2026-01", key: OLD },
    ],
    indexKey: INDEX,
  });
  expect(keyring.currentKeyIdentifier).toBe("2026-12");
  expect(keyring.keyIdentifiers).toEqual(["2026-12", "2026-01"]);
  expect(keyring.hasKey("2026-01")).toBe(true);
  expect(keyring.hasKey("2025-01")).toBe(false);
  const shown = JSON.stringify(keyring) + inspect(keyring, { depth: 10, showHidden: true }) + String(keyring);
  for (const material of [NEW, OLD, INDEX]) expect(shown).not.toContain(material);
  expect(JSON.parse(JSON.stringify(keyring))).toEqual({
    currentKeyIdentifier: "2026-12",
    keyIdentifiers: ["2026-12", "2026-01"],
  });
});

test("refuses bad key lists, naming the position and never the key", () => {
  const good = { identifier: "a", key: NEW };
  expect(keyringError(() => createFieldKeyring({ keys: [], indexKey: INDEX })).message).toContain("at least one");
  expect(
    keyringError(() =>
      createFieldKeyring({
        keys: [good, { identifier: "a", key: OLD }],
        indexKey: INDEX,
      }),
    ).message,
  ).toContain('"a" appears twice');
  for (const identifier of ["", "A", "a_b", "a.b", "a".repeat(33), NEW]) {
    expect(
      keyringError(() => createFieldKeyring({ keys: [good, { identifier, key: OLD }], indexKey: INDEX })).message,
    ).toContain("key 2");
  }
  for (const material of [
    encodeBase64Url(new Uint8Array(31)),
    encodeBase64Url(new Uint8Array(33)),
    "not base64!",
    "",
  ]) {
    expect(
      keyringError(() => createFieldKeyring({ keys: [{ identifier: "a", key: material }], indexKey: INDEX })).message,
    ).toContain('key 1 ("a") is not 32 bytes');
  }
  expect(
    keyringError(() => createFieldKeyring({ keys: [good, { identifier: "b", key: NEW }], indexKey: INDEX })).message,
  ).toContain("same key");
  expect(keyringError(() => createFieldKeyring({ keys: [good], indexKey: "short" })).message).toContain(
    "index key is not 32 bytes",
  );
  expect(keyringError(() => createFieldKeyring({ keys: [good], indexKey: NEW })).message).toContain(
    "index key must differ",
  );
});

test("reads FIELD_ENCRYPTION_KEYS and FIELD_INDEX_KEY from the environment", () => {
  const keyring = readFieldKeyring({
    FIELD_ENCRYPTION_KEYS: JSON.stringify([{ identifier: "k1", key: NEW }]),
    FIELD_INDEX_KEY: INDEX,
  });
  expect(keyring.currentKeyIdentifier).toBe("k1");
  process.env.FIELD_ENCRYPTION_KEYS = JSON.stringify([{ identifier: "from-process", key: NEW }]);
  process.env.FIELD_INDEX_KEY = INDEX;
  try {
    expect(readFieldKeyring().currentKeyIdentifier).toBe("from-process");
  } finally {
    delete process.env.FIELD_ENCRYPTION_KEYS;
    delete process.env.FIELD_INDEX_KEY;
  }
});

test("explains a missing or malformed environment without repeating it", () => {
  expect(keyringError(() => readFieldKeyring({ FIELD_INDEX_KEY: INDEX })).message).toContain(
    "FIELD_ENCRYPTION_KEYS is not set",
  );
  expect(
    keyringError(() => readFieldKeyring({ FIELD_ENCRYPTION_KEYS: JSON.stringify([{ identifier: "a", key: NEW }]) }))
      .message,
  ).toContain("FIELD_INDEX_KEY is not set");
  for (const value of [
    `[{"identifier":"a","key":"${key(4)}"`,
    "{}",
    '"text"',
    `[{"identifier":"a"}]`,
    `["${key(4)}"]`,
    "[null]",
  ]) {
    expect(
      keyringError(() => readFieldKeyring({ FIELD_ENCRYPTION_KEYS: value, FIELD_INDEX_KEY: INDEX })).message,
    ).toContain("FIELD_ENCRYPTION_KEYS");
  }
});

test("gives each column its own non-extractable keys, cached per keyring", async () => {
  const keyring = createFieldKeyring({
    keys: [
      { identifier: "new", key: NEW },
      { identifier: "old", key: OLD },
    ],
    indexKey: INDEX,
  });
  const email = await keyring.encryptionKey("account.email.address");
  expect(email.extractable).toBe(false);
  expect(email.algorithm).toMatchObject({ name: "AES-GCM", length: 256 });
  expect(await keyring.encryptionKey("account.email.address")).toBe(email);
  expect(await keyring.encryptionKey("account.email.address", "new")).toBe(email);
  expect(await keyring.encryptionKey("account.email.address", "old")).not.toBe(email);
  expect(await keyring.encryptionKey("account.account.name")).not.toBe(email);
  const index = await keyring.indexKey("account.email.address");
  expect(index.algorithm).toMatchObject({ name: "HMAC" });
  expect(await keyring.indexKey("account.email.address")).toBe(index);
  await expect(keyring.encryptionKey("account.email.address", "gone")).rejects.toSatisfy((error) =>
    isFieldEncryptionError(error, "key-identifier"),
  );
  await expect(keyring.encryptionKey("not a column")).rejects.toSatisfy((error) =>
    isFieldEncryptionError(error, "column"),
  );
  await expect(keyring.indexKey("not a column")).rejects.toSatisfy((error) => isFieldEncryptionError(error, "column"));
});

test("creates new random 32-byte keys", () => {
  const first = createFieldKey();
  expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(decodeBase64Url(first)).toHaveLength(32);
  expect(createFieldKey()).not.toBe(first);
});
