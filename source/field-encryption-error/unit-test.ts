import { expect, test } from "vitest";
import {
  FieldEncryptionError,
  isFieldEncryptionError,
} from "@sharadox/field-encryption-web-library/field-encryption-error";

test("carries a code and a message, and is told apart from other errors", () => {
  const error = new FieldEncryptionError("authentication", "The value could not be opened");
  expect(error).toBeInstanceOf(Error);
  expect(error.name).toBe("FieldEncryptionError");
  expect(error.code).toBe("authentication");
  expect(error.message).toBe("The value could not be opened");
  expect(isFieldEncryptionError(error)).toBe(true);
  expect(isFieldEncryptionError(error, "authentication")).toBe(true);
  expect(isFieldEncryptionError(error, "format")).toBe(false);
  expect(isFieldEncryptionError(new Error("other"))).toBe(false);
  expect(isFieldEncryptionError("text")).toBe(false);
});
