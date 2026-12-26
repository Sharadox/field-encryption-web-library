import { expect, test } from "vitest";
import { decodeBase64Url, encodeBase64Url } from "@sharadox/field-encryption-web-library/base-64-url";
import { decryptField } from "@sharadox/field-encryption-web-library/field-decrypt";
import { encryptField } from "@sharadox/field-encryption-web-library/field-encrypt";
import { createFieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring";
import type { FieldEncryptionErrorCode } from "@sharadox/field-encryption-web-library/field-encryption-error/type";
import { isFieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";
import { createTestFieldKeyring, TEST_FIELD_KEYS } from "@sharadox/field-encryption-web-library/test-keyring";

// A fixed vector of our format, made once with Node's own crypto (node:crypto's hkdfSync and aes-256-gcm), an
// implementation independent of this library: master key bytes 0x00…0x1f, nonce 0xa0…0xab.
const VECTOR_KEYRING = createFieldKeyring({
  keys: [{ identifier: "vector", key: "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8" }],
  indexKey: "ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8",
});
const VECTOR_COLUMN = "account.email.address";
const VECTOR_ROW = "0190f5a2-0000-7000-8000-000000000001";
const VECTOR_ROW_BOUND = "fe1.vector.oKGio6Slpqeoqaqr.f32w9nBeC_D3kh4mr8_3gmUFSNJbyJteceDCsAHuAQ";
const VECTOR_COLUMN_BOUND = "fe1.vector.oKGio6Slpqeoqaqr.X32wlkVPGPj03pmIWIBZFhsbPjznh0sDmtPrdvnlMfa0Nbc";

const keyring = createTestFieldKeyring();
const column = "account.email.address";
const row = "0190f5a2-0000-7000-8000-000000000002";

async function failure(promise: Promise<unknown>): Promise<FieldEncryptionErrorCode> {
  try {
    await promise;
  } catch (error) {
    expect(isFieldEncryptionError(error)).toBe(true);
    expect((error as Error).message).not.toContain("ana");
    return (error as { code: FieldEncryptionErrorCode }).code;
  }
  throw new Error("expected decryptField to refuse");
}

/** The ciphertext with one byte of one part (2 nonce, 3 sealed) flipped, still canonical base64url. */
function flip(ciphertext: string, part: 2 | 3, at: number): string {
  const parts = ciphertext.split(".");
  const bytes = decodeBase64Url(parts[part] as string);
  const index = at < 0 ? bytes.length + at : at;
  bytes[index] = (bytes[index] as number) ^ 0x01;
  parts[part] = encodeBase64Url(bytes);
  return parts.join(".");
}

test("opens the fixed vectors made by an independent implementation", async () => {
  expect(
    await decryptField(VECTOR_KEYRING, { column: VECTOR_COLUMN, row: VECTOR_ROW, ciphertext: VECTOR_ROW_BOUND }),
  ).toBe("ana@example.com");
  expect(await decryptField(VECTOR_KEYRING, { column: VECTOR_COLUMN, ciphertext: VECTOR_COLUMN_BOUND })).toBe(
    "Ana Pires — ção",
  );
});

test("opens values under an older key of the keyring", async () => {
  const old = await encryptField(createTestFieldKeyring({ only: "test-old" }), { column, value: "ana@example.com" });
  expect(await decryptField(keyring, { column, ciphertext: old })).toBe("ana@example.com");
});

test("refuses a wrong key, a wrong place and every changed part", async () => {
  const ciphertext = await encryptField(keyring, { column, row, value: "ana@example.com" });
  const impostor = createFieldKeyring({
    keys: [{ identifier: "test-current", key: TEST_FIELD_KEYS["test-other"] }],
    indexKey: TEST_FIELD_KEYS["test-old"],
  });
  expect(await failure(decryptField(impostor, { column, row, ciphertext }))).toBe("authentication");
  expect(await failure(decryptField(keyring, { column: "account.account.name", row, ciphertext }))).toBe(
    "authentication",
  );
  expect(
    await failure(decryptField(keyring, { column, row: "0190f5a2-0000-7000-8000-000000000003", ciphertext })),
  ).toBe("authentication");
  expect(await failure(decryptField(keyring, { column, ciphertext }))).toBe("authentication");
  expect(await failure(decryptField(keyring, { column, row, ciphertext: flip(ciphertext, 2, 0) }))).toBe(
    "authentication",
  );
  expect(await failure(decryptField(keyring, { column, row, ciphertext: flip(ciphertext, 3, 0) }))).toBe(
    "authentication",
  );
  expect(await failure(decryptField(keyring, { column, row, ciphertext: flip(ciphertext, 3, -1) }))).toBe(
    "authentication",
  );
  expect(
    await failure(
      decryptField(keyring, { column, row, ciphertext: ciphertext.replace(".test-current.", ".test-old.") }),
    ),
  ).toBe("authentication");
  expect(
    await failure(decryptField(keyring, { column, row, ciphertext: ciphertext.replace(".test-current.", ".gone.") })),
  ).toBe("key-identifier");
  expect(await failure(decryptField(keyring, { column, row, ciphertext: ciphertext.replace("fe1.", "fe2.") }))).toBe(
    "version",
  );
  expect(await failure(decryptField(keyring, { column, row, ciphertext: "ana@example.com" }))).toBe("format");
  expect(await failure(decryptField(keyring, { column: "email", row, ciphertext }))).toBe("column");
});
