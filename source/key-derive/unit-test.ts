import { expect, test } from "vitest";
import { deriveBytes, importEncryptionKey, importIndexKey } from "@sharadox/field-encryption-web-library/key-derive";

const toHex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
const range = (from: number, to: number) => Uint8Array.from({ length: to - from + 1 }, (_, index) => from + index);
const filled = (length: number, byte: number) => new Uint8Array(length).fill(byte);
const text = (value: string) => new TextEncoder().encode(value);

test("HKDF-SHA-256 matches RFC 5869's test cases 1 to 3", async () => {
  expect(
    toHex(await deriveBytes(filled(22, 0x0b), { salt: range(0x00, 0x0c), info: range(0xf0, 0xf9), length: 42 })),
  ).toBe("3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865");
  expect(
    toHex(await deriveBytes(range(0x00, 0x4f), { salt: range(0x60, 0xaf), info: range(0xb0, 0xff), length: 82 })),
  ).toBe(
    "b11e398dc80327a1c8e7f78c596a49344f012eda2d4efad8a050cc4c19afa97c" +
      "59045a99cac7827271cb41c65e590e09da3275600c2f09b8367793a9aca3db71" +
      "cc30c58179ec3e87c14c01d5c1f3434f1d87",
  );
  expect(toHex(await deriveBytes(filled(22, 0x0b), { info: "", length: 42 }))).toBe(
    "8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d9d201395faa4b61a96c8",
  );
});

test("a text info is its UTF-8 bytes", async () => {
  const material = filled(32, 7);
  expect(await deriveBytes(material, { info: "sharadox-field/v1|a.b.c", length: 32 })).toEqual(
    await deriveBytes(material, { info: text("sharadox-field/v1|a.b.c"), length: 32 }),
  );
});

test("HMAC-SHA-256 index keys match RFC 4231's test cases 1, 2, 3, 4, 6 and 7", async () => {
  const sign = async (key: Uint8Array, data: Uint8Array<ArrayBuffer>) =>
    toHex(new Uint8Array(await crypto.subtle.sign("HMAC", await importIndexKey(key), data)));
  expect(await sign(filled(20, 0x0b), text("Hi There"))).toBe(
    "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7",
  );
  expect(await sign(text("Jefe"), text("what do ya want for nothing?"))).toBe(
    "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843",
  );
  expect(await sign(filled(20, 0xaa), filled(50, 0xdd))).toBe(
    "773ea91e36800e46854db8ebd09181a72959098b3ef8c122d9635514ced565fe",
  );
  expect(await sign(range(0x01, 0x19), filled(50, 0xcd))).toBe(
    "82558a389a443c0ea4cc819899f2083a85f0faa3e578f8077a2e3ff46729665b",
  );
  expect(await sign(filled(131, 0xaa), text("Test Using Larger Than Block-Size Key - Hash Key First"))).toBe(
    "60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54",
  );
  expect(
    await sign(
      filled(131, 0xaa),
      text(
        "This is a test using a larger than block-size key and a larger than block-size data. The key needs to be hashed before being used by the HMAC algorithm.",
      ),
    ),
  ).toBe("9b09ffa71b942fcb27635fbcd5b0e944bfdc63644f0713938a7f51535c3a35e2");
});

test("imported keys can't be read back and do only their job", async () => {
  const encryption = await importEncryptionKey(filled(32, 1));
  expect(encryption.extractable).toBe(false);
  expect(encryption.algorithm).toMatchObject({ name: "AES-GCM", length: 256 });
  expect([...encryption.usages].sort()).toEqual(["decrypt", "encrypt"]);
  const index = await importIndexKey(filled(32, 1));
  expect(index.extractable).toBe(false);
  expect(index.algorithm).toMatchObject({ name: "HMAC", hash: { name: "SHA-256" } });
  expect(index.usages).toEqual(["sign"]);
});
