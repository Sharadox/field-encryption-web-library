import { expect, test } from "vitest";
import { checkFieldColumn, fieldColumn } from "@sharadox/field-encryption-web-library/field-column";
import { isFieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";

test("accepts <schema>.<table>.<column> in snake case and splits it", () => {
  expect(checkFieldColumn("account.email.address")).toEqual({ schema: "account", table: "email", column: "address" });
  expect(checkFieldColumn("platform.address_line_2.value")).toEqual({
    schema: "platform",
    table: "address_line_2",
    column: "value",
  });
  expect(fieldColumn({ schema: "account", table: "email", column: "address" })).toBe("account.email.address");
});

test("refuses any other shape, with a column error", () => {
  for (const column of [
    "",
    "email.address",
    "account.email.address.extra",
    "Account.email.address",
    "account.email.Address",
    "account.email.2address",
    "account.email.address|x",
    'account.email."address"',
    "account..address",
    `account.email.${"a".repeat(64)}`,
  ]) {
    let caught: unknown;
    try {
      checkFieldColumn(column);
    } catch (error) {
      caught = error;
    }
    expect(isFieldEncryptionError(caught, "column"), column).toBe(true);
  }
  expect(() => fieldColumn({ schema: "account", table: "Email", column: "address" })).toThrow("snake case");
});
