import { expect, test } from "vitest";
import { encryptField } from "@sharadox/field-encryption-web-library/field-encrypt";
import { decryptField } from "@sharadox/field-encryption-web-library/field-decrypt";
import { parseFieldCiphertext } from "@sharadox/field-encryption-web-library/field-ciphertext";
import { isFieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";
import { createTestFieldKeyring } from "@sharadox/field-encryption-web-library/test-keyring";

const keyring = createTestFieldKeyring();
const column = "account.email.address";

test("encrypts under the current key, with a fresh nonce every time", async () => {
  const first = await encryptField(keyring, { column, value: "ana@example.com" });
  const second = await encryptField(keyring, { column, value: "ana@example.com" });
  expect(first).toMatch(/^fe1\.test-current\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/);
  expect(second).not.toBe(first);
  expect(parseFieldCiphertext(first).nonce).not.toEqual(parseFieldCiphertext(second).nonce);
  expect(first).not.toContain("ana");
});

test("opens again exactly what it encrypted, empty and non-Latin text included", async () => {
  for (const value of ["", "ana@example.com", "Ana Pires — ção 😀", " spaces kept ", "a".repeat(10_000)]) {
    const row = "0190f5a2-0000-7000-8000-000000000001";
    expect(await decryptField(keyring, { column, ciphertext: await encryptField(keyring, { column, value }) })).toBe(
      value,
    );
    expect(
      await decryptField(keyring, { column, row, ciphertext: await encryptField(keyring, { column, value, row }) }),
    ).toBe(value);
  }
});

test("hides the length only to the byte: the ciphertext grows with the value", async () => {
  const short = parseFieldCiphertext(await encryptField(keyring, { column, value: "a" })).sealed.length;
  expect(short).toBe(17);
});

test("refuses a malformed column", async () => {
  await expect(encryptField(keyring, { column: "email", value: "x" })).rejects.toSatisfy((error) =>
    isFieldEncryptionError(error, "column"),
  );
});
