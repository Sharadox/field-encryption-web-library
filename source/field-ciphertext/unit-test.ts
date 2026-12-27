import { expect, test } from "vitest";
import {
  FIELD_CIPHERTEXT_VERSION,
  fieldAssociatedData,
  formatFieldCiphertext,
  parseFieldCiphertext,
} from "@sharadox/field-encryption-web-library/field-ciphertext";
import { isFieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";

const nonce = new Uint8Array(12).fill(0xa0);
const sealed = new Uint8Array(20).fill(0x0f);

test("writes and reads fe1.<key identifier>.<nonce>.<ciphertext and tag>", () => {
  const text = formatFieldCiphertext({ keyIdentifier: "2026-12", nonce, sealed });
  expect(FIELD_CIPHERTEXT_VERSION).toBe("fe1");
  expect(text).toBe("fe1.2026-12.oKCgoKCgoKCgoKCg.Dw8PDw8PDw8PDw8PDw8PDw8PDw8");
  expect(parseFieldCiphertext(text)).toEqual({ keyIdentifier: "2026-12", nonce, sealed });
});

test("binds a value to its column and, when given, its row", () => {
  expect(new TextDecoder().decode(fieldAssociatedData("account.email.address"))).toBe(
    "sharadox-field/v1|account.email.address|",
  );
  expect(new TextDecoder().decode(fieldAssociatedData("account.email.address", "0190"))).toBe(
    "sharadox-field/v1|account.email.address|0190",
  );
});

test("tells an unknown version from something that is not a field ciphertext at all", () => {
  const code = (text: string) => {
    try {
      parseFieldCiphertext(text);
    } catch (error) {
      expect(isFieldEncryptionError(error)).toBe(true);
      if (text) expect((error as Error).message).not.toContain(text);
      return (error as { code: string }).code;
    }
    return "none";
  };
  const good = formatFieldCiphertext({ keyIdentifier: "k", nonce, sealed });
  expect(code(good.replace("fe1", "fe2"))).toBe("version");
  expect(code(good.replace("fe1", "fe10"))).toBe("version");
  for (const text of [
    "",
    "ana@example.com",
    good.replace("fe1", "xx1"),
    good + ".extra",
    good.split(".").slice(0, 3).join("."),
    good.replace(".k.", ".K."),
    good.replace(".k.", ".."),
    formatFieldCiphertext({ keyIdentifier: "k", nonce: new Uint8Array(11), sealed }),
    formatFieldCiphertext({ keyIdentifier: "k", nonce, sealed: new Uint8Array(15) }),
    good.replace("oKCg", "oKC+"),
  ]) {
    expect(code(text), text).toBe("format");
  }
});
