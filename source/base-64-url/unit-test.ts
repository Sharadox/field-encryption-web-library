import { expect, test } from "vitest";
import { decodeBase64Url, encodeBase64Url } from "@sharadox/field-encryption-web-library/base-64-url";

test("encodes bytes as base64url without padding (RFC 4648 section 10 vectors)", () => {
  const text = (value: string) => new TextEncoder().encode(value);
  expect(encodeBase64Url(text(""))).toBe("");
  expect(encodeBase64Url(text("f"))).toBe("Zg");
  expect(encodeBase64Url(text("fo"))).toBe("Zm8");
  expect(encodeBase64Url(text("foo"))).toBe("Zm9v");
  expect(encodeBase64Url(text("foob"))).toBe("Zm9vYg");
  expect(encodeBase64Url(text("fooba"))).toBe("Zm9vYmE");
  expect(encodeBase64Url(text("foobar"))).toBe("Zm9vYmFy");
  expect(encodeBase64Url(new Uint8Array([0xfb, 0xff, 0xfe]))).toBe("-__-");
});

test("decodes what it encodes", () => {
  const bytes = new Uint8Array(256).map((_, index) => index);
  expect(decodeBase64Url(encodeBase64Url(bytes))).toEqual(bytes);
  expect(decodeBase64Url("-__-")).toEqual(new Uint8Array([0xfb, 0xff, 0xfe]));
});

test("refuses anything that is not canonical base64url", () => {
  for (const text of ["Zg==", "Zm9v+", "Zm9v/", "Z", "Zm9vY", "Zh", "Zm9 v", "é"]) {
    expect(() => decodeBase64Url(text), text).toThrow("not base64url");
  }
});
