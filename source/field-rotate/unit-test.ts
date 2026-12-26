import { expect, test } from "vitest";
import { rotateField } from "@sharadox/field-encryption-web-library/field-rotate";
import { encryptField } from "@sharadox/field-encryption-web-library/field-encrypt";
import { decryptField } from "@sharadox/field-encryption-web-library/field-decrypt";
import { isFieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";
import { createTestFieldKeyring } from "@sharadox/field-encryption-web-library/test-keyring";

const column = "account.account.name";
const row = "0190f5a2-0000-7000-8000-000000000001";

test("keeps a value already under the current key exactly as it is", async () => {
  const keyring = createTestFieldKeyring();
  const ciphertext = await encryptField(keyring, { column, row, value: "Ana" });
  expect(await rotateField(keyring, { column, row, ciphertext })).toBe(ciphertext);
});

test("re-encrypts a value under an older key with the current one", async () => {
  const old = await encryptField(createTestFieldKeyring({ only: "test-old" }), { column, row, value: "Ana" });
  const keyring = createTestFieldKeyring();
  const rotated = await rotateField(keyring, { column, row, ciphertext: old });
  expect(rotated).toMatch(/^fe1\.test-current\./);
  expect(
    await decryptField(createTestFieldKeyring({ only: "test-current" }), { column, row, ciphertext: rotated }),
  ).toBe("Ana");
});

test("refuses what does not open, never rotating a changed value", async () => {
  const keyring = createTestFieldKeyring();
  const old = await encryptField(createTestFieldKeyring({ only: "test-old" }), { column, row, value: "Ana" });
  await expect(rotateField(keyring, { column: "account.email.address", row, ciphertext: old })).rejects.toSatisfy(
    (error) => isFieldEncryptionError(error, "authentication"),
  );
  await expect(rotateField(keyring, { column, row, ciphertext: "Ana" })).rejects.toSatisfy((error) =>
    isFieldEncryptionError(error, "format"),
  );
});
